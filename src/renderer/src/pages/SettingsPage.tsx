import { BackupSettings } from '../features/settings/BackupSettings'
import { AISettings } from '../features/settings/AISettings'
import { useEffect } from 'react'
import { Check, Moon, Sun } from 'lucide-react'
import type { Theme } from '../types'
import { ContentSection, SelectPicker, Switch } from '../components/ui'
import type { Preferences } from '../../../shared/preferences'
import { usePreferences } from '../features/settings/preferencesContext'
import { PrioritySettings } from '../features/settings/PrioritySettings'
import { StatusSettings } from '../features/settings/StatusSettings'
import { TagSettings } from '../features/settings/TagSettings'
import { TaskReminderSettings } from '../features/settings/TaskReminderSettings'

export function SettingsPage({
  focusAI = false,
  onAIEnabledChange
}: {
  focusAI?: boolean
  onAIEnabledChange?: (enabled: boolean) => void
}): React.JSX.Element {
  useEffect(() => {
    if (focusAI) document.getElementById('ai-settings')?.scrollIntoView({ block: 'start' })
  }, [focusAI])
  const { preferences, saving, error, save } = usePreferences()
  const theme = preferences.theme
  function update(patch: Partial<Preferences>): void {
    void save({ ...preferences, ...patch })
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
        <ContentSection title="Áudio" className="settings-content-section">
          <Switch
            checked={preferences.uiSoundsEnabled}
            onChange={(uiSoundsEnabled) => update({ uiSoundsEnabled })}
          >
            Sons da interface
          </Switch>
          <p className="setting-description">
            Ative ou desative os sons de cliques, rolagem, boas-vindas e criação de tarefas. O som
            de conclusão do Pomodoro não é afetado.
          </p>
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
      <BackupSettings />
      <div id="ai-settings">
        <AISettings onEnabledChange={onAIEnabledChange} />
      </div>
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
