import { useEffect, useId, useState } from 'react'
import { ChevronDown, FolderOpen, RotateCcw } from 'lucide-react'
import { Button, NumberInput, SelectPicker, Switch } from '../../components/ui'
import { data } from '../../api/data'
import type { BackupStatus } from '../../../../shared/backup'
import {
  MAX_AUTO_BACKUP_VALUE,
  type AutoBackupPreferences,
  type AutoBackupUnit
} from '../../../../shared/preferences'
import { usePreferences } from './preferencesContext'
import { BackupHistory } from './BackupHistory'
import { tr } from '../../../../shared/i18n'

const STATUS_REFRESH_MS = 5000

const UNIT_LABELS: Record<AutoBackupUnit, string> = {
  seconds: tr('autoBackupSettings.segundos'),
  minutes: tr('autoBackupSettings.minutos'),
  hours: tr('autoBackupSettings.horas'),
  days: tr('autoBackupSettings.dias')
}

function DurationField({
  title,
  description,
  value,
  unit,
  units,
  disabled,
  onChange
}: {
  title: string
  description: string
  value: number
  unit: AutoBackupUnit
  units: AutoBackupUnit[]
  disabled: boolean
  onChange: (value: number, unit: AutoBackupUnit) => void
}): React.JSX.Element {
  return (
    <div className="preference-row">
      <div>
        <span className="preference-label">{title}</span>
        <p className="setting-description">{description}</p>
      </div>
      <div className="backup-duration">
        <NumberInput
          label={title}
          value={value}
          min={1}
          max={MAX_AUTO_BACKUP_VALUE}
          disabled={disabled}
          onChange={(next) => onChange(next, unit)}
        />
        <SelectPicker
          label={tr('autoBackupSettings.unidadeDe', { v: title.toLocaleLowerCase('pt-BR') })}
          value={unit}
          disabled={disabled}
          options={units.map((option) => ({ value: option, label: UNIT_LABELS[option] }))}
          onChange={(next) => onChange(value, next as AutoBackupUnit)}
        />
      </div>
    </div>
  )
}

export function AutoBackupSettings(): React.JSX.Element {
  const { preferences, loaded, saving, save } = usePreferences()
  const settings = preferences.autoBackup
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [pickError, setPickError] = useState('')
  const [expanded, setExpanded] = useState(false)
  const titleId = useId()
  const contentId = useId()
  const disabled = !loaded || saving

  useEffect(() => {
    let cancelled = false
    const refresh = (): void => {
      void data.backup
        .status()
        .then((next) => {
          if (!cancelled) setStatus(next)
        })
        .catch(() => {
          if (!cancelled) setStatus(null)
        })
    }
    refresh()
    const timer = window.setInterval(refresh, STATUS_REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [settings])

  function update(patch: Partial<AutoBackupPreferences>): void {
    void save({ ...preferences, autoBackup: { ...settings, ...patch } })
  }

  async function pickDirectory(): Promise<void> {
    setPickError('')
    try {
      const directory = await window.api.app.pickBackupDirectory()
      if (directory) update({ directory })
    } catch (cause) {
      setPickError(
        cause instanceof Error ? cause.message : tr('autoBackupSettings.naoFoiPossivelEscolherA')
      )
    }
  }

  return (
    <section className="settings-subsection" aria-labelledby={titleId}>
      <button
        type="button"
        className="settings-subsection-toggle"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded(!expanded)}
      >
        <span className="preference-label" id={titleId}>
          {tr('autoBackupSettings.backupsAutomaticos')}
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div className="backup-auto-content" id={contentId} hidden={!expanded}>
        <Switch
          checked={settings.enabled}
          disabled={disabled}
          onChange={(enabled) => update({ enabled })}
        >
          {tr('autoBackupSettings.ativarBackupsAutomaticos')}
        </Switch>
        {settings.enabled && (
          <>
            <p className="setting-description">{tr('autoBackupSettings.salvaOMesmoArquivoJson')}</p>
            <div className="preference-row">
              <div>
                <span className="preference-label">
                  {tr('autoBackupSettings.quandoFazerOBackup')}
                </span>
                <p className="setting-description">
                  {tr('autoBackupSettings.porTempoOuConformeVoce')}
                </p>
              </div>
              <SelectPicker
                label={tr('autoBackupSettings.quandoFazerOBackup')}
                value={settings.mode}
                disabled={disabled}
                options={[
                  { value: 'interval', label: tr('autoBackupSettings.aCadaIntervalo') },
                  { value: 'change', label: tr('autoBackupSettings.aCadaAlteracao') }
                ]}
                onChange={(mode) => update({ mode: mode as AutoBackupPreferences['mode'] })}
              />
            </div>
            {settings.mode === 'interval' ? (
              <DurationField
                title={tr('autoBackupSettings.intervalo')}
                description={tr('autoBackupSettings.tempoEntreUmBackupE')}
                value={settings.intervalValue}
                unit={settings.intervalUnit}
                units={['seconds', 'minutes', 'hours', 'days']}
                disabled={disabled}
                onChange={(intervalValue, intervalUnit) => update({ intervalValue, intervalUnit })}
              />
            ) : (
              <DurationField
                title={tr('autoBackupSettings.tempoDeEspera')}
                description={tr('autoBackupSettings.contadoAPartirDaUltima')}
                value={settings.delayValue}
                unit={settings.delayUnit}
                units={['seconds', 'minutes', 'hours']}
                disabled={disabled}
                onChange={(delayValue, delayUnit) => update({ delayValue, delayUnit })}
              />
            )}
            <div className="preference-row">
              <div>
                <span className="preference-label">{tr('autoBackupSettings.maximoDeBackups')}</span>
                <p className="setting-description">
                  {tr('autoBackupSettings.contaOsAutomaticosEOs')}
                </p>
              </div>
              <NumberInput
                label={tr('autoBackupSettings.maximoDeBackups')}
                value={settings.maxBackups}
                min={1}
                max={MAX_AUTO_BACKUP_VALUE}
                disabled={disabled}
                onChange={(maxBackups) => update({ maxBackups })}
              />
            </div>
          </>
        )}
        <div className="backup-folder">
          <span className="preference-label">{tr('autoBackupSettings.pastaDosBackups')}</span>
          <p className="setting-description">
            {tr('autoBackupSettings.usadaPelosBackupsAutomaticosE')}
          </p>
          {status && <code className="sync-server-url">{status.directory}</code>}
          <div className="preference-actions">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => void pickDirectory()}
            >
              <FolderOpen size={14} />
              {tr('autoBackupSettings.escolherPasta')}
            </Button>
            {settings.directory !== null && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => update({ directory: null })}
              >
                <RotateCcw size={14} />
                {tr('autoBackupSettings.usarPastaPadrao')}
              </Button>
            )}
          </div>
        </div>
        <BackupHistory />
        {(pickError || status?.lastError) && (
          <p className="setting-feedback error" role="alert">
            {pickError ||
              tr('autoBackupSettings.naoFoiPossivelGravarO', { lastError: status?.lastError })}
          </p>
        )}
      </div>
    </section>
  )
}
