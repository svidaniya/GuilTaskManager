import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { WorkspaceSummary } from '../../../../shared/workspace'
import { AppToast } from '../../components/AppToast'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { AdaptivePopover, Button } from '../../components/ui'
import { WorkspaceDialog, type WorkspaceDialogTarget } from './WorkspaceDialog'
import { useWorkspaces } from './workspaceContext'
import { WorkspaceIconGlyph } from './workspaceIcons'

interface Notice {
  id: number
  kind: 'success' | 'error'
  message: string
}

type PendingPomodoroAction =
  | { kind: 'switch'; workspaceId: string; workspaceName: string }
  | { kind: 'create' }
  | { kind: 'delete'; workspaceId: string; workspaceName: string }

function pomodoroActionCopy(action: PendingPomodoroAction): {
  title: string
  message: string
  confirmLabel: string
} {
  if (action.kind === 'switch')
    return {
      title: 'Trocar de workspace?',
      message: `O Pomodoro atual está em execução. Se você trocar para “${action.workspaceName}”, ele será resetado e este ciclo não será contabilizado.`,
      confirmLabel: 'Resetar e trocar'
    }
  if (action.kind === 'create')
    return {
      title: 'Criar outro workspace?',
      message:
        'O Pomodoro atual está em execução. Para criar e trocar para um novo workspace, ele será resetado e este ciclo não será contabilizado.',
      confirmLabel: 'Resetar e continuar'
    }
  return {
    title: 'Excluir workspace ativo?',
    message: `O Pomodoro atual está em execução. Para excluir “${action.workspaceName}” e ir para o Geral, ele será resetado e este ciclo não será contabilizado.`,
    confirmLabel: 'Resetar e continuar'
  }
}

function routineUsage(workspace: WorkspaceSummary): string {
  return workspace.routineCount === 1 ? 'uma rotina' : `${workspace.routineCount} rotinas`
}

function lockNotice(workspace: WorkspaceSummary): string {
  const one = workspace.routineCount === 1
  return `Este workspace está em uso por ${routineUsage(workspace)}. Troque o workspace ${
    one ? 'da rotina' : 'das rotinas'
  } antes de editá-lo ou excluí-lo.`
}

function deleteMessage(workspace: WorkspaceSummary): string {
  if (workspace.taskCount === 0)
    return `O workspace “${workspace.name}” está vazio e será excluído permanentemente. Esta ação não pode ser desfeita.`
  const tasks =
    workspace.taskCount === 1
      ? '1 tarefa será apagada'
      : `${workspace.taskCount} tarefas serão apagadas`
  return `Excluir o workspace “${workspace.name}”? ${tasks}, incluindo subtarefas, vínculos com tags e histórico de tempo. Esta ação não pode ser desfeita.`
}

function WorkspaceTabMenu({
  workspace,
  anchorRef,
  onClose,
  onEdit,
  onDelete
}: {
  workspace: WorkspaceSummary
  anchorRef: { current: HTMLElement | null }
  onClose: (restoreFocus: boolean) => void
  onEdit: () => void
  onDelete: () => void
}): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)
  const locked = workspace.routineCount > 0
  const noteId = `workspace-menu-note-${workspace.id}`

  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const first = menu.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
    ;(first ?? menu).focus()
  }, [])

  function menuItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    )
  }

  return (
    <AdaptivePopover anchorRef={anchorRef} onDismiss={() => onClose(false)}>
      <div
        ref={menuRef}
        className="workspace-tab-menu"
        role="menu"
        aria-label={`Ações do workspace ${workspace.name}`}
        tabIndex={-1}
        onBlur={(event) => {
          const next = event.relatedTarget
          if (
            next instanceof Node &&
            (menuRef.current?.contains(next) || anchorRef.current?.contains(next))
          )
            return
          onClose(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose(true)
            return
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
          const items = menuItems()
          if (!items.length) return
          event.preventDefault()
          const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
          let nextIndex = 0
          if (event.key === 'End') nextIndex = items.length - 1
          else if (event.key === 'ArrowDown')
            nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length
          else if (event.key === 'ArrowUp')
            nextIndex =
              currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length
          items[nextIndex].focus()
        }}
      >
        <button
          type="button"
          role="menuitem"
          className="workspace-tab-menu-item"
          disabled={locked}
          aria-describedby={locked ? noteId : undefined}
          onClick={() => {
            onClose(true)
            onEdit()
          }}
        >
          <Pencil size={14} aria-hidden="true" />
          <span>Editar</span>
        </button>
        <button
          type="button"
          role="menuitem"
          className="workspace-tab-menu-item is-destructive"
          disabled={locked}
          aria-describedby={locked ? noteId : undefined}
          onClick={() => {
            onClose(true)
            onDelete()
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>Excluir</span>
        </button>
        {locked && (
          <p className="workspace-tab-menu-note" id={noteId}>
            Em uso por {routineUsage(workspace)}. Troque o workspace{' '}
            {workspace.routineCount === 1 ? 'da rotina' : 'das rotinas'} para liberar.
          </p>
        )}
      </div>
    </AdaptivePopover>
  )
}

export function WorkspaceTabs(): React.JSX.Element {
  const {
    workspaces,
    activeWorkspaceId,
    loadingWorkspaceId,
    pomodoroRunning,
    resetPomodoroForWorkspaceSwitch,
    selectWorkspace,
    prefetchWorkspace,
    refreshWorkspaces,
    deleteWorkspace
  } = useWorkspaces()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef(new Map<string, HTMLButtonElement>())
  const menuTriggerRefs = useRef(new Map<string, HTMLButtonElement>())
  const menuAnchorRef = useRef<HTMLElement | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<WorkspaceDialogTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceSummary | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [pendingPomodoroAction, setPendingPomodoroAction] = useState<PendingPomodoroAction | null>(
    null
  )
  const [pomodoroActionBusy, setPomodoroActionBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const noticeCounter = useRef(0)
  const [overflowing, setOverflowing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const suppressClickRef = useRef(false)
  const dragCleanupRef = useRef<(() => void) | null>(null)

  function showNotice(kind: Notice['kind'], message: string): void {
    noticeCounter.current += 1
    setNotice({ id: noticeCounter.current, kind, message })
  }

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const updateOverflow = (): void =>
      setOverflowing(scroller.scrollWidth > scroller.clientWidth + 1)
    updateOverflow()
    const observer = new ResizeObserver(updateOverflow)
    observer.observe(scroller)
    window.addEventListener('resize', updateOverflow)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateOverflow)
    }
  }, [workspaces])

  useEffect(
    () => () => {
      dragCleanupRef.current?.()
    },
    []
  )

  function beginDrag(event: React.PointerEvent<HTMLDivElement>): void {
    const scroller = scrollerRef.current
    if (!scroller || !overflowing || event.pointerType === 'touch' || event.button !== 0) return
    const startX = event.clientX
    const startLeft = scroller.scrollLeft
    const pointerId = event.pointerId
    let moved = false
    function cleanup(): void {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleEnd)
      window.removeEventListener('pointercancel', handleEnd)
      if (scroller?.hasPointerCapture(pointerId)) scroller.releasePointerCapture(pointerId)
      dragCleanupRef.current = null
      setDragging(false)
    }
    function handleMove(moveEvent: PointerEvent): void {
      if (moveEvent.pointerId !== pointerId) return
      const delta = moveEvent.clientX - startX
      if (!moved && Math.abs(delta) >= 4) {
        moved = true
        setDragging(true)
        try {
          scroller?.setPointerCapture(pointerId)
        } catch {
          // Pointer capture is optional; window listeners still finish the drag.
        }
      }
      if (!moved) return
      moveEvent.preventDefault()
      scroller!.scrollLeft = startLeft - delta
    }
    function handleEnd(upEvent: PointerEvent): void {
      if (upEvent.pointerId !== pointerId) return
      if (moved) {
        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
      }
      cleanup()
    }
    dragCleanupRef.current?.()
    window.addEventListener('pointermove', handleMove, { passive: false })
    window.addEventListener('pointerup', handleEnd)
    window.addEventListener('pointercancel', handleEnd)
    dragCleanupRef.current = cleanup
  }

  useEffect(() => {
    const tab = tabRefs.current.get(activeWorkspaceId)
    const scroller = scrollerRef.current
    if (!tab || !scroller) return
    const tabBounds = tab.getBoundingClientRect()
    const scrollerBounds = scroller.getBoundingClientRect()
    let delta = 0
    if (tabBounds.left < scrollerBounds.left) delta = tabBounds.left - scrollerBounds.left - 12
    else if (tabBounds.right > scrollerBounds.right)
      delta = tabBounds.right - scrollerBounds.right + 12
    if (!delta) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scroller.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [activeWorkspaceId, workspaces])

  function focusTab(index: number): void {
    const workspace = workspaces[index]
    if (!workspace) return
    tabRefs.current.get(workspace.id)?.focus()
  }

  function closeMenu(restoreFocus: boolean): void {
    if (restoreFocus && menuId) menuTriggerRefs.current.get(menuId)?.focus()
    setMenuId(null)
  }

  async function proceedDelete(workspaceId: string): Promise<void> {
    const latest = await refreshWorkspaces()
    if (!latest) {
      showNotice('error', 'Não foi possível consultar o workspace. Tente novamente.')
      return
    }
    const fresh = latest.workspaces.find((item) => item.id === workspaceId)
    if (!fresh) {
      showNotice('error', 'Este workspace não existe mais.')
      return
    }
    if (fresh.isDefault) {
      showNotice('error', 'O workspace Geral é padrão do GuiL e não pode ser excluído.')
      return
    }
    if (fresh.routineCount > 0) {
      showNotice('error', lockNotice(fresh))
      return
    }
    setDeleteTarget(fresh)
  }

  async function requestDelete(workspace: WorkspaceSummary): Promise<void> {
    if (pomodoroRunning && workspace.id === activeWorkspaceId) {
      setPendingPomodoroAction({
        kind: 'delete',
        workspaceId: workspace.id,
        workspaceName: workspace.name
      })
      return
    }
    await proceedDelete(workspace.id)
  }

  async function confirmPomodoroAction(): Promise<void> {
    if (!pendingPomodoroAction || pomodoroActionBusy) return
    const action = pendingPomodoroAction
    setPomodoroActionBusy(true)
    try {
      await resetPomodoroForWorkspaceSwitch()
      setPendingPomodoroAction(null)
      if (action.kind === 'switch') {
        if (!selectWorkspace(action.workspaceId))
          showNotice('error', 'Não foi possível trocar de workspace.')
      } else if (action.kind === 'create') {
        setDialog({ mode: 'create' })
      } else {
        await proceedDelete(action.workspaceId)
      }
    } catch (cause) {
      setPendingPomodoroAction(null)
      showNotice(
        'error',
        cause instanceof Error ? cause.message : 'Não foi possível resetar o Pomodoro.'
      )
    } finally {
      setPomodoroActionBusy(false)
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!deleteTarget || deleteBusy) return
    const target = deleteTarget
    setDeleteBusy(true)
    try {
      const result = await deleteWorkspace(target.id)
      setDeleteTarget(null)
      const count = result.deletedTaskCount
      showNotice(
        'success',
        count === 0
          ? `Workspace “${target.name}” excluído.`
          : `Workspace “${target.name}” excluído com ${count} ${
              count === 1 ? 'tarefa' : 'tarefas'
            }.`
      )
    } catch (cause) {
      setDeleteTarget(null)
      showNotice(
        'error',
        cause instanceof Error ? cause.message : 'Não foi possível excluir o workspace.'
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <>
      <div className="workspace-tabs-bar">
        <div
          className={`workspace-tabs-scroll${overflowing ? ' is-scrollable' : ''}${
            dragging ? ' is-dragging' : ''
          }`}
          ref={scrollerRef}
          role="tablist"
          aria-label="Workspaces"
          onPointerDown={beginDrag}
          onClickCapture={(event) => {
            if (!suppressClickRef.current) return
            suppressClickRef.current = false
            event.preventDefault()
            event.stopPropagation()
          }}
        >
          <span
            key={workspaces.map((workspace) => workspace.id).join('|')}
            className="workspace-tab-indicator"
            aria-hidden="true"
            style={{
              transform: `translateX(calc(${Math.max(
                0,
                workspaces.findIndex((workspace) => workspace.id === activeWorkspaceId)
              )} * (var(--workspace-tab-width) + 4px)))`
            }}
          />
          {workspaces.map((workspace, index) => {
            const selected = workspace.id === activeWorkspaceId
            const tooltip =
              pomodoroRunning && !selected
                ? 'Pomodoro em execução — trocar resetará o Pomodoro atual'
                : workspace.description
                  ? `${workspace.name} — ${workspace.description}`
                  : workspace.name
            return (
              <div
                key={workspace.id}
                className="workspace-tab-item"
                data-active={selected ? 'true' : undefined}
              >
                <button
                  ref={(element) => {
                    if (element) tabRefs.current.set(workspace.id, element)
                    else tabRefs.current.delete(workspace.id)
                  }}
                  id={`workspace-tab-${workspace.id}`}
                  type="button"
                  role="tab"
                  className="workspace-tab"
                  aria-selected={selected}
                  aria-controls="workspace-tabpanel"
                  aria-busy={loadingWorkspaceId === workspace.id}
                  tabIndex={selected ? 0 : -1}
                  title={tooltip}
                  onPointerEnter={() => prefetchWorkspace(workspace.id)}
                  onFocus={() => prefetchWorkspace(workspace.id)}
                  onClick={() => {
                    if (selected) return
                    if (pomodoroRunning) {
                      setPendingPomodoroAction({
                        kind: 'switch',
                        workspaceId: workspace.id,
                        workspaceName: workspace.name
                      })
                      return
                    }
                    if (!selectWorkspace(workspace.id))
                      showNotice('error', 'Não foi possível trocar de workspace.')
                  }}
                  onKeyDown={(event) => {
                    let nextIndex: number | null = null
                    if (event.key === 'ArrowRight') nextIndex = (index + 1) % workspaces.length
                    else if (event.key === 'ArrowLeft')
                      nextIndex = (index - 1 + workspaces.length) % workspaces.length
                    else if (event.key === 'Home') nextIndex = 0
                    else if (event.key === 'End') nextIndex = workspaces.length - 1
                    if (nextIndex === null) return
                    event.preventDefault()
                    focusTab(nextIndex)
                  }}
                >
                  {loadingWorkspaceId === workspace.id ? (
                    <span className="workspace-tab-spinner" aria-hidden="true" />
                  ) : (
                    <WorkspaceIconGlyph icon={workspace.icon} />
                  )}
                  <span className="workspace-tab-label">{workspace.name}</span>
                </button>
                {!workspace.isDefault && (
                  <button
                    ref={(element) => {
                      if (element) menuTriggerRefs.current.set(workspace.id, element)
                      else menuTriggerRefs.current.delete(workspace.id)
                    }}
                    type="button"
                    className="workspace-tab-menu-trigger"
                    aria-label={`Ações do workspace ${workspace.name}`}
                    title="Ações do workspace"
                    aria-haspopup="menu"
                    aria-expanded={menuId === workspace.id}
                    onClick={(event) => {
                      const trigger = event.currentTarget
                      if (menuId === workspace.id) {
                        setMenuId(null)
                        return
                      }
                      menuAnchorRef.current = trigger
                      setMenuId(workspace.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowDown') return
                      event.preventDefault()
                      menuAnchorRef.current = event.currentTarget
                      setMenuId(workspace.id)
                    }}
                  >
                    <MoreHorizontal size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <Button
          className="workspace-tabs-add"
          variant="ghost"
          type="button"
          iconOnly
          aria-label="Novo workspace"
          title="Novo workspace"
          onClick={() => {
            setMenuId(null)
            if (pomodoroRunning) {
              setPendingPomodoroAction({ kind: 'create' })
              return
            }
            setDialog({ mode: 'create' })
          }}
        >
          <Plus size={16} aria-hidden="true" />
        </Button>
      </div>

      {menuId &&
        (() => {
          const workspace = workspaces.find((item) => item.id === menuId)
          if (!workspace || workspace.isDefault) return null
          return (
            <WorkspaceTabMenu
              key={workspace.id}
              workspace={workspace}
              anchorRef={menuAnchorRef}
              onClose={closeMenu}
              onEdit={() => setDialog({ mode: 'edit', workspace })}
              onDelete={() => void requestDelete(workspace)}
            />
          )
        })()}

      {dialog && <WorkspaceDialog target={dialog} onClose={() => setDialog(null)} />}

      {pendingPomodoroAction &&
        pomodoroRunning &&
        (() => {
          const copy = pomodoroActionCopy(pendingPomodoroAction)
          return (
            <ConfirmationDialog
              title={copy.title}
              message={copy.message}
              confirmLabel={copy.confirmLabel}
              busy={pomodoroActionBusy}
              busyLabel="Resetando…"
              onCancel={() => {
                if (!pomodoroActionBusy) setPendingPomodoroAction(null)
              }}
              onConfirm={() => void confirmPomodoroAction()}
            />
          )
        })()}

      {deleteTarget && (
        <ConfirmationDialog
          title="Excluir workspace?"
          message={deleteMessage(deleteTarget)}
          confirmLabel="Excluir workspace"
          busy={deleteBusy}
          busyLabel="Excluindo…"
          onCancel={() => {
            if (!deleteBusy) setDeleteTarget(null)
          }}
          onConfirm={() => void confirmDelete()}
        />
      )}

      {notice?.kind === 'success' && (
        <AppToast key={notice.id} className="sync-copy-toast" onClose={() => setNotice(null)}>
          <Check size={17} aria-hidden="true" />
          <span>{notice.message}</span>
          <Button
            type="button"
            variant="ghost"
            iconOnly
            aria-label="Fechar aviso"
            onClick={() => setNotice(null)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
      {notice?.kind === 'error' && (
        <AppToast
          key={notice.id}
          className="pomodoro-toast workspace-error-toast"
          role="alert"
          autoCloseSeconds={8}
          onClose={() => setNotice(null)}
        >
          <span className="pomodoro-toast-icon" aria-hidden="true">
            <AlertTriangle size={17} />
          </span>
          <div className="pomodoro-toast-copy">
            <strong>Não foi possível concluir a ação</strong>
            <p>{notice.message}</p>
          </div>
          <Button
            data-sound="back"
            variant="ghost"
            className="pomodoro-toast-close"
            type="button"
            iconOnly
            aria-label="Fechar aviso"
            onClick={() => setNotice(null)}
          >
            <X size={15} />
          </Button>
        </AppToast>
      )}
    </>
  )
}
