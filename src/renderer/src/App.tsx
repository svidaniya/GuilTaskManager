import { useEffect, useState } from 'react'
import { Check, ChartGantt, Columns3, ListTodo, Moon, Settings2, Sun, Table2 } from 'lucide-react'
import { SettingsPage } from './pages/SettingsPage'
import { HomePage } from './pages/HomePage'
import { TaskTablePage } from './pages/TaskTablePage'
import { TaskKanbanPage } from './pages/TaskKanbanPage'
import { TaskGanttPage } from './pages/TaskGanttPage'
import { Button } from './components/ui'
import { usePreferences } from './features/settings/preferencesContext'

type Section = 'home' | 'table' | 'kanban' | 'gantt' | 'appearance'

const sections = [
  { id: 'home' as const, label: 'Tarefas', icon: ListTodo },
  { id: 'table' as const, label: 'Tabela', icon: Table2 },
  { id: 'kanban' as const, label: 'Kanban', icon: Columns3 },
  { id: 'gantt' as const, label: 'Gantt', icon: ChartGantt },
  { id: 'appearance' as const, label: 'Configurações', icon: Settings2 }
]

function App(): React.JSX.Element {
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
  return <AppContent />
}

function AppContent(): React.JSX.Element {
  const { preferences, saving, error, save } = usePreferences()
  const theme = preferences.theme
  const [section, setSection] = useState<Section>(preferences.initialView)
  const [version, setVersion] = useState('')

  useEffect(() => {
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => setVersion(''))
  }, [])

  function selectTheme(nextTheme: 'dark' | 'light'): void {
    void save({ ...preferences, theme: nextTheme })
  }

  const currentSection = sections.find((item) => item.id === section)!

  return (
    <div className="app-shell">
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
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item${section === id ? ' active' : ''}`}
              type="button"
              aria-label={label}
              title={label}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => setSection(id)}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-card" aria-label="Espaço pessoal">
            <span className="profile-avatar">G</span>
            <span className="profile-copy">
              <span className="profile-name">Meu espaço</span>
              <span className="profile-caption">Uso pessoal</span>
            </span>
            <span className="online-indicator" aria-label="Disponível" />
          </div>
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
              G
            </span>
          </div>
        </header>

        <div className="page-content">
          {error && section !== 'appearance' && (
            <p className="setting-feedback error" role="alert">
              {error}
            </p>
          )}
          {section === 'home' ? (
            <HomePage onOpenAppearance={() => setSection('appearance')} version={version} />
          ) : section === 'table' ? (
            <TaskTablePage onOpenAppearance={() => setSection('appearance')} />
          ) : section === 'kanban' ? (
            <TaskKanbanPage onOpenAppearance={() => setSection('appearance')} />
          ) : section === 'gantt' ? (
            <TaskGanttPage onOpenAppearance={() => setSection('appearance')} />
          ) : (
            <SettingsPage />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
