import { useRef, useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { Button, ContentSection } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { data } from '../../api/data'
import type { ProfileImportResult } from '../../../../shared/profileSync'
import { notifyProfileDataChanged } from '../workspaces/profileDataEvent'

// Same ceiling as API_JSON_LIMIT in config/api.ts.
const MAX_BACKUP_FILE_BYTES = 4 * 1024 * 1024

type Feedback = { error: boolean; message: string } | null
type Operation = 'export' | 'import' | null

function backupFileName(profileName: string): string {
  const normalized = profileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^0-9a-z._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
  return `guil-perfil-${normalized || 'perfil'}-${new Date().toISOString().slice(0, 10)}.json`
}

function downloadJson(content: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  // Keep the URL alive until the asynchronous download has read it.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function importSummary(result: ProfileImportResult): string {
  const plural = (count: number, singular: string, pluralForm: string): string =>
    `${count} ${count === 1 ? singular : pluralForm}`
  return [
    plural(result.workspaces, 'workspace', 'workspaces'),
    plural(result.tasks, 'tarefa', 'tarefas'),
    plural(result.routines, 'rotina', 'rotinas'),
    plural(result.tags, 'tag', 'tags'),
    plural(result.taskTemplates, 'modelo', 'modelos'),
    plural(result.timeEntries, 'sessão de tempo', 'sessões de tempo'),
    plural(result.timeAdjustments, 'ajuste de tempo', 'ajustes de tempo')
  ].join(', ')
}

export function ProfileBackupSettings(): React.JSX.Element {
  const fileInput = useRef<HTMLInputElement>(null)
  const [operation, setOperation] = useState<Operation>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [confirmingImport, setConfirmingImport] = useState(false)
  const [imported, setImported] = useState<ProfileImportResult | null>(null)
  const busy = operation !== null

  async function exportBackup(): Promise<void> {
    setOperation('export')
    setFeedback(null)
    setImported(null)
    try {
      const json = await data.profile.exportJson()
      downloadJson(JSON.stringify(json, null, 2), backupFileName(json.profile.name))
      setFeedback({
        error: false,
        message:
          'Backup exportado. Se o sistema pedir um local, escolha onde salvar; o JSON também fica em api/profile-export.json na pasta de dados do GuiL.'
      })
    } catch (cause) {
      setFeedback({
        error: true,
        message: `Não foi possível exportar o backup: ${
          cause instanceof Error ? cause.message : 'erro desconhecido.'
        }`
      })
    } finally {
      setOperation(null)
    }
  }

  async function importFile(file: File): Promise<void> {
    setOperation('import')
    setFeedback(null)
    setImported(null)
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES)
        throw new Error('O arquivo tem mais de 4 MB, acima do limite da API local.')
      const content = (await file.text()).replace(/^\uFEFF/, '')
      if (!content.trim()) throw new Error('O arquivo selecionado está vazio.')
      const result = await data.profile.importJson(content)
      setImported(result)
      notifyProfileDataChanged()
      setFeedback({
        error: false,
        message: `Backup importado: ${importSummary(result)}. Os dados da interface foram atualizados.`
      })
    } catch (cause) {
      setFeedback({
        error: true,
        message: `Não foi possível importar o backup: ${
          cause instanceof Error ? cause.message : 'erro desconhecido.'
        } Nenhum dado foi alterado.`
      })
    } finally {
      setOperation(null)
    }
  }

  async function onFileSelected(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) await importFile(file)
  }

  return (
    <ContentSection title="Backup e recuperação" className="settings-content-section">
      <p className="setting-description">
        Exporta e importa os dados do perfil em JSON: tarefas, rotinas, status, tags, modelos, tempo
        e configurações. Músicas, imagens de fundo e avatar não entram no arquivo.
      </p>
      <div className="profile-actions">
        <Button type="button" variant="primary" disabled={busy} onClick={() => void exportBackup()}>
          <Download size={16} />
          Exportar backup
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setFeedback(null)
            setConfirmingImport(true)
          }}
        >
          <Upload size={16} />
          Importar backup
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => void onFileSelected(event)}
        />
      </div>
      {busy && (
        <p className="setting-feedback" role="status">
          {operation === 'export' ? 'Exportando backup…' : 'Importando backup…'}
        </p>
      )}
      {feedback && (
        <p
          className={`setting-feedback${feedback.error ? ' error' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
      {imported && (
        <div className="profile-actions">
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>
            Recarregar aplicativo
          </Button>
        </div>
      )}
      {confirmingImport && (
        <ConfirmationDialog
          title="Importar backup?"
          message="O arquivo JSON escolhido substituirá tarefas, status, tags, modelos, rotinas, histórico de tempo e configurações deste perfil. Músicas, imagens de fundo e avatar serão mantidos. Esta ação não pode ser desfeita."
          confirmLabel="Escolher arquivo"
          onCancel={() => setConfirmingImport(false)}
          onConfirm={() => {
            setConfirmingImport(false)
            fileInput.current?.click()
          }}
        />
      )}
    </ContentSection>
  )
}
