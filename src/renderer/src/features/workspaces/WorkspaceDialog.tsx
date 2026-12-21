import { useEffect, useRef, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import {
  MAX_WORKSPACE_DESCRIPTION_LENGTH,
  MAX_WORKSPACE_NAME_LENGTH
} from '../../../../shared/config'
import type { WorkspaceIcon, WorkspaceSummary } from '../../../../shared/workspace'
import { Modal } from '../../components/Modal'
import { Button, IconPicker, Input, Textarea } from '../../components/ui'
import { useWorkspaces } from './workspaceContext'
import { workspaceIconOptions } from './workspaceIconMap'

export type WorkspaceDialogTarget =
  { mode: 'create' } | { mode: 'edit'; workspace: WorkspaceSummary }

function lockMessage(workspace: WorkspaceSummary): string {
  if (workspace.isDefault) return 'O workspace Geral é padrão do GuiL e não pode ser editado.'
  return `Este workspace está em uso por ${
    workspace.routineCount === 1 ? 'uma rotina' : `${workspace.routineCount} rotinas`
  }. Para editá-lo, troque o workspace ${
    workspace.routineCount === 1 ? 'da rotina' : 'das rotinas'
  } que o utiliza.`
}

export function WorkspaceDialog({
  target,
  onClose
}: {
  target: WorkspaceDialogTarget
  onClose: () => void
}): React.JSX.Element {
  const { createWorkspace, updateWorkspace } = useWorkspaces()
  const workspace = target.mode === 'edit' ? target.workspace : null
  const locked = Boolean(workspace && (workspace.isDefault || workspace.routineCount > 0))
  const [name, setName] = useState(workspace?.name ?? '')
  const [icon, setIcon] = useState<WorkspaceIcon>(workspace?.icon ?? 'LayoutGrid')
  const [description, setDescription] = useState(workspace?.description ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (locked) return
    const timer = window.setTimeout(() => {
      formRef.current?.querySelector<HTMLInputElement>('input')?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [locked])

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || locked) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Informe um título para o workspace.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const input = { name: trimmedName, icon, description: description.trim() }
      if (workspace) await updateWorkspace(workspace.id, input)
      else await createWorkspace(input)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o workspace.')
    } finally {
      setBusy(false)
    }
  }

  if (locked && workspace)
    return (
      <Modal title="Workspace bloqueado" onClose={onClose}>
        <div className="workspace-dialog-locked">
          <span className="workspace-dialog-lock-icon" aria-hidden="true">
            <LockKeyhole size={17} />
          </span>
          <div>
            <strong>{workspace.name}</strong>
            <p>{lockMessage(workspace)}</p>
          </div>
        </div>
        <div className="confirmation-dialog-actions">
          <Button type="button" variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </Modal>
    )

  return (
    <Modal
      title={workspace ? 'Editar workspace' : 'Novo workspace'}
      onClose={onClose}
      busy={busy}
      closable={!busy}
    >
      <form
        className="workspace-dialog-form"
        ref={formRef}
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <div className="workspace-dialog-fields">
          <IconPicker
            label="Ícone do workspace"
            value={icon}
            options={workspaceIconOptions}
            onChange={(value) => setIcon(value as WorkspaceIcon)}
          />
          <label className="form-field">
            <span>Título</span>
            <Input
              autoFocus
              required
              maxLength={MAX_WORKSPACE_NAME_LENGTH}
              value={name}
              placeholder="Ex.: Trabalho"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>
              Descrição <small>(opcional)</small>
            </span>
            <Textarea
              rows={3}
              maxLength={MAX_WORKSPACE_DESCRIPTION_LENGTH}
              value={description}
              placeholder="Explique o contexto deste workspace."
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>
        {error && (
          <p className="setting-feedback error" role="alert">
            {error}
          </p>
        )}
        <div className="confirmation-dialog-actions">
          <Button
            data-sound="back"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Salvando…' : workspace ? 'Salvar alterações' : 'Criar workspace'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
