import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, House, Layers3, Moon, Settings2, Sun } from 'lucide-react'

type Section = 'home' | 'appearance'
type Theme = 'dark' | 'light'

const sections = [
  { id: 'home' as const, label: 'Início', icon: House },
  { id: 'appearance' as const, label: 'Aparência', icon: Settings2 }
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
          ) : (
            <AppearancePage theme={theme} onSelectTheme={selectTheme} storageError={storageError} />
          )}
        </div>
      </main>
    </div>
  )
}

function HomePage({
  onOpenAppearance,
  version
}: {
  onOpenAppearance: () => void
  version: string
}): React.JSX.Element {
  return (
    <section className="page-section" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">SEU ESPAÇO PESSOAL</p>
          <h1 id="page-title">Início</h1>
          <p className="page-description">Um lugar simples para organizar o que importa.</p>
        </div>
        {version && <span className="version-badge">v{version}</span>}
      </div>

      <div className="welcome-panel">
        <div className="welcome-illustration" aria-hidden="true">
          <div className="illustration-orbit orbit-one" />
          <div className="illustration-orbit orbit-two" />
          <div className="illustration-core">
            <Layers3 size={25} strokeWidth={1.6} />
          </div>
          <span className="illustration-dot dot-one" />
          <span className="illustration-dot dot-two" />
          <span className="illustration-dot dot-three" />
        </div>
        <div className="welcome-copy">
          <span className="welcome-kicker">BEM-VINDO AO GUIL</span>
          <h2>Seu espaço, no seu ritmo.</h2>
          <p>
            A estrutura do aplicativo está pronta. As próximas etapas vão trazer suas tarefas e
            ferramentas de planejamento para cá.
          </p>
          <button className="text-action" type="button" onClick={onOpenAppearance}>
            Personalizar aparência <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="welcome-decoration" aria-hidden="true" />
      </div>

      <div className="section-caption-row">
        <div>
          <h2 className="subheading">Seu espaço de trabalho</h2>
          <p className="subheading-description">
            A base para planejar e acompanhar suas atividades.
          </p>
        </div>
      </div>
      <div className="empty-workspace">
        <div className="empty-icon">
          <Check size={19} />
        </div>
        <div>
          <h3>Tudo pronto para começar</h3>
          <p>As tarefas serão exibidas aqui quando o gerenciamento estiver disponível.</p>
        </div>
      </div>
    </section>
  )
}

function AppearancePage({
  theme,
  onSelectTheme,
  storageError
}: {
  theme: Theme
  onSelectTheme: (theme: Theme) => void
  storageError: boolean
}): React.JSX.Element {
  return (
    <section className="page-section settings-page" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PREFERÊNCIAS</p>
          <h1 id="page-title">Aparência</h1>
          <p className="page-description">
            Ajuste a interface para ficar confortável no seu dia a dia.
          </p>
        </div>
      </div>

      <div className="settings-card">
        <div className="setting-heading">
          <div className="setting-icon">
            <Sun size={17} />
          </div>
          <div>
            <h2>Tema</h2>
            <p>Escolha como o GuiL aparece neste dispositivo.</p>
          </div>
        </div>
        <div className="theme-options" role="group" aria-label="Tema da interface">
          <ThemeOption theme="dark" selected={theme === 'dark'} onSelect={onSelectTheme} />
          <ThemeOption theme="light" selected={theme === 'light'} onSelect={onSelectTheme} />
        </div>
        <p className={`setting-feedback${storageError ? ' error' : ''}`} role="status">
          {storageError
            ? 'Não foi possível salvar sua preferência. Ela pode não ser mantida ao reiniciar o aplicativo.'
            : 'Sua preferência é salva neste dispositivo.'}
        </p>
      </div>
    </section>
  )
}

function ThemeOption({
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

export default App
