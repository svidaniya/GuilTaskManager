import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  POMODORO_WORKSPACES_STORAGE_KEY,
  getRunningPomodoroWorkspaceId,
  validatePomodoroStore
} from '../../../../shared/pomodoro'
import { GENERAL_WORKSPACE_ID } from '../../../../shared/workspace'
import type {
  WorkspaceDeleteResult,
  WorkspaceInput,
  WorkspaceList,
  WorkspaceSummary
} from '../../../../shared/workspace'
import { data as apiData } from '../../api/data'
import { WorkspaceContext, type WorkspaceContextValue } from './workspaceContext'
import { PROFILE_DATA_CHANGED_EVENT } from './profileDataEvent'
import {
  ensureWorkspaceData,
  findCachedTaskWorkspaceId,
  hasCachedWorkspaceData,
  removeCachedWorkspace,
  resetWorkspaceDataCache,
  seedWorkspaceData,
  setProtectedWorkspaceIds,
  subscribeWorkspaceData
} from './workspaceDataCache'

const SPINNER_DELAY_MS = 150
const SPINNER_MIN_DURATION_MS = 250
const MAX_PREFETCH_CONCURRENCY = 2
const MAX_INITIAL_PREFETCH = 3

export function WorkspaceProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('')
  const [contentWorkspaceId, setContentWorkspaceId] = useState('')
  const [loadingWorkspaceId, setLoadingWorkspaceId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [persistenceError, setPersistenceError] = useState<string | null>(null)
  const [runningPomodoroWorkspaceId, setRunningPomodoroWorkspaceIdState] = useState<string | null>(
    null
  )
  const runningPomodoroWorkspaceRef = useRef<string | null>(null)
  const [activeTrackerWorkspaceId, setActiveTrackerWorkspaceId] = useState<string | null>(null)
  const trackerCheckRef = useRef(false)
  const activeIdRef = useRef('')
  const contentIdRef = useRef('')
  const loadVersionRef = useRef(0)
  const mountedRef = useRef(true)
  const persistTargetRef = useRef<string | null>(null)
  const persistRunRef = useRef<Promise<void> | null>(null)
  const contentSwitchSeqRef = useRef(0)
  const pendingContentRef = useRef<{ id: string; shownAt: number | null } | null>(null)
  const spinnerTimerRef = useRef<number | null>(null)
  const finishTimerRef = useRef<number | null>(null)
  const prefetchQueueRef = useRef<string[]>([])
  const prefetchActiveRef = useRef(0)

  const runPrefetchQueue = useCallback(function run(): void {
    while (
      prefetchActiveRef.current < MAX_PREFETCH_CONCURRENCY &&
      prefetchQueueRef.current.length > 0
    ) {
      const nextId = prefetchQueueRef.current.shift()!
      if (hasCachedWorkspaceData(nextId)) continue
      prefetchActiveRef.current += 1
      void ensureWorkspaceData(nextId)
        .catch(() => undefined)
        .finally(() => {
          prefetchActiveRef.current -= 1
          run()
        })
    }
  }, [])

  const prefetchWorkspace = useCallback(
    (id: string): void => {
      if (!id || hasCachedWorkspaceData(id) || prefetchQueueRef.current.includes(id)) return
      prefetchQueueRef.current.push(id)
      runPrefetchQueue()
    },
    [runPrefetchQueue]
  )

  const refreshActiveTrackerWorkspace = useCallback(async (): Promise<void> => {
    if (trackerCheckRef.current) return
    trackerCheckRef.current = true
    try {
      const tracker = await apiData.tracker.get()
      const taskId = tracker.active?.taskId ?? null
      if (!taskId) {
        if (mountedRef.current) setActiveTrackerWorkspaceId(null)
        return
      }
      let workspaceId = findCachedTaskWorkspaceId(taskId)
      if (!workspaceId) workspaceId = (await apiData.tasks.getLocation(taskId)).workspaceId
      if (mountedRef.current) setActiveTrackerWorkspaceId(workspaceId)
    } catch {
      if (mountedRef.current) setActiveTrackerWorkspaceId(null)
    } finally {
      trackerCheckRef.current = false
    }
  }, [])

  useEffect(() => {
    void refreshActiveTrackerWorkspace()
    const interval = window.setInterval(() => void refreshActiveTrackerWorkspace(), 1500)
    return () => window.clearInterval(interval)
  }, [refreshActiveTrackerWorkspace])

  useEffect(
    () =>
      subscribeWorkspaceData((change) => {
        if (change.trackerChanged) void refreshActiveTrackerWorkspace()
      }),
    [refreshActiveTrackerWorkspace]
  )

  const clearSwitchTimers = useCallback((): void => {
    if (spinnerTimerRef.current !== null) {
      window.clearTimeout(spinnerTimerRef.current)
      spinnerTimerRef.current = null
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current)
      finishTimerRef.current = null
    }
  }, [])

  const applyContent = useCallback(
    (id: string): void => {
      clearSwitchTimers()
      pendingContentRef.current = null
      setLoadingWorkspaceId(null)
      contentIdRef.current = id
      setProtectedWorkspaceIds([activeIdRef.current, id])
      setContentWorkspaceId(id)
    },
    [clearSwitchTimers]
  )

  const load = useCallback(async (showLoading: boolean): Promise<WorkspaceList | null> => {
    const version = ++loadVersionRef.current
    if (showLoading) {
      setLoading(true)
      setError('')
    }
    try {
      const result = await apiData.workspaces.list()
      if (!mountedRef.current || version !== loadVersionRef.current) return null
      const hasLocal =
        Boolean(activeIdRef.current) &&
        result.workspaces.some((workspace) => workspace.id === activeIdRef.current)
      const nextActive = hasLocal ? activeIdRef.current : result.activeWorkspaceId
      setWorkspaces(result.workspaces)
      activeIdRef.current = nextActive
      setActiveWorkspaceId(nextActive)
      setError('')
      return { ...result, activeWorkspaceId: nextActive }
    } catch (cause) {
      if (!mountedRef.current || version !== loadVersionRef.current) return null
      const message =
        cause instanceof Error ? cause.message : 'Não foi possível carregar os workspaces.'
      if (showLoading || !activeIdRef.current) setError(message)
      else setPersistenceError(`Não foi possível atualizar os workspaces. ${message}`)
      return null
    } finally {
      if (mountedRef.current && version === loadVersionRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    resetWorkspaceDataCache()
    const version = ++loadVersionRef.current
    apiData.workspaces
      .list()
      .then(async (result) => {
        if (!mountedRef.current || version !== loadVersionRef.current) return
        setProtectedWorkspaceIds([result.activeWorkspaceId])
        const [, storedPomodoro] = await Promise.all([
          ensureWorkspaceData(result.activeWorkspaceId),
          apiData.storage.get(POMODORO_WORKSPACES_STORAGE_KEY).catch(() => null)
        ])
        if (!mountedRef.current || version !== loadVersionRef.current) return
        let runningWorkspaceId: string | null = null
        if (storedPomodoro !== null) {
          try {
            runningWorkspaceId = getRunningPomodoroWorkspaceId(
              validatePomodoroStore(storedPomodoro)
            )
          } catch {
            runningWorkspaceId = null
          }
        }
        runningPomodoroWorkspaceRef.current = runningWorkspaceId
        setRunningPomodoroWorkspaceIdState(runningWorkspaceId)
        setWorkspaces(result.workspaces)
        activeIdRef.current = result.activeWorkspaceId
        contentIdRef.current = result.activeWorkspaceId
        setProtectedWorkspaceIds([result.activeWorkspaceId])
        setActiveWorkspaceId(result.activeWorkspaceId)
        setContentWorkspaceId(result.activeWorkspaceId)
        setError('')
        const activeIndex = result.workspaces.findIndex(
          (workspace) => workspace.id === result.activeWorkspaceId
        )
        const prefetchIds = new Set<string>()
        if (result.activeWorkspaceId !== GENERAL_WORKSPACE_ID) prefetchIds.add(GENERAL_WORKSPACE_ID)
        const nearest = result.workspaces
          .map((workspace, index) => ({
            id: workspace.id,
            distance: Math.abs(index - Math.max(0, activeIndex))
          }))
          .filter((item) => item.id !== result.activeWorkspaceId)
          .sort((left, right) => left.distance - right.distance)
        for (const item of nearest) {
          if (prefetchIds.size >= MAX_INITIAL_PREFETCH) break
          prefetchIds.add(item.id)
        }
        for (const id of prefetchIds) prefetchWorkspace(id)
      })
      .catch((cause: unknown) => {
        if (!mountedRef.current || version !== loadVersionRef.current) return
        setError(
          cause instanceof Error ? cause.message : 'Não foi possível carregar os workspaces.'
        )
      })
      .finally(() => {
        if (mountedRef.current && version === loadVersionRef.current) setLoading(false)
      })
    return () => {
      mountedRef.current = false
      loadVersionRef.current += 1
      contentSwitchSeqRef.current += 1
      persistTargetRef.current = null
      prefetchQueueRef.current = []
      if (spinnerTimerRef.current !== null) window.clearTimeout(spinnerTimerRef.current)
      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current)
      resetWorkspaceDataCache()
    }
  }, [prefetchWorkspace])

  const persistActive = useCallback((id: string): Promise<void> => {
    persistTargetRef.current = id
    if (persistRunRef.current) return persistRunRef.current
    const run = (async (): Promise<void> => {
      try {
        while (persistTargetRef.current !== null) {
          const target = persistTargetRef.current
          persistTargetRef.current = null
          try {
            await apiData.workspaces.setActive(target)
            if (mountedRef.current && persistTargetRef.current === null) setPersistenceError(null)
          } catch (cause) {
            if (mountedRef.current) {
              const detail = cause instanceof Error ? ` ${cause.message}` : ''
              setPersistenceError(
                `Não foi possível lembrar o último workspace.${detail} Ele pode não ser restaurado ao reabrir o aplicativo.`
              )
            }
          }
        }
      } finally {
        persistRunRef.current = null
      }
    })()
    persistRunRef.current = run
    return run
  }, [])

  const requestContentSwitch = useCallback(
    (id: string): void => {
      const sequence = ++contentSwitchSeqRef.current
      clearSwitchTimers()
      pendingContentRef.current = null
      setLoadingWorkspaceId(null)
      if (hasCachedWorkspaceData(id)) {
        applyContent(id)
        return
      }
      setProtectedWorkspaceIds([activeIdRef.current, contentIdRef.current, id])
      pendingContentRef.current = { id, shownAt: null }
      spinnerTimerRef.current = window.setTimeout(() => {
        spinnerTimerRef.current = null
        if (sequence !== contentSwitchSeqRef.current || pendingContentRef.current?.id !== id) return
        pendingContentRef.current.shownAt = performance.now()
        setLoadingWorkspaceId(id)
      }, SPINNER_DELAY_MS)
      void ensureWorkspaceData(id)
        .then(() => {
          if (sequence !== contentSwitchSeqRef.current) return
          const shownAt =
            pendingContentRef.current?.id === id ? pendingContentRef.current.shownAt : null
          const remaining =
            shownAt === null
              ? 0
              : Math.max(0, SPINNER_MIN_DURATION_MS - (performance.now() - shownAt))
          if (remaining > 0) {
            finishTimerRef.current = window.setTimeout(() => {
              finishTimerRef.current = null
              if (sequence === contentSwitchSeqRef.current) applyContent(id)
            }, remaining)
          } else {
            applyContent(id)
          }
        })
        .catch(() => {
          if (sequence !== contentSwitchSeqRef.current) return
          clearSwitchTimers()
          pendingContentRef.current = null
          setLoadingWorkspaceId(null)
          const fallbackId = contentIdRef.current
          if (fallbackId) {
            activeIdRef.current = fallbackId
            setProtectedWorkspaceIds([fallbackId])
            setActiveWorkspaceId(fallbackId)
            void persistActive(fallbackId)
          }
          setPersistenceError('Não foi possível carregar as tarefas deste workspace.')
        })
    },
    [applyContent, clearSwitchTimers, persistActive]
  )

  const setRunningPomodoroWorkspaceId = useCallback((workspaceId: string | null): void => {
    runningPomodoroWorkspaceRef.current = workspaceId
    setRunningPomodoroWorkspaceIdState(workspaceId)
  }, [])

  const reloadProfileData = useCallback(async (): Promise<void> => {
    const version = ++loadVersionRef.current
    resetWorkspaceDataCache()
    prefetchQueueRef.current = []
    contentSwitchSeqRef.current += 1
    clearSwitchTimers()
    pendingContentRef.current = null
    setLoadingWorkspaceId(null)
    try {
      const result = await apiData.workspaces.list()
      if (!mountedRef.current || version !== loadVersionRef.current) return
      setProtectedWorkspaceIds([result.activeWorkspaceId])
      await ensureWorkspaceData(result.activeWorkspaceId)
      if (!mountedRef.current || version !== loadVersionRef.current) return
      setWorkspaces(result.workspaces)
      activeIdRef.current = result.activeWorkspaceId
      contentIdRef.current = result.activeWorkspaceId
      setProtectedWorkspaceIds([result.activeWorkspaceId])
      setActiveWorkspaceId(result.activeWorkspaceId)
      setContentWorkspaceId(result.activeWorkspaceId)
      setRunningPomodoroWorkspaceId(null)
      setPersistenceError(null)
      setError('')
    } catch (cause) {
      if (!mountedRef.current || version !== loadVersionRef.current) return
      const detail = cause instanceof Error ? ` ${cause.message}` : ''
      setPersistenceError(`Não foi possível atualizar os workspaces após a restauração.${detail}`)
    }
  }, [clearSwitchTimers, setRunningPomodoroWorkspaceId])

  useEffect(() => {
    const handleProfileDataChanged = (): void => {
      void reloadProfileData()
    }
    window.addEventListener(PROFILE_DATA_CHANGED_EVENT, handleProfileDataChanged)
    return () => window.removeEventListener(PROFILE_DATA_CHANGED_EVENT, handleProfileDataChanged)
  }, [reloadProfileData])

  const selectWorkspace = useCallback(
    (id: string): boolean => {
      if (!workspaces.some((workspace) => workspace.id === id) || activeIdRef.current === id)
        return activeIdRef.current === id
      activeIdRef.current = id
      setActiveWorkspaceId(id)
      setPersistenceError(null)
      void persistActive(id)
      requestContentSwitch(id)
      return true
    },
    [persistActive, requestContentSwitch, workspaces]
  )

  const refresh = useCallback(async (): Promise<void> => {
    await load(true)
  }, [load])
  const refreshWorkspaces = useCallback((): Promise<WorkspaceList | null> => load(false), [load])

  const createWorkspace = useCallback(
    async (input: WorkspaceInput): Promise<WorkspaceSummary> => {
      const created = await apiData.workspaces.create(input)
      activeIdRef.current = created.id
      setProtectedWorkspaceIds([created.id])
      seedWorkspaceData(created.id, [])
      setWorkspaces((current) => [...current, created])
      setActiveWorkspaceId(created.id)
      contentSwitchSeqRef.current += 1
      applyContent(created.id)
      setPersistenceError(null)
      await persistActive(created.id)
      return created
    },
    [applyContent, persistActive]
  )

  const updateWorkspace = useCallback(
    async (id: string, input: Partial<WorkspaceInput>): Promise<WorkspaceSummary> => {
      try {
        const updated = await apiData.workspaces.update(id, input)
        setWorkspaces((current) =>
          current.map((workspace) => (workspace.id === id ? updated : workspace))
        )
        return updated
      } catch (cause) {
        await load(false)
        throw cause
      }
    },
    [load]
  )

  const deleteWorkspace = useCallback(
    async (id: string): Promise<WorkspaceDeleteResult> => {
      if (runningPomodoroWorkspaceRef.current === id)
        throw new Error(
          'Pause ou conclua o Pomodoro em execução neste workspace antes de excluí-lo.'
        )
      if (persistTargetRef.current === id) persistTargetRef.current = null
      if (persistRunRef.current) await persistRunRef.current
      try {
        prefetchQueueRef.current = prefetchQueueRef.current.filter((item) => item !== id)
        const result = await apiData.workspaces.delete(id)
        const wasActive = activeIdRef.current === id
        const wasContent = contentIdRef.current === id
        if (wasActive || wasContent) {
          setProtectedWorkspaceIds([GENERAL_WORKSPACE_ID])
          if (!hasCachedWorkspaceData(GENERAL_WORKSPACE_ID))
            await ensureWorkspaceData(GENERAL_WORKSPACE_ID).catch(() => undefined)
          contentSwitchSeqRef.current += 1
          applyContent(GENERAL_WORKSPACE_ID)
          if (wasActive) {
            activeIdRef.current = GENERAL_WORKSPACE_ID
            setActiveWorkspaceId(GENERAL_WORKSPACE_ID)
            setPersistenceError(null)
          } else {
            requestContentSwitch(activeIdRef.current)
          }
        }
        removeCachedWorkspace(id)
        setWorkspaces((current) => current.filter((workspace) => workspace.id !== id))
        return result
      } catch (cause) {
        await load(false)
        throw cause
      }
    },
    [applyContent, load, requestContentSwitch]
  )

  const dismissPersistenceError = useCallback((): void => setPersistenceError(null), [])

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      activeWorkspaceId,
      contentWorkspaceId,
      loadingWorkspaceId,
      activeWorkspace: workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
      loading,
      error,
      persistenceError,
      runningPomodoroWorkspaceId,
      setRunningPomodoroWorkspaceId,
      activeTrackerWorkspaceId,
      selectWorkspace,
      prefetchWorkspace,
      refresh,
      refreshWorkspaces,
      createWorkspace,
      updateWorkspace,
      deleteWorkspace,
      dismissPersistenceError
    }),
    [
      workspaces,
      activeWorkspaceId,
      contentWorkspaceId,
      loadingWorkspaceId,
      loading,
      error,
      persistenceError,
      runningPomodoroWorkspaceId,
      setRunningPomodoroWorkspaceId,
      activeTrackerWorkspaceId,
      selectWorkspace,
      prefetchWorkspace,
      refresh,
      refreshWorkspaces,
      createWorkspace,
      updateWorkspace,
      deleteWorkspace,
      dismissPersistenceError
    ]
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}
