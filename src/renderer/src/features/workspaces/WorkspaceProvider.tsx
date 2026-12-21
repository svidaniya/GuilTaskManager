import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { WorkspaceSummary } from '../../../../shared/workspace'
import { data as apiData } from '../../api/data'
import { WorkspaceContext, type WorkspaceContextValue } from './workspaceContext'

export function WorkspaceProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [persistenceError, setPersistenceError] = useState<string | null>(null)
  const activeIdRef = useRef('')
  const loadVersionRef = useRef(0)
  const mountedRef = useRef(true)
  const persistTargetRef = useRef<string | null>(null)
  const persistRunningRef = useRef(false)

  const load = useCallback(async (showLoading: boolean): Promise<void> => {
    const version = ++loadVersionRef.current
    if (showLoading) {
      setLoading(true)
      setError('')
    }
    try {
      const result = await apiData.workspaces.list()
      if (!mountedRef.current || version !== loadVersionRef.current) return
      setWorkspaces(result.workspaces)
      activeIdRef.current = result.activeWorkspaceId
      setActiveWorkspaceId(result.activeWorkspaceId)
      setError('')
    } catch (cause) {
      if (!mountedRef.current || version !== loadVersionRef.current) return
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os workspaces.')
    } finally {
      if (mountedRef.current && version === loadVersionRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const version = ++loadVersionRef.current
    apiData.workspaces
      .list()
      .then((result) => {
        if (!mountedRef.current || version !== loadVersionRef.current) return
        setWorkspaces(result.workspaces)
        activeIdRef.current = result.activeWorkspaceId
        setActiveWorkspaceId(result.activeWorkspaceId)
        setError('')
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
      persistTargetRef.current = null
    }
  }, [])

  const persistActive = useCallback(async (id: string): Promise<void> => {
    persistTargetRef.current = id
    if (persistRunningRef.current) return
    persistRunningRef.current = true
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
      persistRunningRef.current = false
    }
  }, [])

  const selectWorkspace = useCallback(
    (id: string): void => {
      if (!workspaces.some((workspace) => workspace.id === id) || activeIdRef.current === id) return
      activeIdRef.current = id
      setActiveWorkspaceId(id)
      setPersistenceError(null)
      void persistActive(id)
    },
    [persistActive, workspaces]
  )

  const refresh = useCallback((): Promise<void> => load(true), [load])

  const dismissPersistenceError = useCallback((): void => setPersistenceError(null), [])

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      activeWorkspaceId,
      activeWorkspace: workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
      loading,
      error,
      persistenceError,
      selectWorkspace,
      refresh,
      dismissPersistenceError
    }),
    [
      workspaces,
      activeWorkspaceId,
      loading,
      error,
      persistenceError,
      selectWorkspace,
      refresh,
      dismissPersistenceError
    ]
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}
