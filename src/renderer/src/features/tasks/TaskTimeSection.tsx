import type { TimeSectionProps, TaskSessionsState } from './useTaskSessions'
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { data as apiData } from '../../api/data'
import { Button, ContentSection, DateTimePicker, Input } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { TimeTrackerControl } from './TimeTrackerControl'
import { formatEstimate, formatDateTime } from './taskUtils'
import { usePreferences } from '../settings/preferencesContext'
import { tr } from '../../../../shared/i18n'
const TIME_SESSION_PAGE_SIZE = 8
export function TaskTimeSection({
  editing,
  state,
  ...props
}: TimeSectionProps & {
  editing: boolean
  state: TaskSessionsState
}): React.JSX.Element {
  const {
    task,
    trackerActive,
    trackerStartedAt,
    trackedSeconds,
    currentTime,
    onTrackerToggle,
    trackerDisabled,
    trackerUnavailable,
    trackerRunning,
    onTimeMutation
  } = props
  const {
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
  } = state
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  return (
    <>
      {' '}
      {editing ? (
        <ContentSection
          collapsible={true}
          defaultCollapsed={true}
          title={tr('taskTimeSection.rastreamentoDeTempo')}
          className="form-field full-field task-form-section"
        >
          <div className={`task-tracker-summary${trackerActive ? ' is-running' : ''}`}>
            <div className="task-tracker-summary-heading">
              <span className="task-tracker-total-label">
                {tr('taskTimeSection.tempoRastreado')}
              </span>
              <span className="task-tracker-state">
                {trackerActive ? tr('taskTimeSection.emAndamento') : tr('taskTimeSection.pausado')}
              </span>
            </div>
            <div className="task-dialog-tracker">
              <TimeTrackerControl
                taskId={task.id}
                taskTitle={task.title}
                active={trackerActive}
                startedAt={trackerStartedAt}
                totalSeconds={trackedSeconds}
                currentTime={currentTime}
                onToggle={onTrackerToggle}
                disabled={trackerDisabled || sessionBusy || (trackerUnavailable && !trackerActive)}
                onReset={async () => {
                  setSessionBusy(true)
                  try {
                    await onTimeMutation(() => apiData.tracker.reset(task.id))
                    await refreshSessions()
                    setSessionPage(1)
                    setEditingSession(null)
                    setSessionStart('')
                    setSessionEnd('')
                    setSessionDuration('')
                    setSessionError('')
                  } catch (resetError) {
                    setSessionError(
                      resetError instanceof Error
                        ? resetError.message
                        : tr('taskTimeSection.naoFoiPossivelReiniciarO')
                    )
                  } finally {
                    setSessionBusy(false)
                  }
                }}
              />
            </div>
          </div>
          <div className="time-comparison mt-5">
            <div>
              <span>{tr('taskTimeSection.tempoEstimado')}</span>
              <strong>
                {task.estimatedSeconds === null
                  ? tr('taskTimeSection.semEstimativa')
                  : formatEstimate(task.estimatedSeconds)}
              </strong>
            </div>
            <div>
              <span>{tr('taskTimeSection.tempoReal')}</span>
              <strong>
                {formatEstimate(
                  trackedSeconds +
                    (trackerActive && trackerStartedAt
                      ? Math.max(
                          0,
                          Math.floor((currentTime - new Date(trackerStartedAt).getTime()) / 1000)
                        )
                      : 0)
                )}
              </strong>
            </div>
          </div>
          <div className="time-session-form">
            <h3>
              {editingSession
                ? tr('taskTimeSection.editarSessao')
                : tr('taskTimeSection.adicionarSessaoManual')}
            </h3>
            <div className="time-session-fields">
              <label className="form-field">
                <span>{tr('ganttBoard.inicio2')}</span>
                <DateTimePicker
                  label={tr('taskTimeSection.inicioDaSessao')}
                  value={sessionStart}
                  onChange={(value) => {
                    setSessionStart(value)
                    updateSessionDuration(value, sessionEnd)
                  }}
                />
              </label>
              <label className="form-field">
                <span>{tr('taskTimeSection.termino')}</span>
                <DateTimePicker
                  label={tr('taskTimeSection.terminoDaSessao')}
                  value={sessionEnd}
                  onChange={(value) => {
                    setSessionEnd(value)
                    updateSessionDuration(sessionStart, value)
                  }}
                />
              </label>
              <label className="form-field">
                <span>{tr('taskTimeSection.duracao')}</span>
                <Input
                  className="duration-input"
                  aria-label={tr('taskTimeSection.duracaoDaSessao')}
                  placeholder="Ex.: 1h 20m"
                  value={sessionDuration}
                  onChange={(event) => setSessionDuration(event.target.value)}
                />
              </label>
            </div>
            <div className="time-session-form-actions">
              {editingSession && (
                <Button
                  data-sound="back"
                  variant="ghost"
                  type="button"
                  onClick={() => setEditingSession(null)}
                >
                  {tr('taskDetailsDialog.cancelarEdicao')}
                </Button>
              )}
              <Button
                variant="secondary"
                type="button"
                data-sound="confirm"
                disabled={
                  sessionBusy ||
                  trackerRunning ||
                  !sessionStart ||
                  !sessionEnd ||
                  !sessionDuration.trim()
                }
                onClick={() => void saveSession()}
              >
                <Plus size={13} />
                {editingSession
                  ? tr('taskTimeSection.salvarSessao')
                  : tr('taskTimeSection.adicionarSessao')}
              </Button>
            </div>
            {sessionError && (
              <span className="field-error" role="alert">
                {sessionError}
              </span>
            )}
          </div>
          <div className="time-session-history">
            <h3>{tr('taskTimeSection.historicoDeSessoes')}</h3>
            {sessions.length === 0 ? (
              <p className="time-session-empty">{tr('taskTimeSection.nenhumaSessaoRegistrada')}</p>
            ) : (
              <>
                <div className="time-session-list-header">
                  <span>{tr('ganttBoard.inicio2')}</span>
                  <span>{tr('taskTimeSection.termino')}</span>
                  <span>{tr('taskTimeSection.duracao')}</span>
                  <span className="sr-only">{tr('taskTimeSection.acoes')}</span>
                </div>
                {visibleSessions.map((session) => (
                  <div className="time-session-row" key={session.id}>
                    <time dateTime={session.startedAt}>
                      {formatDateTime(session.startedAt, humanDateOptions)}
                    </time>
                    <time dateTime={session.endedAt}>
                      {formatDateTime(session.endedAt, humanDateOptions)}
                    </time>
                    <strong>{formatEstimate(session.durationSeconds)}</strong>
                    <span className="time-session-actions">
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={tr('taskTimeSection.editarSessao')}
                        disabled={sessionBusy || trackerRunning}
                        onClick={() => beginSessionEdit(session)}
                      >
                        <Pencil size={13} />
                      </Button>
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={tr('taskTimeSection.excluirSessao')}
                        disabled={sessionBusy || trackerRunning}
                        onClick={() => setPendingSessionDelete(session)}
                      >
                        <Trash2 size={13} />
                      </Button>
                    </span>
                  </div>
                ))}
                {sessionPageCount > 1 && (
                  <nav
                    className="time-session-pagination"
                    aria-label={tr('taskTimeSection.paginacaoDoHistorico')}
                  >
                    <span>
                      {tr('taskTimeSection.de', {
                        v: Math.min(
                          (currentSessionPage - 1) * TIME_SESSION_PAGE_SIZE + 1,
                          sessions.length
                        ),
                        v2: Math.min(currentSessionPage * TIME_SESSION_PAGE_SIZE, sessions.length),
                        count: sessions.length
                      })}
                    </span>
                    <div>
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={tr('taskTimeSection.paginaAnteriorDoHistorico')}
                        disabled={currentSessionPage <= 1}
                        onClick={() => setSessionPage((page) => Math.max(1, page - 1))}
                      >
                        <ChevronLeft size={14} />
                      </Button>
                      <span>
                        {tr('taskTimeSection.paginaDe', { currentSessionPage, sessionPageCount })}
                      </span>
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={tr('taskTimeSection.proximaPaginaDoHistorico')}
                        disabled={currentSessionPage >= sessionPageCount}
                        onClick={() =>
                          setSessionPage((page) => Math.min(sessionPageCount, page + 1))
                        }
                      >
                        <ChevronRight size={14} />
                      </Button>
                    </div>
                  </nav>
                )}
              </>
            )}
          </div>
        </ContentSection>
      ) : (
        <ContentSection
          title={tr('taskTimeSection.rastreamentoDeTempo')}
          className="task-detail-section"
        >
          <div className="task-detail-section-heading">
            <span>
              {trackerActive ? tr('taskTimeSection.emAndamento') : tr('taskTimeSection.pausado')}
            </span>
          </div>
          <TimeTrackerControl
            taskId={task.id}
            taskTitle={task.title}
            active={trackerActive}
            startedAt={trackerStartedAt}
            totalSeconds={trackedSeconds}
            currentTime={currentTime}
            onToggle={onTrackerToggle}
            disabled={trackerDisabled || (trackerUnavailable && !trackerActive)}
          />
          {sessions.length ? (
            <ul className="task-detail-sessions">
              {sessions.map((session) => (
                <li key={session.id}>
                  <span>
                    {formatDateTime(session.startedAt, humanDateOptions)} —{' '}
                    {formatDateTime(session.endedAt, humanDateOptions)}
                  </span>
                  <strong>{formatEstimate(session.durationSeconds)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="task-detail-empty">{tr('taskTimeSection.nenhumaSessaoRegistrada')}</p>
          )}
        </ContentSection>
      )}{' '}
      {pendingSessionDelete && (
        <ConfirmationDialog
          title={tr('taskTimeSection.excluirSessao2')}
          message={tr('taskTimeSection.excluirEstaSessaoDeTrabalho')}
          confirmLabel={tr('taskTimeSection.excluirSessao')}
          onCancel={() => setPendingSessionDelete(null)}
          onConfirm={() => {
            const session = pendingSessionDelete
            setPendingSessionDelete(null)
            void removeSession(session)
          }}
        />
      )}
    </>
  )
}
