import { AUDIO_PATHS } from './config/audio'
import type { Profile } from '../../shared/profile'
import type { WorkspaceMusicEffects } from '../../shared/preferences'
import { createMusicEffects, MUSIC_EFFECTS_PREVIEW_EVENT } from './components/workspaceMusicEffects'
import { ProfileAvatar } from './features/profiles/ProfileAvatar'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ListTodo,
  Moon,
  Settings2,
  Sun,
  Timer,
  X,
  CalendarClock,
  Music2
} from 'lucide-react'
import { FeatureUnavailable } from './components/FeatureUnavailable'
import { SettingsPage } from './pages/SettingsPage'
import { HomePage } from './pages/HomePage'
import { PomodoroPage } from './pages/PomodoroPage'
import { Button } from './components/ui'
import { AppToast } from './components/AppToast'
import { ReloadNotice } from './components/ReloadNotice'
import { SyncActivityIndicator } from './components/SyncActivityIndicator'
import { BackupIndicator } from './components/BackupIndicator'
import { SyncConnectionIndicator } from './components/SyncConnectionIndicator'
import { SyncQuickActions } from './features/settings/SyncQuickActions'
import { usePreferences } from './features/settings/preferencesContext'
import { TaskReminderMonitor } from './features/tasks/TaskReminderMonitor'
import { RoutinesPage } from './pages/RoutinesPage'
import { WorkspaceProvider } from './features/workspaces/WorkspaceProvider'
import { WorkspaceTabs } from './features/workspaces/WorkspaceTabs'
import { useWorkspaces } from './features/workspaces/workspaceContext'
import { OPEN_TASK_EVENT } from './features/board/boardEvents'
import { playUiSound } from './components/uiSounds'
import {
  WORKSPACE_MUSIC_PREVIEW_EVENT,
  type WorkspaceMusicPreview
} from './components/workspaceMusicPreview'

type Section = 'home' | 'pomodoro' | 'routines' | 'appearance' | 'ai'

const sections = [
  { id: 'home' as const, label: 'Tarefas', icon: ListTodo },
  { id: 'routines' as const, label: 'Rotinas', icon: CalendarClock },
  { id: 'pomodoro' as const, label: 'Pomodoro', icon: Timer },
  //{ id: 'ai' as const, label: 'Assistente GuiL', icon: Bot },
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
  const welcomePlayedRef = useRef(false)
  useEffect(() => {
    if (!loaded || welcomePlayedRef.current) return
    welcomePlayedRef.current = true
    playUiSound('welcome')
  }, [loaded])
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
  return (
    <WorkspaceProvider key={profile.id}>
      <WorkspaceGate profile={profile} onSwitchProfile={onSwitchProfile} />
    </WorkspaceProvider>
  )
}

function WorkspaceGate({
  profile,
  onSwitchProfile
}: {
  profile: Profile
  onSwitchProfile: () => void
}): React.JSX.Element {
  const { loading, error, refresh } = useWorkspaces()
  if (loading)
    return (
      <div className="preferences-loading" role="status">
        <p>Carregando workspaces…</p>
      </div>
    )
  if (error)
    return (
      <div className="preferences-loading" role="alert">
        <p>Não foi possível carregar os workspaces. {error}</p>
        <Button type="button" onClick={() => void refresh()}>
          Tentar novamente
        </Button>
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
  const {
    workspaces,
    activeWorkspaceId,
    contentWorkspaceId,
    selectWorkspace,
    persistenceError,
    dismissPersistenceError
  } = useWorkspaces()
  const theme = preferences.theme
  const [section, setSection] = useState<Section>('home')
  const pageContentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = pageContentRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!page || preferences.reduceMotion || reducedMotion.matches) return

    const transition = page.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ],
      { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
    )
    const cancelForReducedMotion = (): void => {
      if (reducedMotion.matches) transition.cancel()
    }
    reducedMotion.addEventListener('change', cancelForReducedMotion)
    return () => {
      transition.cancel()
      reducedMotion.removeEventListener('change', cancelForReducedMotion)
    }
  }, [section, preferences.reduceMotion])
  const [notificationTaskId, setNotificationTaskId] = useState<string | null>(null)
  const [notificationWorkspaceId, setNotificationWorkspaceId] = useState<string | null>(null)
  const [navigationNotice, setNavigationNotice] = useState<string | null>(null)
  const handleNotificationTaskOpened = useCallback(() => {
    setNotificationTaskId(null)
    setNotificationWorkspaceId(null)
  }, [])
  useEffect(() => {
    const navigate = (target: {
      section: Section
      taskId?: string | null
      workspaceId?: string | null
    }): void => {
      if (target.section !== 'home') {
        setSection(target.section)
        setNotificationTaskId(null)
        setNotificationWorkspaceId(null)
        return
      }
      const taskId = target.taskId ?? null
      if (!taskId) {
        setSection('home')
        setNotificationTaskId(null)
        setNotificationWorkspaceId(null)
        return
      }
      const targetWorkspaceId = target.workspaceId ?? activeWorkspaceId
      if (targetWorkspaceId !== activeWorkspaceId) {
        if (!workspaces.some((workspace) => workspace.id === targetWorkspaceId)) {
          setNavigationNotice('A tarefa deste lembrete não está mais disponível.')
          return
        }
        if (!selectWorkspace(targetWorkspaceId)) {
          setNavigationNotice('Não foi possível abrir o workspace desta tarefa.')
          return
        }
      }
      setSection('home')
      setNotificationTaskId(taskId)
      setNotificationWorkspaceId(targetWorkspaceId)
    }
    // "Ir para a tarefa", pedido de dentro de um mural.
    const openTask = (event: Event): void =>
      navigate({ section: 'home', ...(event as CustomEvent).detail })
    window.addEventListener(OPEN_TASK_EVENT, openTask)
    const unsubscribe = window.api.notifications.onNavigate(navigate)
    return () => {
      window.removeEventListener(OPEN_TASK_EVENT, openTask)
      unsubscribe()
    }
  }, [activeWorkspaceId, selectWorkspace, workspaces])
  const [version, setVersion] = useState('')
  const [pomodoroToast, setPomodoroToast] = useState('')
  const [switchProfilePending, setSwitchProfilePending] = useState(false)
  const switchProfileHandledRef = useRef(false)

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
  const backgroundImage =
    preferences.workspaceBackgroundImageIndex === null
      ? null
      : (preferences.workspaceBackgroundImages[preferences.workspaceBackgroundImageIndex]?.source ??
        null)
  const workspaceStyle = {
    '--workspace-background-opacity': `${preferences.workspaceBackgroundOpacity}%`,
    '--workspace-background-blur': `${preferences.workspaceBackgroundBlur}px`
  } as React.CSSProperties

  return (
    <div
      className="app-shell"
      style={workspaceStyle}
      data-background-scope={backgroundImage ? preferences.workspaceBackgroundScope : undefined}
    >
      {backgroundImage && (
        <div className="workspace-background" aria-hidden="true">
          <img src={backgroundImage} alt="" decoding="async" />
        </div>
      )}
      <TaskReminderMonitor />
      <WorkspaceBackgroundMusic
        effects={preferences.workspaceMusicEffects}
        enabled={preferences.workspaceMusicEnabled && !switchProfilePending}
        volumePercent={preferences.workspaceMusicVolume}
        sourceUrl={preferences.workspaceMusicCustomUrl}
        onFadeOutComplete={() => {
          if (!switchProfilePending || switchProfileHandledRef.current) return
          switchProfileHandledRef.current = true
          onSwitchProfile()
        }}
      />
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
              onClick={() => {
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
            className={`profile-card profile-switch${switchProfilePending ? ' pending' : ''}`}
            aria-label="Trocar perfil"
            aria-busy={switchProfilePending}
            title="Trocar perfil"
            onClick={() => {
              switchProfileHandledRef.current = false
              if (!preferences.workspaceMusicEnabled) {
                switchProfileHandledRef.current = true
                onSwitchProfile()
                return
              }
              setSwitchProfilePending(true)
            }}
            disabled={saving || switchProfilePending}
          >
            <span className="profile-avatar">
              <ProfileAvatar profile={profile} />
            </span>
            <span className="profile-copy">
              <span className="profile-name">{profile.name}</span>
              <span className="profile-caption">Trocar perfil</span>
            </span>
            <SyncConnectionIndicator key={profile.id} profileId={profile.id} dotOnly />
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
            {version && <span className="version-badge topbar-version">v{version}</span>}
            <BackupIndicator />
            <SyncActivityIndicator />
            <div className="topbar-sync-group">
              <SyncConnectionIndicator key={profile.id} profileId={profile.id} />
              <SyncQuickActions profileId={profile.id} />
              <ReloadNotice />
            </div>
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
            <button
              className="icon-button music-toggle"
              type="button"
              aria-label={
                preferences.workspaceMusicEnabled
                  ? 'Silenciar música da aplicação'
                  : 'Tocar música da aplicação'
              }
              title={
                preferences.workspaceMusicEnabled
                  ? 'Silenciar música da aplicação'
                  : 'Tocar música da aplicação'
              }
              aria-pressed={preferences.workspaceMusicEnabled}
              onClick={() =>
                void save({
                  ...preferences,
                  workspaceMusicEnabled: !preferences.workspaceMusicEnabled
                })
              }
            >
              <Music2 size={17} />
            </button>
          </div>
        </header>

        <WorkspaceTabs />

        <div
          className="page-content"
          id="workspace-tabpanel"
          role="tabpanel"
          aria-labelledby={`workspace-tab-${activeWorkspaceId}`}
          ref={pageContentRef}
        >
          {navigationNotice && (
            <AppToast
              className="pomodoro-toast workspace-error-toast"
              role="alert"
              autoCloseSeconds={6}
              onClose={() => setNavigationNotice(null)}
            >
              <span className="pomodoro-toast-icon" aria-hidden="true">
                <AlertTriangle size={17} />
              </span>
              <div className="pomodoro-toast-copy">
                <strong>Não foi possível abrir o lembrete</strong>
                <p>{navigationNotice}</p>
              </div>
              <Button
                data-sound="back"
                variant="ghost"
                className="pomodoro-toast-close"
                type="button"
                iconOnly
                aria-label="Fechar aviso de lembrete"
                onClick={() => setNavigationNotice(null)}
              >
                <X size={15} />
              </Button>
            </AppToast>
          )}
          {persistenceError && (
            <AppToast
              className="pomodoro-toast workspace-persistence-toast"
              role="alert"
              onClose={dismissPersistenceError}
            >
              <span className="pomodoro-toast-icon" aria-hidden="true">
                <AlertTriangle size={17} />
              </span>
              <div className="pomodoro-toast-copy">
                <strong>Não foi possível concluir a ação</strong>
                <p>{persistenceError}</p>
              </div>
              <Button
                data-sound="back"
                variant="ghost"
                className="pomodoro-toast-close"
                type="button"
                iconOnly
                aria-label="Fechar aviso de workspace"
                onClick={dismissPersistenceError}
              >
                <X size={15} />
              </Button>
            </AppToast>
          )}
          {pomodoroToast && (
            <AppToast
              key={pomodoroToast}
              className="pomodoro-toast"
              role="alert"
              onClose={() => setPomodoroToast('')}
            >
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
                data-sound="back"
                variant="ghost"
                className="pomodoro-toast-close"
                type="button"
                iconOnly
                aria-label="Fechar notificação do Pomodoro"
                onClick={() => setPomodoroToast('')}
              >
                <X size={15} />
              </Button>
            </AppToast>
          )}
          {error && section !== 'appearance' && (
            <p className="setting-feedback error" role="alert">
              {error}
            </p>
          )}
          {section === 'home' ? (
            <HomePage
              key={contentWorkspaceId}
              notificationTaskId={notificationTaskId}
              notificationWorkspaceId={notificationWorkspaceId}
              onNotificationTaskOpened={handleNotificationTaskOpened}
              profile={profile}
              onOpenAppearance={() => setSection('appearance')}
              taskView={preferences.initialView}
              onTaskViewChange={(taskView) => {
                void save({ ...preferences, initialView: taskView })
              }}
            />
          ) : section === 'ai' ? (
            <section className="page-section" aria-labelledby="page-title">
              <div className="page-heading">
                <h1 id="page-title">Assistente GuiL</h1>
              </div>
              <FeatureUnavailable />
            </section>
          ) : section === 'routines' ? (
            <RoutinesPage />
          ) : section === 'appearance' ? (
            <SettingsPage />
          ) : null}
          <PomodoroPage active={section === 'pomodoro'} onNotify={setPomodoroToast} />
        </div>
      </main>
    </div>
  )
}

function WorkspaceBackgroundMusic({
  effects,
  enabled,
  volumePercent,
  sourceUrl,
  onFadeOutComplete
}: {
  effects: WorkspaceMusicEffects
  enabled: boolean
  volumePercent: number
  sourceUrl: string | null
  onFadeOutComplete: () => void
}): null {
  const enabledRef = useRef(enabled)
  const volumePercentRef = useRef(volumePercent)
  const previewVolumePercentRef = useRef<number | null>(null)
  const onFadeOutCompleteRef = useRef(onFadeOutComplete)
  const windowVisibleRef = useRef(false)
  const documentVisibleRef = useRef(document.visibilityState === 'visible')
  const syncPlaybackRef = useRef<() => void>(() => {})
  const effectsRef = useRef(effects)
  const updateEffectsRef = useRef<() => void>(() => {})
  effectsRef.current = effects
  enabledRef.current = enabled
  volumePercentRef.current = volumePercent
  onFadeOutCompleteRef.current = onFadeOutComplete

  useEffect(() => {
    function createWorkspaceAudio(): HTMLAudioElement {
      const audio = new Audio()
      audio.crossOrigin = 'anonymous'
      audio.src = sourceUrl ?? new URL(AUDIO_PATHS.workspace, document.baseURI).toString()
      audio.loop = false
      audio.preload = 'auto'
      return audio
    }
    const audio = createWorkspaceAudio()
    const fadeInDurationMs = 8000
    const fadeOutDurationMs = 1800
    audio.volume = 0
    const musicEffects = createMusicEffects(audio)
    audio.volume = 1
    musicEffects.update(effectsRef.current)
    updateEffectsRef.current = () => musicEffects.update(effectsRef.current)
    const handleEffectsPreview = (event: Event): void => {
      const preview = (event as CustomEvent<WorkspaceMusicEffects | null>).detail
      musicEffects.update(preview ?? effectsRef.current)
    }
    window.addEventListener(MUSIC_EFFECTS_PREVIEW_EVENT, handleEffectsPreview)

    let animationFrame: number | null = null
    let fadeTarget: number | null = null
    let disposed = false
    let playRequestPending = false
    let playbackVolume = 0

    function applyVolume(): void {
      const duration = audio.duration
      const fadeWindow = Number.isFinite(duration) ? Math.min(1.8, duration / 4) : 0
      const remaining = Math.max(0, duration - audio.currentTime)
      const endGain = fadeWindow > 0 ? Math.min(1, remaining / fadeWindow) : 1
      musicEffects.setVolume(Math.min(1, Math.max(0, playbackVolume * endGain * endGain)))
    }

    function getTargetVolume(): number {
      const percent = previewVolumePercentRef.current ?? volumePercentRef.current
      return Math.min(1, Math.max(0, percent / 100))
    }

    function canPlayMusic(): boolean {
      return enabledRef.current && windowVisibleRef.current && documentVisibleRef.current
    }

    function cancelFade(): void {
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame)
      animationFrame = null
      fadeTarget = null
    }

    function fadeTo(target: number, startedAt: number, startVolume: number): void {
      if (animationFrame !== null && fadeTarget === target) return
      cancelFade()
      fadeTarget = target
      const distance = Math.abs(target - startVolume)
      const duration =
        (target > startVolume ? fadeInDurationMs : fadeOutDurationMs) *
        (distance / Math.max(getTargetVolume(), startVolume, 0.01))
      const updateVolume = (now: number): void => {
        if (disposed) {
          audio.pause()
          playbackVolume = 0
          applyVolume()
          return
        }
        const progress = duration === 0 ? 1 : Math.min(1, (now - startedAt) / duration)
        if (target > startVolume) {
          playbackVolume = Math.min(
            1,
            Math.max(0, startVolume + (target - startVolume) * progress * progress)
          )
        } else {
          const remaining = 1 - progress
          playbackVolume = Math.min(
            1,
            Math.max(0, target + (startVolume - target) * remaining * remaining)
          )
        }

        applyVolume()
        if (progress < 1) animationFrame = window.requestAnimationFrame(updateVolume)
        else {
          animationFrame = null
          fadeTarget = null
          if (target === 0) {
            audio.pause()
            onFadeOutCompleteRef.current()
          }
        }
      }
      animationFrame = window.requestAnimationFrame(updateVolume)
    }

    function syncPlayback(): void {
      const targetVolume = getTargetVolume()
      if (canPlayMusic() && targetVolume > 0) {
        musicEffects.resume()
        if (playRequestPending) return
        if (audio.paused) {
          playRequestPending = true
          void audio.play().then(
            () => {
              playRequestPending = false
              if (disposed) {
                audio.pause()
                playbackVolume = 0
                applyVolume()
                return
              }
              syncPlayback()
            },
            () => {
              playRequestPending = false
              if (!disposed && audio.paused) {
                playbackVolume = 0
                applyVolume()
              }
              // Autoplay can be blocked until the user interacts with the window.
            }
          )
        } else {
          if (fadeTarget !== null && fadeTarget !== targetVolume) cancelFade()
          if (Math.abs(playbackVolume - targetVolume) > 0.001 && fadeTarget !== targetVolume)
            fadeTo(targetVolume, performance.now(), playbackVolume)
        }
        return
      }

      if (audio.paused) {
        onFadeOutCompleteRef.current()
        return
      }
      fadeTo(0, performance.now(), playbackVolume)
    }

    const handleEnded = (): void => {
      cancelFade()
      playbackVolume = 0
      audio.currentTime = 0
      applyVolume()
      if (!disposed) syncPlayback()
    }
    function registerAudioEvents(): () => void {
      audio.addEventListener('ended', handleEnded)
      return () => audio.removeEventListener('ended', handleEnded)
    }
    const removeAudioEvents = registerAudioEvents()
    const volumeTimer = window.setInterval(applyVolume, 40)

    syncPlaybackRef.current = syncPlayback
    let receivedVisibilityEvent = false
    const unsubscribeWindowVisibility = window.api.app.onWindowVisibilityChange((visible) => {
      receivedVisibilityEvent = true
      windowVisibleRef.current = visible
      syncPlayback()
    })
    const handleDocumentVisibility = (): void => {
      documentVisibleRef.current = document.visibilityState === 'visible'
      syncPlayback()
    }
    document.addEventListener('visibilitychange', handleDocumentVisibility)
    window.addEventListener('pointerdown', syncPlayback)
    window.addEventListener('keydown', syncPlayback)
    const handlePreview = (event: Event): void => {
      const preview = (event as CustomEvent<WorkspaceMusicPreview>).detail
      if (preview === null) {
        if (previewVolumePercentRef.current === null) return
        previewVolumePercentRef.current = null
      } else {
        if (typeof preview === 'number') previewVolumePercentRef.current = preview
        if (canPlayMusic()) {
          if (preview === 'listen') audio.currentTime = 0
          cancelFade()
          playbackVolume = getTargetVolume()
          applyVolume()
        }
      }
      syncPlayback()
    }
    window.addEventListener(WORKSPACE_MUSIC_PREVIEW_EVENT, handlePreview)
    void window.api.app
      .isWindowVisible()
      .then((visible) => {
        if (disposed || receivedVisibilityEvent) return
        windowVisibleRef.current = visible
        syncPlayback()
      })
      .catch(() => {
        if (disposed) return
        windowVisibleRef.current = document.visibilityState === 'visible'
        syncPlayback()
      })

    function disposePlayback(): void {
      disposed = true
      window.removeEventListener(MUSIC_EFFECTS_PREVIEW_EVENT, handleEffectsPreview)
      updateEffectsRef.current = () => {}
      musicEffects.dispose()
      window.clearInterval(volumeTimer)
      removeAudioEvents()
      document.removeEventListener('visibilitychange', handleDocumentVisibility)
      window.removeEventListener('pointerdown', syncPlayback)
      window.removeEventListener('keydown', syncPlayback)
      window.removeEventListener(WORKSPACE_MUSIC_PREVIEW_EVENT, handlePreview)
      unsubscribeWindowVisibility()
      cancelFade()
      audio.pause()
      audio.volume = 0
      syncPlaybackRef.current = () => {}
    }
    return disposePlayback
  }, [sourceUrl])

  useEffect(() => {
    updateEffectsRef.current()
  }, [effects])

  useEffect(() => {
    previewVolumePercentRef.current = null
    syncPlaybackRef.current()
  }, [volumePercent, sourceUrl])

  useEffect(() => {
    syncPlaybackRef.current()
  }, [enabled])

  return null
}

export default App
