import { useEffect, useRef, useState } from 'react'
import type { Task, TimeSession, TimeTrackerState } from '../../../../shared/task'
import { data as apiData } from '../../api/data'
import { formatEstimate, parseDuration, toLocalDateTime, toIsoDateTime } from './taskUtils'
import { tr } from '../../../../shared/i18n'
// datetime-local inputs and toLocalDateTime display minutes, truncating stored seconds.
// Allow one minute when comparing a recorded duration with that displayed interval.
const SESSION_DURATION_TOLERANCE_MS = 60_000
const TIME_SESSION_PAGE_SIZE = 8
export type TimeSectionProps = {
  task: Task
  trackerActive: boolean
  trackerStartedAt: string | null
  trackedSeconds: number
  currentTime: number
  onTrackerToggle: (taskId: string, active: boolean) => void
  trackerDisabled: boolean
  trackerUnavailable: boolean
  trackerRunning: boolean
  onTimeMutation: (operation: () => Promise<TimeTrackerState>) => Promise<void>
}
export interface TaskSessionsState {
  sessions: TimeSession[]
  sessionStart: string
  sessionEnd: string
  sessionDuration: string
  editingSession: TimeSession | null
  sessionError: string
  sessionBusy: boolean
  pendingSessionDelete: TimeSession | null
  setSessionStart: React.Dispatch<React.SetStateAction<string>>
  setSessionEnd: React.Dispatch<React.SetStateAction<string>>
  setSessionDuration: React.Dispatch<React.SetStateAction<string>>
  setEditingSession: React.Dispatch<React.SetStateAction<TimeSession | null>>
  setSessionError: React.Dispatch<React.SetStateAction<string>>
  setSessionBusy: React.Dispatch<React.SetStateAction<boolean>>
  setPendingSessionDelete: React.Dispatch<React.SetStateAction<TimeSession | null>>
  sessionPageCount: number
  currentSessionPage: number
  visibleSessions: TimeSession[]
  setSessionPage: React.Dispatch<React.SetStateAction<number>>
  refreshSessions: () => Promise<void>
  updateSessionDuration: (start: string, end: string) => void
  beginSessionEdit: (session: TimeSession) => void
  saveSession: () => Promise<void>
  removeSession: (session: TimeSession) => Promise<void>
}
export function useTaskSessions({
  task,
  trackerActive,
  trackerStartedAt,
  onTimeMutation
}: TimeSectionProps): TaskSessionsState {
  const [sessions, setSessions] = useState<TimeSession[]>([])
  const [sessionStart, setSessionStart] = useState('')
  const [sessionEnd, setSessionEnd] = useState('')
  const [sessionDuration, setSessionDuration] = useState('')
  const [editingSession, setEditingSession] = useState<TimeSession | null>(null)
  const [sessionError, setSessionError] = useState('')
  const [sessionBusy, setSessionBusy] = useState(false)
  const [pendingSessionDelete, setPendingSessionDelete] = useState<TimeSession | null>(null)
  const [sessionPage, setSessionPage] = useState(1)
  const previousTaskIdRef = useRef(task.id)
  const sessionPageCount = Math.max(1, Math.ceil(sessions.length / TIME_SESSION_PAGE_SIZE))
  const currentSessionPage = Math.min(sessionPage, sessionPageCount)
  const visibleSessions = sessions.slice(
    (currentSessionPage - 1) * TIME_SESSION_PAGE_SIZE,
    currentSessionPage * TIME_SESSION_PAGE_SIZE
  )

  async function refreshSessions(): Promise<void> {
    const loadedSessions = await apiData.tracker.sessions.list(task.id)
    setSessions(loadedSessions)
    setSessionPage((page) =>
      Math.min(page, Math.max(1, Math.ceil(loadedSessions.length / TIME_SESSION_PAGE_SIZE)))
    )
  }
  useEffect(() => {
    let cancelled = false
    const taskChanged = previousTaskIdRef.current !== task.id
    previousTaskIdRef.current = task.id
    apiData.tracker.sessions
      .list(task.id)
      .then((loadedSessions) => {
        if (!cancelled) {
          setSessions(loadedSessions)
          if (taskChanged) setSessionPage(1)
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled)
          setSessionError(
            loadError instanceof Error
              ? loadError.message
              : tr('useTaskSessions.naoFoiPossivelCarregarO')
          )
      })
    return () => {
      cancelled = true
    }
  }, [task.id, trackerActive, trackerStartedAt])

  function updateSessionDuration(start: string, end: string): void {
    if (!start || !end) return
    const seconds = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000)
    setSessionDuration(seconds > 0 ? formatEstimate(seconds) : '')
  }

  function beginSessionEdit(session: TimeSession): void {
    const start = toLocalDateTime(session.startedAt)
    const end = toLocalDateTime(session.endedAt)
    setEditingSession(session)
    setSessionStart(start)
    setSessionEnd(end)
    setSessionDuration(formatEstimate(session.durationSeconds))
    setSessionError('')
  }

  async function saveSession(): Promise<void> {
    let durationSeconds: number | null
    try {
      durationSeconds = parseDuration(sessionDuration)
    } catch (error) {
      setSessionError(
        error instanceof Error ? error.message : tr('useTaskSessions.duracaoInvalida')
      )
      return
    }
    if (!sessionStart || !sessionEnd) {
      setSessionError(tr('useTaskSessions.informeOInicioEO'))
      return
    }
    if (!durationSeconds || !Number.isSafeInteger(durationSeconds)) {
      setSessionError(tr('useTaskSessions.informeUmaDuracaoMaiorQue'))
      return
    }
    const startMs = new Date(sessionStart).getTime()
    const endMs = new Date(sessionEnd).getTime()
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      setSessionError(tr('useTaskSessions.oTerminoDeveSerPosterior'))
      return
    }
    const expectedEnd = startMs + durationSeconds * 1000
    if (Math.abs(endMs - expectedEnd) > SESSION_DURATION_TOLERANCE_MS) {
      setSessionError(tr('useTaskSessions.aDuracaoDeveCorresponderAo'))
      return
    }
    setSessionBusy(true)
    try {
      const wasEditing = Boolean(editingSession)
      const input = { startedAt: toIsoDateTime(sessionStart)!, endedAt: toIsoDateTime(sessionEnd)! }
      await onTimeMutation(() =>
        editingSession
          ? apiData.tracker.sessions.update(editingSession.id, input)
          : apiData.tracker.sessions.create(task.id, input)
      )
      await refreshSessions()
      if (!wasEditing) setSessionPage(1)
      setEditingSession(null)
      setSessionStart('')
      setSessionEnd('')
      setSessionDuration('')
      setSessionError('')
    } catch (error) {
      setSessionError(
        error instanceof Error ? error.message : tr('useTaskSessions.naoFoiPossivelSalvarA')
      )
    } finally {
      setSessionBusy(false)
    }
  }

  async function removeSession(session: TimeSession): Promise<void> {
    setSessionBusy(true)
    try {
      await onTimeMutation(() => apiData.tracker.sessions.delete(session.id))
      await refreshSessions()
      if (editingSession?.id === session.id) setEditingSession(null)
      setSessionError('')
    } catch (error) {
      setSessionError(
        error instanceof Error ? error.message : tr('useTaskSessions.naoFoiPossivelExcluirA')
      )
    } finally {
      setSessionBusy(false)
    }
  }

  return {
    sessions,
    sessionStart,
    setSessionStart,
    sessionEnd,
    setSessionEnd,
    sessionDuration,
    setSessionDuration,
    editingSession,
    setEditingSession,
    sessionError,
    setSessionError,
    sessionBusy,
    setSessionBusy,
    pendingSessionDelete,
    setPendingSessionDelete,
    sessionPageCount,
    currentSessionPage,
    visibleSessions,
    setSessionPage,
    refreshSessions,
    updateSessionDuration,
    beginSessionEdit,
    saveSession,
    removeSession
  }
}
