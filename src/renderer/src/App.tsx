import type { Profile } from '../../shared/profile'
import { ProfileAvatar } from './features/profiles/ProfileAvatar'
import { useEffect, useState } from 'react'
import { Check, ListTodo, Moon, Settings2, Sun, Bot, Timer, X, CalendarClock } from 'lucide-react'
import { AIChatPage } from './pages/AIChatPage'
import { SettingsPage } from './pages/SettingsPage'
import { HomePage } from './pages/HomePage'
import { PomodoroPage } from './pages/PomodoroPage'
import { Button } from './components/ui'
import { usePreferences } from './features/settings/preferencesContext'
import { TaskReminderMonitor } from './features/tasks/TaskReminderMonitor'
import { RoutinesPage } from './pages/RoutinesPage'

type Section = 'home' | 'pomodoro' | 'routines' | 'appearance' | 'ai'

const sections = [
  { id: 'home' as const, label: 'Tarefas', icon: ListTodo },
  { id: 'routines' as const, label: 'Rotinas', icon: CalendarClock },
  { id: 'pomodoro' as const, label: 'Pomodoro', icon: Timer },
  { id: 'ai' as const, label: 'Assistente GuiL', icon: Bot },
  { id: 'appearance' as const, label: 'Configurações', icon: Settings2 }
]

function App({
  profile,
  onSwitchProfile
}: {
  profile: Profile
  onSwitchProfile: () => void
}): React.JSX.Element {
  const { loaded, error, reload } = usePreferences()
  if (!loaded)
    return (
      <div className="preferences-loading" role="status">
        <p>{error || 'Carregando preferências…'}</p>
        {error && (
          <Button type="button" onClick={reload}>
            Tentar novamente
          </Button>
        )}
      </div>
    )
  return <AppContent profile={profile} onSwitchProfile={onSwitchProfile} />
}

function AppContent({
  profile,
  onSwitchProfile
}: {
  profile: Profile
  onSwitchProfile: () => void
}): React.JSX.Element {
  const { preferences, saving, error, save } = usePreferences()
  const theme = preferences.theme
  const [section, setSection] = useState<Section>('home')
  const [focusAISettings, setFocusAISettings] = useState(false)
  const [version, setVersion] = useState('')
  const [assistantEnabled, setAssistantEnabled] = useState(false)
  const [pomodoroToast, setPomodoroToast] = useState('')

  useEffect(() => {
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => setVersion(''))
  }, [])
  useEffect(() => {
    let alive = true
    window.api.ai
      .settings()
      .then((value) => {
        if (alive) setAssistantEnabled(value.enabled)
      })
      .catch(() => {
        if (alive) setAssistantEnabled(false)
      })
    return () => {
      alive = false
    }
  }, [])

  function selectTheme(nextTheme: 'dark' | 'light'): void {
    void save({ ...preferences, theme: nextTheme })
  }

  const currentSection = sections.find((item) => item.id === section)!

  return (
    <div className="app-shell">
      <TaskReminderMonitor />
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="workspace-switcher">
          <span className="brand-mark" aria-hidden="true">
            <Check size={17} strokeWidth={2.8} />
          </span>
          <span className="workspace-copy">
            <span className="workspace-name">GuiL</span>
            <span className="workspace-caption">Pessoal</span>
          </span>
        </div>

        <div className="sidebar-section-label">ESPAÇO DE TRABALHO</div>
        <nav className="primary-nav">
          {sections
            .filter(({ id }) => id !== 'ai' || assistantEnabled)
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`nav-item${section === id ? ' active' : ''}`}
                type="button"
                aria-label={label}
                title={label}
                aria-current={section === id ? 'page' : undefined}
                onClick={() => {
                  setFocusAISettings(false)
                  setSection(id)
                }}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{label}</span>
              </button>
            ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="profile-card profile-switch"
            aria-label="Trocar perfil"
            title="Trocar perfil"
            onClick={onSwitchProfile}
            disabled={saving}
          >
            <span className="profile-avatar">
              <ProfileAvatar profile={profile} />
            </span>
            <span className="profile-copy">
              <span className="profile-name">{profile.name}</span>
              <span className="profile-caption">Trocar perfil</span>
            </span>
            <span className="online-indicator" aria-label="Disponível" />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs" aria-label="Localização atual">
            <span>GuiL</span>
            <span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-current">{currentSection.label}</span>
          </div>
          <div className="topbar-actions">
            <span className="offline-indicator">
              <span /> Armazenamento local
            </span>
            <button
              disabled={saving}
              className="icon-button theme-quick-toggle"
              type="button"
              aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              onClick={() => selectTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <span className="topbar-avatar" aria-hidden="true">
              <ProfileAvatar profile={profile} />
            </span>
          </div>
        </header>

        <div className="page-content">
          {pomodoroToast && (
            <aside className="pomodoro-toast" role="alert">
              <span className="pomodoro-toast-icon" aria-hidden="true">
                <Timer size={17} />
              </span>
              <div className="pomodoro-toast-copy">
                <strong>Etapa do Pomodoro concluída</strong>
                <p>{pomodoroToast}</p>
                <Button variant="ghost" type="button" onClick={() => setSection('pomodoro')}>
                  Abrir Pomodoro
                </Button>
              </div>
              <Button
                variant="ghost"
                className="pomodoro-toast-close"
                type="button"
                iconOnly
                aria-label="Fechar notificação do Pomodoro"
                onClick={() => setPomodoroToast('')}
              >
                <X size={15} />
              </Button>
            </aside>
          )}
          {error && section !== 'appearance' && (
            <p className="setting-feedback error" role="alert">
              {error}
            </p>
          )}
          {section === 'home' ? (
            <HomePage
              onOpenAppearance={() => setSection('appearance')}
              version={version}
              taskView={preferences.initialView}
              onTaskViewChange={(taskView) => {
                void save({ ...preferences, initialView: taskView })
              }}
            />
          ) : section === 'ai' && assistantEnabled ? (
            <AIChatPage
              onOpenSettings={() => {
                setFocusAISettings(true)
                setSection('appearance')
              }}
            />
          ) : section === 'routines' ? (
            <RoutinesPage />
          ) : section === 'appearance' || (section === 'ai' && !assistantEnabled) ? (
            <SettingsPage focusAI={focusAISettings} onAIEnabledChange={setAssistantEnabled} />
          ) : null}
          <PomodoroPage active={section === 'pomodoro'} onNotify={setPomodoroToast} />
        </div>
      </main>
    </div>
  )
}

export default App
