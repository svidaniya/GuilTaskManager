import { WORKSPACE_BACKGROUND_IMAGE_TYPES } from '../../../../shared/media'
import { useEffect, useRef, useState } from 'react'
import { Image, RotateCcw, Trash2, Upload } from 'lucide-react'
import {
  DEFAULT_PREFERENCES,
  MAX_WORKSPACE_BACKGROUND_BLUR,
  MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB
} from '../../../../shared/preferences'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { Button, SelectPicker } from '../../components/ui'
import { usePreferences } from './preferencesContext'
import { prepareBackgroundImage } from './prepareBackgroundImage'
import { language, tr } from '../../../../shared/i18n'

const defaultOpacity = DEFAULT_PREFERENCES.workspaceBackgroundOpacity
const defaultBlur = DEFAULT_PREFERENCES.workspaceBackgroundBlur
const effects = {
  opacity: {
    preference: 'workspaceBackgroundOpacity',
    label: tr('workspaceBackgroundSettings.opacidade'),
    unit: '%',
    max: 100
  },
  blur: {
    preference: 'workspaceBackgroundBlur',
    label: tr('workspaceBackgroundSettings.desfoque'),
    unit: 'px',
    max: MAX_WORKSPACE_BACKGROUND_BLUR
  }
} as const
type BackgroundEffect = keyof typeof effects
const effectNames = Object.keys(effects) as BackgroundEffect[]
const blurPreviewIntervalMs = 32
const fileSizeFormat = new Intl.NumberFormat(language(), { maximumFractionDigits: 1 })

function formatImageSize(bytes: number): string {
  return bytes >= 1024 ** 2
    ? `${fileSizeFormat.format(bytes / 1024 ** 2)} MB`
    : `${fileSizeFormat.format(bytes / 1024)} KB`
}

export function WorkspaceBackgroundSettings(): React.JSX.Element {
  const { preferences, save } = usePreferences()
  const selectedImageIndex = preferences.workspaceBackgroundImageIndex
  const selectedImage =
    selectedImageIndex === null ? null : preferences.workspaceBackgroundImages[selectedImageIndex]
  const source = selectedImage?.source ?? null
  const name = selectedImage?.name ?? null
  const fileInput = useRef<HTMLInputElement>(null)
  const latestPreferences = useRef(preferences)
  latestPreferences.current = preferences
  const [importing, setImporting] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [dimensions, setDimensions] = useState<{ source: string; label: string } | null>(null)
  const [opacity, setOpacity] = useState(preferences.workspaceBackgroundOpacity)
  const [blur, setBlur] = useState(preferences.workspaceBackgroundBlur)
  const workspace = useRef<HTMLElement | null>(null)
  const pendingValues = useRef<Partial<Record<BackgroundEffect, number>>>({})
  const blurPreviewTimer = useRef<number | undefined>(undefined)
  const galleryDrag = useRef<{ pointerId: number; x: number; scrollLeft: number } | null>(null)
  const galleryDragged = useRef(false)

  useEffect(() => {
    const shell = fileInput.current?.closest<HTMLElement>('.app-shell') ?? null
    workspace.current = shell
    return () => {
      window.clearTimeout(blurPreviewTimer.current)
      blurPreviewTimer.current = undefined
      for (const effect of effectNames) {
        shell?.style.removeProperty(`--workspace-background-${effect}-preview`)
      }
      workspace.current = null
    }
  }, [])

  useEffect(() => {
    if (pendingValues.current.opacity === undefined) {
      setOpacity(preferences.workspaceBackgroundOpacity)
      workspace.current?.style.removeProperty('--workspace-background-opacity-preview')
    }
  }, [preferences.workspaceBackgroundOpacity])

  useEffect(() => {
    if (pendingValues.current.blur === undefined) {
      setBlur(preferences.workspaceBackgroundBlur)
      workspace.current?.style.removeProperty('--workspace-background-blur-preview')
    }
  }, [preferences.workspaceBackgroundBlur])

  function applyPreview(effect: BackgroundEffect, value: number): void {
    workspace.current?.style.setProperty(
      `--workspace-background-${effect}-preview`,
      `${value}${effects[effect].unit}`
    )
  }

  function previewEffect(effect: BackgroundEffect, value: number): void {
    pendingValues.current[effect] = value
    if (effect === 'opacity') {
      setOpacity(value)
      applyPreview(effect, value)
      return
    }

    setBlur(value)
    if (blurPreviewTimer.current !== undefined) return
    blurPreviewTimer.current = window.setTimeout(() => {
      blurPreviewTimer.current = undefined
      const latest = pendingValues.current.blur
      if (latest !== undefined) applyPreview('blur', latest)
    }, blurPreviewIntervalMs)
  }

  async function commitEffect(effect: BackgroundEffect): Promise<void> {
    const value = pendingValues.current[effect]
    if (value === undefined) return
    delete pendingValues.current[effect]

    if (effect === 'blur') {
      window.clearTimeout(blurPreviewTimer.current)
      blurPreviewTimer.current = undefined
    }
    applyPreview(effect, value)

    const preference = effects[effect].preference
    const current = latestPreferences.current
    if (value === current[preference]) {
      workspace.current?.style.removeProperty(`--workspace-background-${effect}-preview`)
      return
    }
    if (!(await save({ ...current, [preference]: value })) && workspace.current) {
      const savedValue = latestPreferences.current[preference]
      if (effect === 'opacity') setOpacity(savedValue)
      else setBlur(savedValue)
      workspace.current.style.removeProperty(`--workspace-background-${effect}-preview`)
    }
  }

  async function resetEffects(): Promise<void> {
    window.clearTimeout(blurPreviewTimer.current)
    blurPreviewTimer.current = undefined
    pendingValues.current = {}
    setOpacity(defaultOpacity)
    setBlur(defaultBlur)
    applyPreview('opacity', defaultOpacity)
    applyPreview('blur', defaultBlur)
    const saved = await save({
      ...latestPreferences.current,
      workspaceBackgroundOpacity: defaultOpacity,
      workspaceBackgroundBlur: defaultBlur
    })
    if (!saved) {
      setOpacity(latestPreferences.current.workspaceBackgroundOpacity)
      setBlur(latestPreferences.current.workspaceBackgroundBlur)
    }
    for (const effect of effectNames) {
      workspace.current?.style.removeProperty(`--workspace-background-${effect}-preview`)
    }
  }

  async function importImage(file: File): Promise<void> {
    setError('')
    if (!WORKSPACE_BACKGROUND_IMAGE_TYPES.includes(file.type)) {
      setError(tr('workspaceBackgroundSettings.escolhaUmaImagemPngJpg'))
      return
    }
    if (file.size > MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB * 1024 * 1024) {
      setError(tr('index.aImagemDeveTerNo', { MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB }))
      return
    }

    setImporting(true)
    let importedSource: string | null = null
    try {
      const prepared = await prepareBackgroundImage(file)
      const image = await window.api.app.importWorkspaceBackgroundImage(prepared.dataUrl, file.name)
      importedSource = image.source
      const current = latestPreferences.current
      const existingIndex = current.workspaceBackgroundImages.findIndex(
        ({ source }) => source === image.source
      )
      const nextImages =
        existingIndex >= 0
          ? current.workspaceBackgroundImages
          : [...current.workspaceBackgroundImages, image]
      const nextIndex = existingIndex >= 0 ? existingIndex : nextImages.length - 1
      if (
        !(await save({
          ...current,
          workspaceBackgroundImages: nextImages,
          workspaceBackgroundImageIndex: nextIndex
        }))
      )
        throw new Error(tr('workspaceBackgroundSettings.naoFoiPossivelSalvarEssa'))
      importedSource = null
    } catch (cause) {
      if (importedSource) {
        await window.api.app.deleteWorkspaceBackgroundImage(importedSource).catch(() => false)
      }
      setError(
        cause instanceof Error
          ? cause.message
          : tr('workspaceBackgroundSettings.naoFoiPossivelCarregarEssa')
      )
    } finally {
      setImporting(false)
    }
  }

  return (
    <div
      className="theme-background-setting"
      role="group"
      aria-label={tr('workspaceBackgroundSettings.imagemDeFundo')}
    >
      <div className="theme-background-heading">
        <div>
          <span className="preference-label">
            {tr('workspaceBackgroundSettings.imagemDeFundo')}
          </span>
          <p className="setting-description">
            {tr('workspaceBackgroundSettings.aImagemApareceSuavizadaAtras')}
          </p>
        </div>
        {source && (opacity !== defaultOpacity || blur !== defaultBlur) && (
          <Button
            variant="ghost"
            type="button"
            iconOnly
            aria-label={tr('workspaceBackgroundSettings.restaurarOpacidadeEDesfoquePadrao')}
            title={tr('workspaceBackgroundSettings.restaurarOpacidadeEDesfoquePadrao')}
            onClick={() => void resetEffects()}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="preference-row">
        <span className="preference-label">
          {tr('workspaceBackgroundSettings.areaDaImagemDeFundo')}
        </span>
        <SelectPicker
          label={tr('workspaceBackgroundSettings.areaDaImagemDeFundo')}
          value={preferences.workspaceBackgroundScope}
          options={[
            { value: 'workspace', label: tr('workspaceBackgroundSettings.apenasWorkspace') },
            { value: 'window', label: tr('workspaceBackgroundSettings.janelaInteira') }
          ]}
          onChange={(scope) => {
            if (scope !== 'workspace' && scope !== 'window') return
            void save({ ...latestPreferences.current, workspaceBackgroundScope: scope })
          }}
        />
      </div>
      <div className="theme-background-body">
        <div className="theme-background-preview" aria-hidden="true">
          {source ? (
            <>
              <img
                src={source}
                alt=""
                decoding="async"
                onLoad={({ currentTarget }) => {
                  setDimensions({
                    source,
                    label: `${currentTarget.naturalWidth} × ${currentTarget.naturalHeight}`
                  })
                }}
              />
              <div className="theme-background-preview-layout">
                <span />
                <span />
                <span />
                <span />
              </div>
            </>
          ) : (
            <Image size={24} />
          )}
        </div>

        <div className="theme-background-details">
          <div>
            <div className="theme-background-name" title={name ?? undefined}>
              {source
                ? (name ?? tr('workspaceBackgroundSettings.imagemPersonalizada'))
                : tr('workspaceBackgroundSettings.nenhumaImagemSelecionada')}
            </div>
            <p className="setting-description">
              {source
                ? [
                    dimensions?.source === source ? dimensions.label : null,
                    formatImageSize(selectedImage?.sizeBytes ?? 0)
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : tr('workspaceBackgroundSettings.pngJpgOuWebpAte', {
                    MAX_WORKSPACE_BACKGROUND_IMAGE_SIZE_MB
                  })}
            </p>
          </div>
          <div className="theme-background-actions">
            <input
              ref={fileInput}
              type="file"
              accept={WORKSPACE_BACKGROUND_IMAGE_TYPES.join(',')}
              hidden
              onChange={({ currentTarget }) => {
                const file = currentTarget.files?.[0]
                currentTarget.value = ''
                if (file) void importImage(file)
              }}
            />
            <Button
              variant="outline"
              type="button"
              disabled={importing}
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              {importing
                ? tr('audioSettings.importando')
                : tr('workspaceBackgroundSettings.importarImagem')}
            </Button>
          </div>
          {source && (
            <div className="theme-background-sliders">
              {effectNames.map((effect) => {
                const { label, unit, max } = effects[effect]
                const value = effect === 'opacity' ? opacity : blur
                const valueLabel = unit === '%' ? `${value}%` : `${value} px`
                const commit = (): void => {
                  void commitEffect(effect)
                }
                return (
                  <label className="theme-background-slider" key={effect}>
                    <span>{label}</span>
                    <input
                      type="range"
                      min={0}
                      max={max}
                      value={value}
                      aria-label={tr('workspaceBackgroundSettings.daImagemDeFundo', { label })}
                      aria-valuetext={valueLabel}
                      onChange={({ currentTarget }) =>
                        previewEffect(effect, currentTarget.valueAsNumber)
                      }
                      onPointerUp={commit}
                      onPointerCancel={commit}
                      onKeyUp={commit}
                      onBlur={commit}
                    />
                    <output>{valueLabel}</output>
                  </label>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <div
        className="theme-background-gallery"
        role="group"
        aria-label={tr('workspaceBackgroundSettings.fundosSalvos')}
        onPointerDown={(event) => {
          galleryDragged.current = false
          if (
            event.pointerType === 'touch' ||
            event.button !== 0 ||
            (event.target instanceof Element &&
              event.target.closest('.theme-background-choice-remove'))
          )
            return
          if (event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return
          galleryDrag.current = {
            pointerId: event.pointerId,
            x: event.clientX,
            scrollLeft: event.currentTarget.scrollLeft
          }
        }}
        onPointerMove={(event) => {
          if ((event.buttons & 1) === 0) {
            galleryDrag.current = null
            delete event.currentTarget.dataset.dragging
            return
          }
          const start = galleryDrag.current
          if (!start || start.pointerId !== event.pointerId) return
          const distance = event.clientX - start.x
          if (!galleryDragged.current && Math.abs(distance) < 5) return
          if (!galleryDragged.current) {
            galleryDragged.current = true
            event.currentTarget.setPointerCapture(event.pointerId)
            event.currentTarget.dataset.dragging = 'true'
          }
          event.preventDefault()
          event.currentTarget.scrollLeft = start.scrollLeft - distance
        }}
        onPointerUp={(event) => {
          galleryDrag.current = null
          delete event.currentTarget.dataset.dragging
        }}
        onPointerCancel={(event) => {
          galleryDrag.current = null
          delete event.currentTarget.dataset.dragging
        }}
        onLostPointerCapture={(event) => {
          galleryDrag.current = null
          delete event.currentTarget.dataset.dragging
        }}
        onClickCapture={(event) => {
          if (!galleryDragged.current || event.detail === 0) return
          event.preventDefault()
          event.stopPropagation()
          galleryDragged.current = false
        }}
      >
        <button
          className={`theme-background-choice${selectedImageIndex === null ? ' selected' : ''}`}
          type="button"
          aria-pressed={selectedImageIndex === null}
          onClick={() => {
            setError('')
            void save({ ...latestPreferences.current, workspaceBackgroundImageIndex: null })
          }}
        >
          <span className="theme-background-choice-preview solid" />
          <span className="theme-background-choice-name">
            {tr('workspaceBackgroundSettings.semImagem')}
          </span>
        </button>
        {preferences.workspaceBackgroundImages.map((image, index) => (
          <div className="theme-background-choice-wrap" key={`${image.name}-${index}`}>
            <button
              className={`theme-background-choice${selectedImageIndex === index ? ' selected' : ''}`}
              type="button"
              aria-pressed={selectedImageIndex === index}
              aria-label={tr('workspaceBackgroundSettings.usarImagem', { name: image.name })}
              title={image.name}
              onClick={() => {
                setError('')
                void save({
                  ...latestPreferences.current,
                  workspaceBackgroundImageIndex: index
                })
              }}
            >
              <img
                className="theme-background-choice-preview"
                draggable={false}
                src={image.source}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <span className="theme-background-choice-name">{image.name}</span>
            </button>
            <Button
              className="theme-background-choice-remove"
              variant="destructive"
              type="button"
              iconOnly
              aria-label={tr('workspaceBackgroundSettings.removerImagem', { name: image.name })}
              title={tr('workspaceBackgroundSettings.removerImagem2')}
              onClick={() => setConfirmRemoval(index)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
      {error && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      {confirmRemoval !== null && (
        <ConfirmationDialog
          title={tr('workspaceBackgroundSettings.removerImagemSalva')}
          message={tr('workspaceBackgroundSettings.aImagemSeraExcluidaDa')}
          confirmLabel={tr('workspaceBackgroundSettings.removerImagem2')}
          onCancel={() => setConfirmRemoval(null)}
          onConfirm={() => {
            const current = latestPreferences.current
            const removedImage = current.workspaceBackgroundImages[confirmRemoval]
            const nextImages = current.workspaceBackgroundImages.filter(
              (_, index) => index !== confirmRemoval
            )
            const activeIndex = current.workspaceBackgroundImageIndex
            const nextIndex =
              activeIndex === confirmRemoval
                ? null
                : activeIndex !== null && activeIndex > confirmRemoval
                  ? activeIndex - 1
                  : activeIndex
            setConfirmRemoval(null)
            setError('')
            void (async () => {
              const saved = await save({
                ...current,
                workspaceBackgroundImages: nextImages,
                workspaceBackgroundImageIndex: nextIndex
              })
              if (saved && removedImage?.source.startsWith('guil-background:')) {
                await window.api.app.deleteWorkspaceBackgroundImage(removedImage.source)
              }
            })()
          }}
        />
      )}
    </div>
  )
}
