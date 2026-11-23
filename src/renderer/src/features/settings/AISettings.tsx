import { useEffect, useState } from 'react'
import { KeyRound, LoaderCircle, PlugZap, Trash2, Check, Power } from 'lucide-react'
import { Button, ContentSection, Input } from '../../components/ui'
import { Modal } from '../../components/Modal'
import { DEFAULT_AI_MODEL, type AISettings as Settings } from '../../../../shared/ai'

export function AISettings({
  onEnabledChange
}: {
  onEnabledChange?: (enabled: boolean) => void
}): React.JSX.Element {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [key, setKey] = useState('')
  const [model, setModel] = useState(DEFAULT_AI_MODEL)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  useEffect(() => {
    let alive = true
    window.api.ai
      .settings()
      .then((value) => {
        if (alive) {
          setSettings(value)
          setModel(value.model)
          onEnabledChange?.(value.enabled)
        }
      })
      .catch((cause) => {
        if (alive)
          setError(
            cause instanceof Error ? cause.message : 'Não foi possível carregar a integração.'
          )
      })
    return () => {
      alive = false
    }
  }, [onEnabledChange])
  function applySettings(value: Settings): void {
    setSettings(value)
    onEnabledChange?.(value.enabled)
  }
  const changed = !!key.trim() || model.trim() !== settings?.model
  async function run(action: () => Promise<void>, progress = 'Processando…'): Promise<void> {
    setBusy(true)
    setError('')
    setMessage(progress)
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível configurar a IA.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ContentSection title="Assistente GuiL · Experimental" className="settings-content-section">
      <p className="setting-description">
        Consulte, cadastre e edite tarefas em linguagem natural. A exclusão fica com você no
        aplicativo. Ao usar o chat, suas mensagens e as tarefas consultadas são enviadas à OpenAI. O
        restante do app continua funcionando offline.
      </p>
      <p className="setting-description">
        Use uma chave da API da OpenAI. O uso pode consumir créditos da sua conta de API.{' '}
        <a
          className="ai-api-link"
          href="https://platform.openai.com/api-keys"
          target="_blank"
          rel="noreferrer"
        >
          Criar uma API key
        </a>
        .
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            const value = await window.api.ai.save({
              model,
              ...(key.trim() ? { apiKey: key.trim() } : {})
            })
            applySettings(value)
            setKey('')
            setModel(value.model)
            setMessage('Conexão validada. Assistente GuiL ativado neste perfil.')
          }, 'Validando a chave e a conexão com a OpenAI…')
        }}
      >
        <fieldset className="ai-settings-form" disabled={busy || !settings} aria-busy={busy}>
          <legend className="sr-only">Integração experimental com a OpenAI</legend>
          {settings && (
            <div
              className={`ai-assistant-status${settings.enabled ? ' enabled' : ''}`}
              role="status"
            >
              {settings.enabled ? <Check size={16} /> : <Power size={16} />}
              <div>
                <strong>{settings.enabled ? 'Assistente ativado' : 'Assistente desativado'}</strong>
                <p className="setting-description">
                  {settings.enabled
                    ? 'Disponível na aba Assistente GuiL.'
                    : settings.configured
                      ? 'Sua chave está salva. Ative para voltar a usar o assistente.'
                      : 'Forneça sua chave e ative para validar a conexão.'}
                </p>
              </div>
            </div>
          )}
          <div className="profile-form-field">
            <label htmlFor="ai-api-key">API key da OpenAI</label>
            <Input
              id="ai-api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={
                settings?.configured
                  ? 'Uma chave já está salva. Preencha para substituí-la.'
                  : 'sk-…'
              }
              maxLength={512}
            />
            <p className="setting-description">
              <KeyRound size={14} /> A chave fica protegida pelo sistema operacional e não é
              incluída nos backups.
            </p>
          </div>
          <div className="profile-form-field">
            <label htmlFor="ai-model">Modelo</label>
            <Input
              id="ai-model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              maxLength={100}
              placeholder={DEFAULT_AI_MODEL}
              spellCheck={false}
            />
            <p className="setting-description">
              Use um modelo com suporte a ferramentas na Responses API, disponível na sua conta.
            </p>
          </div>
          <div className="profile-actions">
            {(!settings?.enabled || changed) && (
              <Button
                type="submit"
                variant="primary"
                data-sound="confirm"
                disabled={
                  !model.trim() ||
                  (!key.trim() && !settings?.configured) ||
                  !settings?.secureStorageAvailable
                }
              >
                <PlugZap size={16} />
                {settings?.enabled ? 'Validar alterações' : 'Ativar assistente GuiL'}
              </Button>
            )}
            {settings?.enabled && (
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    applySettings(await window.api.ai.deactivate())
                    setMessage('Assistente GuiL desativado. Sua chave foi mantida neste perfil.')
                  })
                }
              >
                <Power size={16} />
                Desativar assistente
              </Button>
            )}
            {settings?.configured && (
              <Button type="button" variant="ghost" onClick={() => setConfirmRemove(true)}>
                <Trash2 size={16} />
                Remover chave
              </Button>
            )}
          </div>
        </fieldset>
      </form>
      {settings && !settings.secureStorageAvailable && (
        <p className="setting-feedback error" role="alert">
          O armazenamento seguro do sistema está indisponível. Não é possível salvar ou usar a chave
          neste momento.
        </p>
      )}
      <p
        className={`setting-feedback${error ? ' error' : ''}`}
        role={error ? 'alert' : 'status'}
        aria-live="polite"
      >
        {busy && <LoaderCircle size={15} className="backup-spinner" />}
        {error ||
          message ||
          (!settings
            ? 'Carregando integração…'
            : settings.configured
              ? 'Chave salva neste perfil.'
              : 'Nenhuma chave configurada.')}
      </p>
      {error && !settings && (
        <Button
          onClick={() =>
            void run(async () => {
              const value = await window.api.ai.settings()
              applySettings(value)
              setModel(value.model)
            })
          }
        >
          Tentar novamente
        </Button>
      )}
      {confirmRemove && (
        <Modal
          title="Remover a chave da API?"
          busy={busy}
          attention
          onClose={() => setConfirmRemove(false)}
        >
          <p>A integração será desativada neste perfil. Suas tarefas serão mantidas.</p>
          {error && (
            <p role="alert" className="setting-feedback error">
              {error}
            </p>
          )}
          <div className="profile-actions">
            <Button disabled={busy} onClick={() => setConfirmRemove(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              data-sound="delete"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  applySettings(await window.api.ai.removeKey())
                  setModel(DEFAULT_AI_MODEL)
                  setKey('')
                  setConfirmRemove(false)
                  setMessage('Chave removida e integração desativada.')
                })
              }
            >
              Remover chave
            </Button>
          </div>
        </Modal>
      )}
    </ContentSection>
  )
}
