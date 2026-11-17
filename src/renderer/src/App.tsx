import { useEffect, useState } from 'react'
import { Check, Layers3, ShieldCheck, Workflow } from 'lucide-react'

function App(): React.JSX.Element {
  const [version, setVersion] = useState('carregando…')

  useEffect(() => {
    window.api
      .getAppVersion()
      .then(setVersion)
      .catch(() => setVersion('indisponível'))
  }, [])

  return (
    <main className="welcome-screen">
      <section className="welcome-card" aria-labelledby="welcome-title">
        <div className="app-mark" aria-hidden="true">
          <Check size={22} strokeWidth={2.7} />
        </div>
        <p className="eyebrow">GERENCIADOR PESSOAL</p>
        <h1 id="welcome-title">GuiL</h1>
        <p className="description">
          A base do seu espaço pessoal está pronta. As próximas etapas vão construir recursos sobre
          esta estrutura.
        </p>

        <div className="foundation-list" aria-label="Componentes configurados">
          <div className="foundation-item">
            <Layers3 size={16} />
            <span>Interface React</span>
            <Check size={14} className="status-icon" />
          </div>
          <div className="foundation-item">
            <Workflow size={16} />
            <span>Processos Electron e IPC</span>
            <Check size={14} className="status-icon" />
          </div>
          <div className="foundation-item">
            <ShieldCheck size={16} />
            <span>Isolamento de contexto</span>
            <Check size={14} className="status-icon" />
          </div>
        </div>
        <footer className="version">Versão {version}</footer>
      </section>
    </main>
  )
}

export default App
