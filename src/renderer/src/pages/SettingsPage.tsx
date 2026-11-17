import { Check, Moon, Sun } from 'lucide-react'
import type { Theme } from '../types'
import { StatusSettings } from '../features/settings/StatusSettings'
import { TagSettings } from '../features/settings/TagSettings'

export function SettingsPage({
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
          <p className="eyebrow">Configurações gerais</p>
          <h1 id="page-title">PREFERÊNCIAS</h1>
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
      <StatusSettings />
      <TagSettings />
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
