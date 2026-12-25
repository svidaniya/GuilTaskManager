import {
  MAX_PROFILE_NAME_LENGTH,
  MAX_PROFILE_AVATAR_SIZE_BYTES,
  MAX_PROFILE_AVATAR_SIZE_MB
} from '../../../../shared/config'
import { data as apiData } from '../../api/data'
import { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import type { Profile } from '../../../../shared/profile'
import { Button, Input } from '../../components/ui'
import { ButtonSoundEffects } from '../../components/ButtonSoundEffects'
import { playUiSound } from '../../components/uiSounds'
import { Modal } from '../../components/Modal'
import { PreferencesProvider } from '../settings/PreferencesProvider'
import App from '../../App'
import { ProfileAvatar } from './ProfileAvatar'
import { defaultAvatars } from './defaultAvatars'
import { notify } from '../../services/notifications'

export function ProfileGate(): React.JSX.Element {
  useEffect(
    () =>
      window.api.notifications.onRequested((options) => {
        void notify(options).catch((error: unknown) => {
          console.error('Falha ao emitir notificação da rotina:', error)
        })
      }),
    []
  )
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState<Profile | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [selectingProfile, setSelectingProfile] = useState(false)
  const transitionTimerRef = useRef<number | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [manage, setManage] = useState(false)
  const [editing, setEditing] = useState<Profile | 'new' | null>(null)
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
  const [profileDatabasePath, setProfileDatabasePath] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmDeleteTasks, setConfirmDeleteTasks] = useState(false)
  const [deletedTasksMessage, setDeletedTasksMessage] = useState('')
  async function load(): Promise<void> {
    try {
      setProfiles(await apiData.profiles.list())
      setLoaded(true)
      setError('')
    } catch (cause) {
      setError(String(cause))
    }
  }
  function transitionScreen(action: () => void): void {
    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current)
    document.documentElement.dataset.screenTransition = 'cover'
    transitionTimerRef.current = window.setTimeout(() => {
      action()
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          document.documentElement.dataset.screenTransition = 'reveal'
          transitionTimerRef.current = window.setTimeout(() => {
            delete document.documentElement.dataset.screenTransition
            transitionTimerRef.current = null
          }, 920)
        })
      })
    }, 600)
  }
  useEffect(
    () => () => {
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current)
      delete document.documentElement.dataset.screenTransition
    },
    []
  )
  useEffect(() => {
    let cancelled = false
    apiData.profiles
      .list()
      .then(async (items) => {
        if (!cancelled) {
          setProfiles(items)
          setLoaded(true)
        }
        const savedProfile = await apiData.profiles.selected()
        if (savedProfile && !cancelled) {
          setSelectingProfile(true)
          try {
            const activatedProfile = await apiData.profiles.activate(savedProfile.id)
            if (!cancelled) {
              transitionScreen(() => {
                setActive(activatedProfile)
                setSelectingProfile(false)
                setInitializing(false)
              })
            }
          } catch (cause) {
            if (!cancelled) {
              setSelectingProfile(false)
              setInitializing(false)
            }
            throw cause
          }
        }
        if (!savedProfile && !cancelled) setInitializing(false)
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(String(cause))
          setInitializing(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    if (!editing || editing === 'new') {
      setProfileDatabasePath(null)
      return
    }
    let cancelled = false
    apiData.profiles
      .databasePath(editing.id)
      .then((path) => {
        if (!cancelled) setProfileDatabasePath(path)
      })
      .catch(() => {
        if (!cancelled) setProfileDatabasePath(null)
      })
    return () => {
      cancelled = true
    }
  }, [editing])
  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('profileGate.naoFoiPossivelAcessarO'))
    } finally {
      setBusy(false)
    }
  }
  function edit(profile: Profile | 'new'): void {
    setConfirmDelete(false)
    setConfirmDeleteTasks(false)
    setDeletedTasksMessage('')
    setName(profile === 'new' ? '' : profile.name)
    setAvatar(profile === 'new' ? null : profile.avatar)
    setEditing(profile)
    setError('')
  }
  if (active)
    return (
      <>
        <PreferencesProvider key={active.id}>
          <ButtonSoundEffects />
          {error && (
            <Modal title={tr('profileGate.naoFoiPossivelTrocarDe')} onClose={() => setError('')}>
              <p role="alert">{error}</p>
            </Modal>
          )}
          <App
            profile={active}
            onSwitchProfile={() => {
              setSelectingProfile(false)
              void run(async () => {
                await apiData.profiles.leave()
                transitionScreen(() => {
                  setActive(null)
                  void load()
                })
              })
            }}
          />
        </PreferencesProvider>
      </>
    )
  if (initializing) return <main className="profile-picker-initializing" aria-busy="true" />
  return (
    <>
      <main className="profile-picker">
        <ButtonSoundEffects />
        <div className="profile-brand">
          <img className="profile-brand-icon" src={appIcon} alt="" aria-hidden="true" />
          GuiL
        </div>
        <section className="profile-picker-content" aria-labelledby="profiles-title">
          <p className="eyebrow">{tr('profileGate.tudoComecaComOSeu')}</p>
          <h1 id="profiles-title">{tr('profileGate.quemVaiSeOrganizarHoje')}</h1>
          <p className="page-description">{tr('profileGate.cadaPerfilTemSuasTarefas')}</p>
          {!loaded ? (
            <div role="status">
              {error || tr('profileGate.carregandoPerfis')}
              {error && (
                <Button data-hover-sound onClick={() => void load()}>
                  {tr('taskBoard.tentarNovamente')}
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="profile-grid" aria-busy={busy || selectingProfile}>
                {profiles.map((profile) => (
                  <button
                    type="button"
                    key={profile.id}
                    className="profile-choice"
                    data-sound="dedicated"
                    data-hover-sound
                    aria-label={tr('profileGate.perfil', {
                      v: manage ? tr('boardCard.editar') : tr('profileGate.abrir'),
                      name: profile.name
                    })}
                    disabled={busy || selectingProfile}
                    onClick={() =>
                      manage
                        ? edit(profile)
                        : void (async () => {
                            playUiSound('profileEnter')
                            setSelectingProfile(true)
                            const activationResult: { profile: Profile | null } = { profile: null }
                            await run(async () => {
                              const activated = await apiData.profiles.activate(profile.id)
                              activationResult.profile = activated
                            })
                            if (activationResult.profile) {
                              transitionScreen(() => {
                                setActive(activationResult.profile!)
                                setSelectingProfile(false)
                              })
                            }
                            if (!activationResult.profile) {
                              setSelectingProfile(false)
                            }
                          })()
                    }
                  >
                    <span className="profile-tile">
                      <ProfileAvatar profile={profile} />
                      {manage && <Pencil size={20} className="profile-edit-mark" />}
                    </span>
                    <span>{profile.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="profile-choice"
                  data-hover-sound
                  disabled={busy || selectingProfile}
                  onClick={() => edit('new')}
                >
                  <span className="profile-tile profile-add">
                    <Plus size={36} />
                  </span>
                  <span>{tr('profileGate.adicionarPerfil')}</span>
                </button>
              </div>
              {profiles.length > 0 && (
                <Button
                  variant="outline"
                  data-hover-sound
                  disabled={busy || selectingProfile}
                  onClick={() => setManage(!manage)}
                >
                  {manage ? tr('ui.concluir') : tr('profileGate.gerenciarPerfis')}
                </Button>
              )}
            </>
          )}
          {error && loaded && !editing && (
            <p className="setting-feedback error" role="alert">
              {error}
            </p>
          )}
        </section>
        {editing && (
          <Modal
            title={
              confirmDelete
                ? tr('profileGate.excluirPerfil')
                : editing === 'new'
                  ? tr('profileGate.adicionarPerfil')
                  : tr('profileGate.editarPerfil')
            }
            busy={busy}
            attention={confirmDelete}
            onClose={() => setEditing(null)}
          >
            {confirmDelete && editing !== 'new' ? (
              <>
                <p>
                  {tr('profileGate.excluirOPerfil')} <strong>{editing.name}</strong>?
                </p>
                <p className="setting-description">
                  {tr('profileGate.asTarefasTagsStatusHistorico')}
                </p>
                <p className="setting-description">
                  {tr('profileGate.aExclusaoEPermanenteCancele')}
                </p>
                {error && (
                  <p className="setting-feedback error" role="alert">
                    {error}
                  </p>
                )}
                <div className="profile-actions">
                  <Button
                    data-sound="back"
                    disabled={busy}
                    onClick={() => {
                      setConfirmDelete(false)
                      setError('')
                    }}
                  >
                    {tr('texts.cancelar')}
                  </Button>
                  <Button
                    variant="destructive"
                    data-sound="delete"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await apiData.profiles.delete(editing.id)

                        setEditing(null)
                        setConfirmDelete(false)
                        setManage(false)
                        await load()
                      })
                    }
                  >
                    <Trash2 size={16} />
                    {busy ? tr('profileGate.excluindo') : tr('profileGate.excluirDefinitivamente')}
                  </Button>
                </div>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(async () => {
                    await apiData.profiles.save(
                      { name, avatar },
                      editing === 'new' ? undefined : editing.id
                    )
                    await load()
                    setEditing(null)
                  })
                }}
              >
                <fieldset disabled={busy} className="profile-form">
                  <legend className="sr-only">{tr('profileGate.dadosDoPerfil')}</legend>
                  <div className="profile-photo-editor">
                    <span className="profile-tile profile-photo-preview">
                      <ProfileAvatar profile={{ name, avatar }} />
                    </span>
                    <div className="profile-photo-details">
                      <span className="preference-label">{tr('profileGate.fotoDoPerfil')}</span>
                      <p className="setting-description">{tr('profileGate.pngJpegOuWebpAte')}</p>
                      <div className="profile-photo-actions">
                        <label className="ui-button ui-button-secondary profile-file">
                          {tr('profileGate.importarFoto')}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (!file) return
                              if (
                                file.size > MAX_PROFILE_AVATAR_SIZE_BYTES ||
                                !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
                              ) {
                                setError(
                                  tr('profileController.escolhaUmaFotoPngJpeg', {
                                    MAX_PROFILE_AVATAR_SIZE_MB
                                  })
                                )
                                return
                              }
                              const reader = new FileReader()
                              reader.onload = () => {
                                setAvatar(String(reader.result))
                                setError('')
                              }
                              reader.onerror = () => setError(tr('profileGate.naoFoiPossivelLerA'))
                              reader.readAsDataURL(file)
                            }}
                          />
                        </label>
                        {avatar && (
                          <Button type="button" variant="ghost" onClick={() => setAvatar(null)}>
                            {tr('profileGate.removerFoto')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="profile-form-field">
                    <span className="preference-label" id="default-avatars-label">
                      {tr('profileGate.ouEscolhaUmAvatar')}
                    </span>
                    <div
                      className="profile-avatar-options"
                      role="group"
                      aria-labelledby="default-avatars-label"
                    >
                      {defaultAvatars.map((option) => (
                        <Button
                          key={option.name}
                          type="button"
                          variant="ghost"
                          className={`profile-avatar-option${avatar === option.src ? ' selected' : ''}`}
                          aria-label={tr('profileGate.usarFoto', { name: option.name })}
                          aria-pressed={avatar === option.src}
                          title={option.name}
                          onClick={() => {
                            setAvatar(option.src)
                            setError('')
                          }}
                        >
                          <img src={option.src} alt="" />
                        </Button>
                      ))}
                    </div>
                  </div>
                  {editing !== 'new' && profileDatabasePath && (
                    <p className="setting-description profile-database-path">
                      {tr('profileGate.bancoDeDadosDestePerfil')} <code>{profileDatabasePath}</code>
                    </p>
                  )}
                  {import.meta.env.DEV && editing !== 'new' && (
                    <section
                      className="profile-task-cleanup"
                      aria-labelledby="profile-task-cleanup-title"
                    >
                      <div>
                        <span className="preference-label" id="profile-task-cleanup-title">
                          {tr('profileGate.ferramentasDeDesenvolvimento')}
                        </span>
                        <p className="setting-description">
                          {tr('profileGate.apagueTodasAsTarefasE')}
                        </p>
                      </div>
                      {confirmDeleteTasks ? (
                        <>
                          <p className="setting-feedback error" role="alert">
                            {tr('profileGate.estaAcaoApagaPermanentementeTodas')}
                          </p>
                          <div className="profile-actions">
                            <Button
                              data-sound="back"
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteTasks(false)}
                            >
                              {tr('taskBoard.voltar')}
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              data-sound="delete"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const count = await apiData.profiles.deleteAllTasks(editing.id)
                                  setConfirmDeleteTasks(false)
                                  setDeletedTasksMessage(
                                    tr('profileGate.tarefaSExcluidaSIncluindo', { count })
                                  )
                                })
                              }
                            >
                              <Trash2 size={16} />
                              {busy
                                ? tr('profileGate.excluindo')
                                : tr('profileGate.excluirTodasAsTarefas')}
                            </Button>
                          </div>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeleteTasks(true)
                            setDeletedTasksMessage('')
                            setError('')
                          }}
                        >
                          <Trash2 size={16} />
                          {tr('profileGate.excluirTodasAsTarefas')}
                        </Button>
                      )}
                      {deletedTasksMessage && (
                        <p className="setting-feedback" role="status">
                          {deletedTasksMessage}
                        </p>
                      )}
                    </section>
                  )}
                  <div className="profile-form-field">
                    <label htmlFor="profile-name">{tr('profileGate.nome')}</label>
                    <Input
                      id="profile-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={MAX_PROFILE_NAME_LENGTH}
                      required
                      placeholder={tr('profileGate.comoPodemosChamarVoce')}
                    />
                  </div>
                  {editing === 'new' && profiles.length === 0 && (
                    <p className="setting-description">{tr('profileGate.seVoceJaUsavaO')}</p>
                  )}
                  {error && (
                    <p role="alert" className="setting-feedback error">
                      {error}
                    </p>
                  )}
                  <div className="profile-form-footer">
                    {editing !== 'new' && (
                      <Button
                        variant="destructive"
                        type="button"
                        onClick={() => {
                          setConfirmDelete(true)
                          setError('')
                        }}
                      >
                        <Trash2 size={16} />
                        {tr('profileGate.excluirPerfil2')}
                      </Button>
                    )}
                    <div className="profile-form-submit">
                      <Button data-sound="back" type="button" onClick={() => setEditing(null)}>
                        {tr('texts.cancelar')}
                      </Button>
                      <Button
                        variant="primary"
                        type="submit"
                        data-sound="confirm"
                        disabled={!name.trim()}
                      >
                        {busy ? tr('taskBoard.salvando') : tr('profileGate.salvarPerfil')}
                      </Button>
                    </div>
                  </div>
                </fieldset>
              </form>
            )}
          </Modal>
        )}
      </main>
    </>
  )
}
import appIcon from '../../../../../resources/icon.png'
import { tr } from '../../../../shared/i18n'
