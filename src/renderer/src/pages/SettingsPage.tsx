//import { LegacyFeatureSettings } from '../features/settings/LegacyFeatureSettings'
import { ProfileBackupSettings } from '../features/settings/ProfileBackupSettings'
import { SyncSettings } from '../features/settings/SyncSettings'
import { useEffect, useState } from 'react'
import { LANGUAGES, language, tr, type Language } from '../../../shared/i18n'
import { changeLanguage } from '../services/language'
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
          setStartupError(cause instanceof Error ? cause.message : tr('settings.startup.readError'))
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
      const message = cause instanceof Error ? cause.message : tr('settings.startup.changeError')
      try {
        setStartWithSystem(await window.api.app.getStartOnLogin())
        setStartupError(message)
      } catch (refreshCause) {
        setStartWithSystem(null)
        setStartupError(
          tr('settings.startup.rereadError', {
            message,
            error: refreshCause instanceof Error ? refreshCause.message : String(refreshCause)
          })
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
          <p className="eyebrow">{tr('settings.eyebrow')}</p>
          <h1 id="page-title">{tr('settings.title')}</h1>
          <p className="page-description">{tr('settings.description')}</p>
        </div>
      </div>

      <fieldset className="preferences-form" disabled={saving} aria-busy={saving}>
        <legend className="sr-only">{tr('settings.legend')}</legend>
        <ContentSection title={tr('settings.language.title')} className="settings-content-section">
          <div className="preference-row">
            <p className="setting-description">{tr('settings.language.description')}</p>
            <SelectPicker
              label={tr('settings.language.title')}
              value={language()}
              options={[...LANGUAGES]}
              onChange={(next) => changeLanguage(next as Language)}
            />
          </div>
        </ContentSection>
        <ContentSection title={tr('settings.theme.title')} className="settings-content-section">
          <p className="setting-description">{tr('settings.theme.description')}</p>
          <div className="theme-options" role="group" aria-label={tr('settings.theme.group')}>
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
        <ContentSection title={tr('settings.display.title')} className="settings-content-section">
          <div className="preference-row">
            <div>
              <span className="preference-label">{tr('settings.display.density')}</span>
              <p className="setting-description">{tr('settings.display.densityDescription')}</p>
            </div>
            <SelectPicker
              label={tr('settings.display.density')}
              value={preferences.density}
              options={[
                { value: 'comfortable', label: tr('settings.display.comfortable') },
                { value: 'compact', label: tr('settings.display.compact') }
              ]}
              onChange={(density) => update({ density: density as Preferences['density'] })}
            />
          </div>
          <div className="preference-row">
            <div>
              <span className="preference-label">{tr('settings.display.initialView')}</span>
              <p className="setting-description">{tr('settings.display.initialViewDescription')}</p>
            </div>
            <SelectPicker
              label={tr('settings.display.initialView')}
              value={preferences.initialView}
              options={[
                { value: 'list', label: tr('settings.display.list') },
                { value: 'table', label: tr('settings.display.table') },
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
            {tr('settings.display.reduceMotion')}
          </Switch>
          <p className="setting-description">{tr('settings.display.reduceMotionDescription')}</p>
          <Switch
            checked={preferences.customCursor}
            onChange={(customCursor) => update({ customCursor })}
          >
            {tr('settings.display.cursor')}
          </Switch>
          <p className="setting-description">{tr('settings.display.cursorDescription')}</p>
          <Switch
            checked={preferences.humanDateLabels}
            onChange={(humanDateLabels) => update({ humanDateLabels })}
          >
            {tr('settings.display.humanDates')}
          </Switch>
          <p className="setting-description">{tr('settings.display.humanDatesDescription')}</p>
          {preferences.humanDateLabels && (
            <div className="preference-row">
              <div>
                <span className="preference-label">{tr('settings.display.humanRange')}</span>
                <p className="setting-description">
                  {tr('settings.display.humanRangeDescription')}
                </p>
              </div>
              <SelectPicker
                label={tr('settings.display.humanRange')}
                value={String(preferences.humanDateRange)}
                options={[1, 2, 3, 5, 7, 14, 30].map((count) => ({
                  value: String(count),
                  label: tr('settings.display.rangeOption', { count })
                }))}
                onChange={(humanDateRange) => update({ humanDateRange: Number(humanDateRange) })}
              />
            </div>
          )}
        </ContentSection>
        <AudioSettings />
        <ContentSection title={tr('settings.startup.title')} className="settings-content-section">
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
            {tr('settings.startup.toggle')}
          </Switch>
          <p className="setting-description">{tr('settings.startup.description')}</p>
          {startWithSystem && !startWithSystem.canChange && (
            <p className="setting-description" role="note">
              {tr('settings.startup.devLocked')}
            </p>
          )}
          {startupLoading && (
            <p className="setting-description">{tr('settings.startup.loading')}</p>
          )}
          {startupError && (
            <p className="setting-feedback error" role="alert">
              {tr('settings.startup.error', { error: startupError })}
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
              {tr('common.retry')}
            </Button>
          )}
        </ContentSection>
        <TaskReminderSettings />
        <PrioritySettings />
      </fieldset>
      <p className={`setting-feedback${error ? ' error' : ''}`} role="status" aria-live="polite">
        {error
          ? tr('settings.saveStatus.error', { error })
          : saving
            ? tr('settings.saveStatus.saving')
            : tr('settings.saveStatus.saved')}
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
        {isDark ? tr('settings.theme.dark') : tr('settings.theme.light')}
      </span>
      {selected && (
        <span className="selected-indicator">
          <Check size={12} />
        </span>
      )}
    </button>
  )
}
