import { useEffect, useState } from 'react'
import { Check, ChartGantt, Columns3, ListTodo, Moon, Settings2, Sun, Table2 } from 'lucide-react'
import { SettingsPage } from './pages/SettingsPage'
import { HomePage } from './pages/HomePage'
import { TaskTablePage } from './pages/TaskTablePage'
import { TaskKanbanPage } from './pages/TaskKanbanPage'
import { TaskGanttPage } from './pages/TaskGanttPage'
import type { Theme } from './types'

type Section = 'home' | 'table' | 'kanban' | 'gantt' | 'appearance'

const sections = [
  { id: 'home' as const, label: 'Tarefas', icon: ListTodo },
  { id: 'table' as const, label: 'Tabela', icon: Table2 },
  { id: 'kanban' as const, label: 'Kanban', icon: Columns3 },
  { id: 'gantt' as const, label: 'Gantt', icon: ChartGantt },
  { id: 'appearance' as const, label: 'Configurações', icon: Settings2 }
]

function App(): React.JSX.Element {
  const [section, setSection] = useState<Section>('home')
  const [theme, setTheme] = useState<Theme>('dark')
  const [version, setVersion] = useState('')
  const [storageError, setStorageError] = useState(false)

  useEffect(() => {
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => setVersion(''))
    window.api.storage
      .get('appearance.theme')
      .then((savedTheme) => {
        if (savedTheme === 'dark' || savedTheme === 'light') setTheme(savedTheme)
      })
      .catch(() => setStorageError(true))
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function selectTheme(nextTheme: Theme): void {
    setTheme(nextTheme)
    window.api.storage.set('appearance.theme', nextTheme).then(
      () => setStorageError(false),
      () => setStorageError(true)
    )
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
          {section === 'home' ? (
            <HomePage onOpenAppearance={() => setSection('appearance')} version={version} />
          ) : section === 'table' ? (
            <TaskTablePage onOpenAppearance={() => setSection('appearance')} />
          ) : section === 'kanban' ? (
            <TaskKanbanPage onOpenAppearance={() => setSection('appearance')} />
          ) : section === 'gantt' ? (
            <TaskGanttPage onOpenAppearance={() => setSection('appearance')} />
          ) : (
            <SettingsPage theme={theme} onSelectTheme={selectTheme} storageError={storageError} />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
