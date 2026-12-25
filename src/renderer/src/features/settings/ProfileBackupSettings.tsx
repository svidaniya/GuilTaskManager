import { useRef, useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { Button, ContentSection } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { data } from '../../api/data'
import { notifyBackupActivity } from '../../components/backupActivity'
import { AutoBackupSettings } from './AutoBackupSettings'
import type { ProfileImportResult } from '../../../../shared/profileSync'
import { PROFILE_ENTITIES } from '../../../../shared/profileEntities'
import { reloadWithNotice } from '../../components/pendingNotice'
import { tr } from '../../../../shared/i18n'

// Same ceiling as API_JSON_LIMIT in config/api.ts.
const MAX_BACKUP_FILE_BYTES = 8 * 1024 * 1024

type Feedback = { error: boolean; message: string } | null
type Operation = 'export' | 'import' | null

function backupFileName(profileName: string): string {
  const normalized = profileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^0-9a-z._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
  return `guil-perfil-${normalized || tr('profileBackupSettings.perfil')}-${new Date().toISOString().slice(0, 10)}.json`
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
  return PROFILE_ENTITIES.map((entity) =>
    plural(result[entity.key], entity.singular, entity.plural)
  ).join(', ')
}

export function ProfileBackupSettings(): React.JSX.Element {
  const fileInput = useRef<HTMLInputElement>(null)
  const [operation, setOperation] = useState<Operation>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [confirmingImport, setConfirmingImport] = useState(false)
  const busy = operation !== null

  async function exportBackup(): Promise<void> {
    setOperation('export')
    setFeedback(null)
    notifyBackupActivity()
    try {
      const json = await data.profile.exportJson()
      downloadJson(JSON.stringify(json, null, 2), backupFileName(json.profile.name))
      setFeedback({
        error: false,
        message: tr('profileBackupSettings.backupExportadoSeOSistema')
      })
    } catch (cause) {
      setFeedback({
        error: true,
        message: tr('profileBackupSettings.naoFoiPossivelExportarO', {
          v: cause instanceof Error ? cause.message : tr('backupController.erroDesconhecido')
        })
      })
    } finally {
      setOperation(null)
    }
  }

  async function importFile(file: File): Promise<void> {
    setOperation('import')
    setFeedback(null)
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES)
        throw new Error(tr('profileBackupSettings.oArquivoTemMaisDe'))
      const content = (await file.text()).replace(/^\uFEFF/, '')
      if (!content.trim()) throw new Error(tr('profileBackupSettings.oArquivoSelecionadoEstaVazio'))
      const result = await data.profile.importJson(content)
      reloadWithNotice(tr('profileBackupSettings.backupImportado', { v: importSummary(result) }))
    } catch (cause) {
      const detail =
        cause instanceof Error ? cause.message : tr('backupController.erroDesconhecido')
      const unchanged = /Nenhum dado foi alterado\.?$/.test(detail.trim())
        ? ''
        : tr('profileBackupSettings.nenhumDadoFoiAlterado')
      setFeedback({
        error: true,
        message: tr('profileBackupSettings.naoFoiPossivelImportarO', { detail, unchanged })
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
    <ContentSection
      title={tr('profileBackupSettings.backupERecuperacao')}
      className="settings-content-section backup-section"
    >
      <p className="setting-description">{tr('profileBackupSettings.exportaEImportaOsDados')}</p>
      <div className="profile-actions">
        <Button type="button" variant="primary" disabled={busy} onClick={() => void exportBackup()}>
          <Download size={16} />
          {tr('profileBackupSettings.exportarBackup')}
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
          {tr('profileBackupSettings.importarBackup')}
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
          {operation === 'export'
            ? tr('profileBackupSettings.exportandoBackup')
            : tr('profileBackupSettings.importandoBackup')}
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
      <AutoBackupSettings />
      {confirmingImport && (
        <ConfirmationDialog
          title={tr('profileBackupSettings.importarBackup2')}
          message={tr('profileBackupSettings.oArquivoJsonEscolhidoSubstituira')}
          confirmLabel={tr('profileBackupSettings.escolherArquivo')}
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
