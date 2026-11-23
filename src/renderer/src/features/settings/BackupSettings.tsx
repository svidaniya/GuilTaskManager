import { useState } from 'react'
import { Download, Upload, LoaderCircle } from 'lucide-react'
import { Button, ContentSection } from '../../components/ui'
import { Modal } from '../../components/Modal'
import type { BackupPreview } from '../../../../shared/profile'

export function BackupSettings(): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [restored, setRestored] = useState(false)
  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError(false)
    setMessage('Processando backup…')
    try {
      await action()
    } catch (cause) {
      setError(true)
      setMessage(cause instanceof Error ? cause.message : 'Não foi possível processar o backup.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentSection title="Backup e recuperação" className="settings-content-section">
      <p className="setting-description">
        Exporte as tarefas, subtarefas, tags, status, histórico de tempo e preferências deste perfil
        em JSON. Guarde o arquivo em um local seguro.
      </p>
      <div className="profile-actions">
        <Button
          disabled={busy}
          variant="primary"
          onClick={() =>
            void run(async () =>
              setMessage(
                (await window.api.backup.export())
                  ? 'Backup exportado com sucesso.'
                  : 'Exportação cancelada.'
              )
            )
          }
        >
          <Download size={16} />
          Exportar backup
        </Button>
        <Button
          disabled={busy}
          variant="outline"
          onClick={() =>
            void run(async () => {
              const result = await window.api.backup.inspect()
              setPreview(result)
              setMessage(
                result
                  ? 'Backup validado. Confira os dados antes de restaurar.'
                  : 'Importação cancelada.'
              )
            })
          }
        >
          <Upload size={16} />
          Importar backup
        </Button>
      </div>
      <p
        className={`setting-feedback${error ? ' error' : ''}`}
        role={error ? 'alert' : 'status'}
        aria-live="polite"
      >
        {busy && <LoaderCircle size={15} className="backup-spinner" />}
        {message}
      </p>
      {preview && (
        <Modal
          title="Restaurar backup neste perfil?"
          busy={busy}
          attention
          onClose={() => setPreview(null)}
        >
          {preview.versionMismatch && (
            <p className="backup-version-warning" role="alert">
              {preview.appVersion
                ? `Este backup foi exportado pelo GuiL ${preview.appVersion}, diferente da versão atual. Isso pode causar erros. O app vai tentar importar os dados compatíveis e continuar mesmo se alguns registros não puderem ser recuperados.`
                : 'Este backup não informa a versão do app em que foi exportado. Isso pode causar erros. O app vai tentar importar os dados compatíveis e continuar mesmo se alguns registros não puderem ser recuperados.'}
            </p>
          )}
          <p className="setting-description">
            Backup de {new Date(preview.exportedAt).toLocaleString('pt-BR')}: {preview.tasks}{' '}
            tarefas, {preview.tags} tags, {preview.statuses} status e {preview.sessions} sessões de
            tempo e {preview.templates} modelos.
          </p>
          <p>
            Todos os dados e preferências deste perfil serão substituídos pelos do arquivo.
            Registros com o mesmo identificador serão substituídos, sem criar duplicatas. Outros
            perfis serão preservados.
          </p>
          <p className="setting-description">
            Uma cópia dos dados atuais será salva automaticamente antes da recuperação. Os
            cronômetros serão restaurados pausados.
          </p>
          {preview.skippedRecords > 0 && (
            <p className="backup-version-warning" role="status">
              {preview.skippedRecords} registro(s) não puderam ser preparados e serão ignorados na
              importação.
            </p>
          )}
          {error && (
            <p className="setting-feedback error" role="alert">
              {message}
            </p>
          )}
          <div className="profile-actions">
            <Button disabled={busy} onClick={() => setPreview(null)}>
              Cancelar
            </Button>
            <Button
              disabled={busy}
              variant="destructive"
              data-sound="confirm"
              onClick={() =>
                void run(async () => {
                  const path = await window.api.backup.restore(preview.token)
                  setPreview(null)
                  setRestored(true)
                  setMessage(`Dados restaurados. Cópia anterior salva em: ${path}`)
                })
              }
            >
              {busy ? 'Restaurando…' : 'Substituir e restaurar'}
            </Button>
          </div>
        </Modal>
      )}
      {restored && (
        <Modal title="Backup restaurado" onClose={() => window.location.reload()}>
          <p className="setting-description">{message}</p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Voltar à seleção de perfis
          </Button>
        </Modal>
      )}
    </ContentSection>
  )
}
