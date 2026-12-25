//import { LegacyFeatureSettings } from '../features/settings/LegacyFeatureSettings'
import { ProfileBackupSettings } from '../features/settings/ProfileBackupSettings'
import { SyncSettings } from '../features/settings/SyncSettings'
import { useEffect, useState } from 'react'
import { Check, Moon, Sun } from 'lucide-react'
import type { Theme } from '../types'
import { Button, ContentSection, SelectPicker, Switch } from '../components/ui'
import type { Preferences } from '../../../shared/preferences'
import { usePreferences } from '../features/settings/preferencesContext'
import { PrioritySettings } from '../features/settings/PrioritySettings'
import { StatusSettings } from '../features/settings/StatusSettings'
import { TagSettings } from '../features/settings/TagSettings'
import { TaskReminderSettings } from '../features/settings/TaskReminderSettings'
import { AudioSettings } from '../features/settings/AudioSettings'
import { WorkspaceBackgroundSettings } from '../features/settings/WorkspaceBackgroundSettings'
import { PrimaryColorSettings } from '../features/settings/PrimaryColorSettings'

export function SettingsPage(): React.JSX.Element {
  const { preferences, saving, error, save } = usePreferences()
  const theme = preferences.theme
  const [startWithSystem, setStartWithSystem] = useState<{
    enabled: boolean
    canChange: boolean
  } | null>(null)
  const [startupLoading, setStartupLoading] = useState(true)
  const [startupBusy, setStartupBusy] = useState(false)
  const [startupError, setStartupError] = useState('')
  const [startupReadAttempt, setStartupReadAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    void window.api.app
      .getStartOnLogin()
      .then((settings) => {
        if (!cancelled) {
          setStartWithSystem(settings)
          setStartupError('')
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setStartupError(
            cause instanceof Error ? cause.message : 'Não foi possível consultar a inicialização.'
          )
      })
      .finally(() => {
        if (!cancelled) setStartupLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [startupReadAttempt])

  function update(patch: Partial<Preferences>): void {
    void save({ ...preferences, ...patch })
  }

  async function updateStartOnLogin(enabled: boolean): Promise<void> {
    setStartupBusy(true)
    setStartupError('')
    try {
      const actualState = await window.api.app.setStartOnLogin(enabled)
      setStartWithSystem((current) => (current ? { ...current, enabled: actualState } : current))
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'Não foi possível alterar a inicialização.'
      try {
        setStartWithSystem(await window.api.app.getStartOnLogin())
        setStartupError(message)
      } catch (refreshCause) {
        setStartWithSystem(null)
        setStartupError(
          `${message} Não foi possível consultar novamente o estado do sistema: ${
            refreshCause instanceof Error ? refreshCause.message : String(refreshCause)
          }`
        )
      }
    } finally {
      setStartupBusy(false)
    }
  }

  return (
    <section className="page-section settings-page" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Configurações gerais</p>
          <h1 id="page-title">PREFERÊNCIAS</h1>
          <p className="page-description">
            Ajuste a interface para ficar confortável no seu dia a dia.
          </p>
        </div>
      </div>

      <fieldset className="preferences-form" disabled={saving} aria-busy={saving}>
        <legend className="sr-only">Preferências da interface</legend>
        <ContentSection title="Tema" className="settings-content-section">
          <p className="setting-description">Escolha como o GuiL aparece neste dispositivo.</p>
          <div className="theme-options" role="group" aria-label="Tema da interface">
            <ThemeOption
              theme="dark"
              selected={theme === 'dark'}
              onSelect={(theme) => update({ theme })}
            />
            <ThemeOption
              theme="light"
              selected={theme === 'light'}
              onSelect={(theme) => update({ theme })}
            />
          </div>
          <WorkspaceBackgroundSettings />
          <PrimaryColorSettings />
        </ContentSection>
        <ContentSection title="Exibição" className="settings-content-section">
          <div className="preference-row">
            <div>
              <span className="preference-label">Densidade visual</span>
              <p className="setting-description">
                Ajuste o espaço das linhas e dos cartões de tarefas.
              </p>
            </div>
            <SelectPicker
              label="Densidade visual"
              value={preferences.density}
              options={[
                { value: 'comfortable', label: 'Confortável' },
                { value: 'compact', label: 'Compacta' }
              ]}
              onChange={(density) => update({ density: density as Preferences['density'] })}
            />
          </div>
          <div className="preference-row">
            <div>
              <span className="preference-label">Visualização inicial</span>
              <p className="setting-description">Página exibida ao abrir o aplicativo.</p>
            </div>
            <SelectPicker
              label="Visualização inicial"
              value={preferences.initialView}
              options={[
                { value: 'list', label: 'Lista de tarefas' },
                { value: 'table', label: 'Tabela' },
                { value: 'kanban', label: 'Kanban' },
                { value: 'gantt', label: 'Gantt' }
              ]}
              onChange={(initialView) =>
                update({ initialView: initialView as Preferences['initialView'] })
              }
            />
          </div>
          <Switch
            checked={preferences.reduceMotion}
            onChange={(reduceMotion) => update({ reduceMotion })}
          >
            Reduzir animações
          </Switch>
          <p className="setting-description">
            A preferência de redução de movimento do sistema também é respeitada.
          </p>
          <Switch
            checked={preferences.customCursor}
            onChange={(customCursor) => update({ customCursor })}
          >
            Cursor do aplicativo
          </Switch>
          <p className="setting-description">
            Usa os cursores do GuiL, na cor primária. Desligado, valem os do Windows.
          </p>
          <Switch
            checked={preferences.humanDateLabels}
            onChange={(humanDateLabels) => update({ humanDateLabels })}
          >
            Datas em linguagem humana
          </Switch>
          <p className="setting-description">
            Exibe “Hoje”, “Ontem” e “Amanhã” dentro do intervalo configurado.
          </p>
          {preferences.humanDateLabels && (
            <div className="preference-row">
              <div>
                <span className="preference-label">Intervalo das datas humanas</span>
                <p className="setting-description">
                  Quantos dias antes e depois de hoje recebem linguagem relativa.
                </p>
              </div>
              <SelectPicker
                label="Intervalo das datas humanas"
                value={String(preferences.humanDateRange)}
                options={[
                  { value: '1', label: '−1 dia até +1 dia' },
                  { value: '2', label: '−2 dias até +2 dias' },
                  { value: '3', label: '−3 dias até +3 dias' },
                  { value: '5', label: '−5 dias até +5 dias' },
                  { value: '7', label: '−7 dias até +7 dias' },
                  { value: '14', label: '−14 dias até +14 dias' },
                  { value: '30', label: '−30 dias até +30 dias' }
                ]}
                onChange={(humanDateRange) => update({ humanDateRange: Number(humanDateRange) })}
              />
            </div>
          )}
        </ContentSection>
        <AudioSettings />
        <ContentSection title="Inicialização" className="settings-content-section">
          <Switch
            checked={startWithSystem?.enabled ?? false}
            disabled={
              startupLoading ||
              startupBusy ||
              startWithSystem === null ||
              !startWithSystem.canChange
            }
            onChange={(enabled) => void updateStartOnLogin(enabled)}
          >
            Iniciar com o sistema
          </Switch>
          <p className="setting-description">
            Quando ativado, o GuiL inicia com sua sessão e abre a janela visível.
          </p>
          {startWithSystem && !startWithSystem.canChange && (
            <p className="setting-description" role="note">
              A inicialização automática só pode ser alterada na versão instalada. No ambiente de
              desenvolvimento, a opção fica bloqueada para não registrar o executável de
              desenvolvimento no sistema.
            </p>
          )}
          {startupLoading && <p className="setting-description">Consultando o sistema…</p>}
          {startupError && (
            <p className="setting-feedback error" role="alert">
              Não foi possível consultar ou atualizar a inicialização: {startupError}
            </p>
          )}
          {startWithSystem === null && !startupLoading && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStartupLoading(true)
                setStartupError('')
                setStartupReadAttempt((attempt) => attempt + 1)
              }}
            >
              Tentar novamente
            </Button>
          )}
        </ContentSection>
        <TaskReminderSettings />
        <PrioritySettings />
      </fieldset>
      <p className={`setting-feedback${error ? ' error' : ''}`} role="status" aria-live="polite">
        {error
          ? `Não foi possível salvar: ${error} As preferências anteriores foram mantidas. Tente novamente.`
          : saving
            ? 'Salvando preferências…'
            : 'Preferências salvas neste dispositivo.'}
      </p>
      <StatusSettings />
      <TagSettings />
      <SyncSettings />
      <ProfileBackupSettings />
      {/* <LegacyFeatureSettings /> */}
    </section>
  )
}

export function ThemeOption({
  theme,
  selected,
  onSelect
}: {
  theme: Theme
  selected: boolean
  onSelect: (theme: Theme) => void
}): React.JSX.Element {
  const isDark = theme === 'dark'
  return (
    <button
      className={`theme-option${selected ? ' selected' : ''}`}
      type="button"
      aria-pressed={selected}
      disabled={selected}
      onClick={() => onSelect(theme)}
    >
      <span
        className={`theme-preview ${isDark ? 'preview-dark' : 'preview-light'}`}
        aria-hidden="true"
      >
        <span className="preview-sidebar" />
        <span className="preview-content">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="theme-option-label">
        {isDark ? <Moon size={15} /> : <Sun size={15} />}
        {isDark ? 'Escuro' : 'Claro'}
      </span>
      {selected && (
        <span className="selected-indicator">
          <Check size={12} />
        </span>
      )}
    </button>
  )
}
