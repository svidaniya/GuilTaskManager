import { useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { Button, ColorPicker } from '../../components/ui'
import { usePreferences } from './preferencesContext'
import { playUiSound } from '../../components/uiSounds'
import { tr } from '../../../../shared/i18n'

export function PrimaryColorSettings(): React.JSX.Element {
  const { preferences, save, saving } = usePreferences()
  const [draft, setDraft] = useState('#9a8cff')
  const defaultColor = preferences.theme === 'dark' ? '#9a8cff' : '#6856dd'
  const colors = [null, ...preferences.customPrimaryColors]

  return (
    <div
      className="primary-color-settings"
      role="group"
      aria-label={tr('primaryColorSettings.corPrimariaDoApp')}
    >
      <div className="theme-background-heading">
        <div>
          <span className="preference-label">{tr('primaryColorSettings.corPrimariaDoApp')}</span>
          <p className="setting-description">
            {tr('primaryColorSettings.personalizeOsDestaquesEControles')}
          </p>
        </div>
        <ColorPicker
          value={draft}
          label={tr('primaryColorSettings.adicionarCor')}
          onChange={setDraft}
          disabled={saving}
          onConfirm={(color) => {
            void save({
              ...preferences,
              primaryColor: color,
              customPrimaryColors: [...new Set([...preferences.customPrimaryColors, color])]
            }).then((saved) => {
              if (saved) playUiSound('checkboxOn')
            })
          }}
        />
      </div>
      <div className="primary-color-list">
        {colors.map((color) => (
          <div className="primary-color-item" key={color ?? 'default'}>
            <button
              type="button"
              className="primary-color-option"
              disabled={saving}
              aria-pressed={preferences.primaryColor === color}
              aria-label={
                color
                  ? tr('primaryColorSettings.usarCor', { color })
                  : tr('primaryColorSettings.usarCorPadrao')
              }
              onClick={() => void save({ ...preferences, primaryColor: color })}
            >
              <span
                className="primary-color-swatch"
                style={{ background: color ?? defaultColor }}
              />
              <span>{color?.toUpperCase() ?? tr('audioSettings.padrao')}</span>
              {preferences.primaryColor === color && <Check size={14} aria-hidden="true" />}
            </button>
            {color !== null && (
              <Button
                className="primary-color-remove"
                data-sound="dedicated"
                type="button"
                variant="destructive"
                iconOnly
                disabled={saving}
                aria-label={tr('primaryColorSettings.removerCor', { color })}
                title={tr('primaryColorSettings.removerCor2')}
                onClick={() =>
                  void save({
                    ...preferences,
                    primaryColor: null,
                    customPrimaryColors: preferences.customPrimaryColors.filter(
                      (item) => item !== color
                    )
                  }).then((saved) => {
                    if (saved) playUiSound('checkboxOff')
                  })
                }
              >
                <Trash2 size={13} aria-hidden="true" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
