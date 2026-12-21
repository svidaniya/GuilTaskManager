import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Music2, Play, RotateCcw, Upload, Volume2 } from 'lucide-react'
import { Button, ContentSection, Switch } from '../../components/ui'
import {
  clearQueuedUiSounds,
  playUiSoundSequentially,
  setUiSoundsVolume
} from '../../components/uiSounds'
import { previewWorkspaceMusic } from '../../components/workspaceMusicPreview'
import { usePreferences } from './preferencesContext'
import { DEFAULT_PREFERENCES, UI_SOUND_VOLUME_PREVIEW_SOUND } from '../../../../shared/preferences'
import { previewMusicEffects } from '../../components/workspaceMusicEffects'

export function AudioSettings(): React.JSX.Element {
  const { preferences, save } = usePreferences()
  const latestPreferences = useRef(preferences)
  latestPreferences.current = preferences
  const [importing, setImporting] = useState(false)
  const [trackError, setTrackError] = useState('')
  const [effectsExpanded, setEffectsExpanded] = useState(false)
  const effectsId = useId()

  useEffect(
    () => () => {
      previewWorkspaceMusic(null)
      previewMusicEffects(null)
      setUiSoundsVolume(latestPreferences.current.uiSoundsVolume)
    },
    []
  )

  async function importTrack(): Promise<void> {
    setImporting(true)
    setTrackError('')
    try {
      const track = await window.api.app.importWorkspaceMusic()
      if (track) {
        await save({
          ...latestPreferences.current,
          workspaceMusicCustomUrl: track.url,
          workspaceMusicCustomName: track.name
        })
      }
    } catch (cause) {
      setTrackError(cause instanceof Error ? cause.message : 'Não foi possível importar a faixa.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <ContentSection title="Áudio" className="settings-content-section">
      <div className="audio-settings-block">
        <Switch
          checked={preferences.uiSoundsEnabled}
          onChange={(uiSoundsEnabled) => void save({ ...preferences, uiSoundsEnabled })}
        >
          <strong className="preference-label">Sons da interface</strong>
          <span className="setting-description">
            Cliques, rolagem, boas-vindas e outros efeitos. O aviso do Pomodoro tem toque próprio.
          </span>
        </Switch>
        <VolumeSlider
          label="Volume dos sons da interface"
          icon={<Volume2 size={16} />}
          value={preferences.uiSoundsVolume}
          disabled={!preferences.uiSoundsEnabled}
          onPreview={(volume) => {
            setUiSoundsVolume(volume)
            playUiSoundSequentially(UI_SOUND_VOLUME_PREVIEW_SOUND)
          }}
          onCommit={async (uiSoundsVolume) => {
            clearQueuedUiSounds()
            const current = latestPreferences.current
            if (
              uiSoundsVolume !== current.uiSoundsVolume &&
              !(await save({ ...current, uiSoundsVolume }))
            )
              setUiSoundsVolume(latestPreferences.current.uiSoundsVolume)
          }}
        />
      </div>

      <div className="audio-settings-block">
        <Switch
          checked={preferences.workspaceMusicEnabled}
          onChange={(workspaceMusicEnabled) => void save({ ...preferences, workspaceMusicEnabled })}
        >
          <strong className="preference-label">Música de fundo da aplicação</strong>
          <span className="setting-description">
            O volume define o limite do fade ao voltar à janela.
          </span>
        </Switch>
        <VolumeSlider
          label="Volume máximo da música da aplicação"
          icon={<Music2 size={16} />}
          value={preferences.workspaceMusicVolume}
          disabled={!preferences.workspaceMusicEnabled}
          onPreview={previewWorkspaceMusic}
          onCommit={async (workspaceMusicVolume) => {
            const current = latestPreferences.current
            if (
              workspaceMusicVolume === current.workspaceMusicVolume ||
              !(await save({ ...current, workspaceMusicVolume }))
            )
              previewWorkspaceMusic(null)
          }}
        />
        <fieldset className="audio-track" disabled={!preferences.workspaceMusicEnabled}>
          <legend className="sr-only">Faixa de música</legend>
          <span className="audio-track-icon" aria-hidden="true">
            <Music2 size={18} />
          </span>
          <div className="audio-track-details">
            <div className="audio-track-name" aria-live="polite">
              {preferences.workspaceMusicCustomName ?? 'Faixa padrão da aplicação'}
            </div>
            <p className="setting-description">MP3, WAV, OGG, M4A, AAC ou FLAC</p>
          </div>
          <div className="audio-track-actions">
            <Button
              type="button"
              variant="outline"
              disabled={importing || preferences.workspaceMusicVolume === 0}
              title="Ouvir faixa desde o início"
              onClick={() => previewWorkspaceMusic('listen')}
            >
              <Play size={14} aria-hidden="true" /> Ouvir
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => void importTrack()}
            >
              <Upload size={14} aria-hidden="true" /> {importing ? 'Importando…' : 'Importar faixa'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={importing || !preferences.workspaceMusicCustomUrl}
              onClick={() => {
                setTrackError('')
                void save({
                  ...preferences,
                  workspaceMusicCustomUrl: null,
                  workspaceMusicCustomName: null
                })
              }}
            >
              <RotateCcw size={14} aria-hidden="true" /> Padrão
            </Button>
          </div>
        </fieldset>
        <div className="music-effects-section">
          <button
            type="button"
            className="music-effects-toggle"
            aria-expanded={effectsExpanded}
            aria-controls={effectsId}
            onClick={() => setEffectsExpanded((expanded) => !expanded)}
          >
            <span className="preference-label">Efeitos da música</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
          <div id={effectsId} hidden={!effectsExpanded}>
            {(['lowpass', 'reverb'] as const).map((effect) => {
              const enabledKey = effect === 'lowpass' ? 'lowpassEnabled' : 'reverbEnabled'
              const effects = preferences.workspaceMusicEffects
              return (
                <div className="audio-settings-block" key={effect}>
                  <Switch
                    checked={effects[enabledKey]}
                    onChange={(enabled) => {
                      void save({
                        ...latestPreferences.current,
                        workspaceMusicEffects: {
                          ...latestPreferences.current.workspaceMusicEffects,
                          [enabledKey]: enabled
                        }
                      })
                    }}
                  >
                    <strong className="preference-label">
                      {effect === 'lowpass' ? 'Low-pass' : 'Reverb'}
                    </strong>
                    <span className="setting-description">
                      {effect === 'lowpass'
                        ? 'Suaviza os agudos para um som mais abafado.'
                        : 'Adiciona uma sensação de ambiente à música.'}
                    </span>
                  </Switch>
                  <VolumeSlider
                    label={`Intensidade do ${effect}`}
                    defaultValue={DEFAULT_PREFERENCES.workspaceMusicEffects[effect]}
                    icon={<Music2 size={16} />}
                    value={effects[effect]}
                    disabled={!preferences.workspaceMusicEnabled || !effects[enabledKey]}
                    onPreview={(value) =>
                      previewMusicEffects({
                        ...latestPreferences.current.workspaceMusicEffects,
                        [effect]: value
                      })
                    }
                    onCommit={async (value) => {
                      await save({
                        ...latestPreferences.current,
                        workspaceMusicEffects: {
                          ...latestPreferences.current.workspaceMusicEffects,
                          [effect]: value
                        }
                      })
                      previewMusicEffects(null)
                    }}
                  />
                </div>
              )
            })}
          </div>
        </div>
        {trackError && (
          <p className="setting-feedback error" role="alert">
            {trackError}
          </p>
        )}
      </div>
    </ContentSection>
  )
}

function VolumeSlider({
  label,
  icon,
  value,
  disabled,
  onPreview,
  onCommit,
  defaultValue
}: {
  label: string
  icon: React.ReactNode
  value: number
  disabled: boolean
  onPreview: (volume: number) => void
  onCommit: (volume: number) => Promise<void>
  defaultValue?: number
}): React.JSX.Element {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingVolume = useRef<number | null>(null)
  const [draft, setDraft] = useState<number | null>(null)

  function commit(): void {
    const volume = pendingVolume.current
    if (volume === null) return
    pendingVolume.current = null
    void onCommit(volume).finally(() => setDraft(null))
  }

  return (
    <div className="audio-volume-row" data-disabled={disabled}>
      <span aria-hidden="true">{icon}</span>
      <input
        ref={inputRef}
        id={id}
        type="range"
        min={0}
        max={100}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={`${draft ?? value}%`}
        value={draft ?? value}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        onChange={(event) => {
          const volume = event.currentTarget.valueAsNumber
          pendingVolume.current = volume
          setDraft(volume)
          onPreview(volume)
        }}
      />
      <output htmlFor={id} aria-hidden="true">
        {draft ?? value}%
      </output>
      {defaultValue !== undefined && (draft ?? value) !== defaultValue && (
        <Button
          type="button"
          variant="ghost"
          iconOnly
          className="audio-volume-reset"
          aria-label={`Restaurar ${label.toLowerCase()} ao padrão`}
          title={`Restaurar padrão (${defaultValue}%)`}
          onClick={() => {
            pendingVolume.current = null
            setDraft(defaultValue)
            onPreview(defaultValue)
            void onCommit(defaultValue).finally(() => setDraft(null))
          }}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
