import { useEffect, useRef, useState } from 'react'
import { Bot, Check, LoaderCircle, Send, Settings2, Square, UserRound, Plus } from 'lucide-react'
import { Button, Textarea } from '../components/ui'
import type { AIChatState, AISettings } from '../../../shared/ai'

export function AIChatPage({ onOpenSettings }: { onOpenSettings: () => void }): React.JSX.Element {
  const [settings, setSettings] = useState<AISettings | null>(null)
  const [chat, setChat] = useState<AIChatState>({ messages: [], busy: false })
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  const busyRef = useRef(false)
  const ready = settings?.enabled && settings.configured && settings.secureStorageAvailable
  const busy = sending || chat.busy
  useEffect(() => {
    alive.current = true
    Promise.all([window.api.ai.settings(), window.api.ai.chat()])
      .then(([config, state]) => {
        if (alive.current) {
          setSettings(config)
          setChat(state)
          setLoading(false)
        }
      })
      .catch((cause) => {
        if (alive.current) {
          setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o chat.')
          setLoading(false)
        }
      })
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!chat.busy || sending) return
    const interval = window.setInterval(() => {
      window.api.ai
        .chat()
        .then((state) => {
          if (alive.current) setChat(state)
        })
        .catch(() => undefined)
    }, 750)
    return () => window.clearInterval(interval)
  }, [chat.busy, sending])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [chat.messages.length, busy])
  async function send(text: string): Promise<void> {
    if (busyRef.current || busy || !ready || !text.trim()) return
    busyRef.current = true
    setSending(true)
    setError('')
    setDraft('')
    setChat((state) => ({
      messages: [...state.messages, { id: 'pending-user', role: 'user', content: text.trim() }],
      busy: true
    }))
    try {
      const state = await window.api.ai.send(text.trim())
      if (alive.current) setChat(state)
    } catch (cause) {
      if (alive.current) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a mensagem.')
        setDraft(text)
        try {
          const state = await window.api.ai.chat()
          if (alive.current) setChat(state)
        } catch {
          setChat((state) => ({
            messages: state.messages.filter((message) => message.id !== 'pending-user'),
            busy: false
          }))
        }
      }
    } finally {
      busyRef.current = false
      if (alive.current) setSending(false)
    }
  }
  async function action(operation: () => Promise<unknown>): Promise<void> {
    setError('')
    try {
      await operation()
    } catch (cause) {
      if (alive.current)
        setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a ação.')
    }
  }
  return (
    <section className="page-section ai-chat-page" aria-labelledby="page-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Experimental</p>
          <h1 id="page-title">Assistente GuiL</h1>
          <p className="page-description">
            Consulte, cadastre e atualize suas tarefas por mensagem.
          </p>
        </div>
        <div className="ai-chat-heading-actions">
          <Button
            disabled={busy || !chat.messages.length}
            onClick={() =>
              void action(async () => {
                const state = await window.api.ai.clear()
                if (alive.current) setChat(state)
              })
            }
          >
            <Plus size={16} />
            Nova conversa
          </Button>
          <Button
            variant="ghost"
            aria-label="Configurar IA"
            title="Configurar IA"
            onClick={onOpenSettings}
          >
            <Settings2 size={17} />
          </Button>
        </div>
      </div>
      {!loading && !ready && (
        <div className="ai-chat-notice">
          <Bot size={20} />
          <div>
            <strong>Conecte sua conta da OpenAI</strong>
            <p className="setting-description">
              Configure uma API key e clique em Ativar assistente GuiL nas configurações deste
              perfil.
            </p>
          </div>
          <Button variant="primary" onClick={onOpenSettings}>
            Configurar IA
          </Button>
        </div>
      )}
      <div
        className="ai-chat-log"
        role="log"
        aria-label="Conversa com a IA"
        aria-live="polite"
        aria-busy={busy}
      >
        {loading ? (
          <p role="status" className="setting-description">
            Carregando conversa…
          </p>
        ) : !chat.messages.length ? (
          <div className="ai-chat-empty">
            <span className="ai-chat-symbol">
              <Bot size={28} />
            </span>
            <h2>Como posso ajudar a organizar seu dia?</h2>
            <p className="setting-description">
              Posso consultar, cadastrar e editar tarefas, incluindo datas, status, tags e
              descrições.
            </p>
            <div className="ai-chat-suggestions">
              {[
                'Quais são minhas atividades para hoje?',
                'O que tenho para amanhã?',
                'Amanhã tenho que fazer uma atividade da escola, com prazo até segunda.'
              ].map((text) => (
                <Button
                  key={text}
                  variant="outline"
                  disabled={!ready || busy}
                  onClick={() => setDraft(text)}
                >
                  {text}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          chat.messages.map((message) => (
            <article
              key={message.id}
              className={`ai-message ai-message-${message.role}${message.error ? ' ai-message-error' : ''}`}
            >
              <span className="ai-message-avatar" aria-hidden="true">
                {message.role === 'assistant' ? <Bot size={18} /> : <UserRound size={18} />}
              </span>
              <div className="ai-message-body">
                <span className="ai-message-label">
                  {message.role === 'assistant' ? 'Assistente GuiL' : 'Você'}
                </span>
                <p className="ai-message-text">{message.content}</p>
                {[
                  { tasks: message.createdTasks, label: 'Tarefa cadastrada' },
                  { tasks: message.updatedTasks, label: 'Tarefa atualizada' }
                ]
                  .filter((group) => group.tasks?.length)
                  .map((group) => (
                    <div className="ai-created-tasks" key={group.label}>
                      {group.tasks!.map((task) => (
                        <div className="ai-created-task" key={task.id}>
                          <Check size={16} />
                          <div>
                            <strong>{task.title}</strong>
                            <span>
                              {group.label}
                              {task.changedFields?.length
                                ? ` · ${task.changedFields.join(', ')}`
                                : ''}
                              {task.status ? ` · Status: ${task.status}` : ''}
                              {task.startAt
                                ? ` · Início: ${new Date(task.startAt).toLocaleString('pt-BR')}`
                                : ''}
                              {task.dueAt
                                ? ` · Prazo: ${new Date(task.dueAt).toLocaleString('pt-BR')}`
                                : ''}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            </article>
          ))
        )}
        {busy && (
          <p className="ai-thinking" role="status">
            <LoaderCircle size={16} className="backup-spinner" />
            Consultando a IA e suas tarefas…
          </p>
        )}
        <div ref={end} />
      </div>
      {error && (
        <p className="setting-feedback error" role="alert">
          {error}
        </p>
      )}
      <form
        className="ai-chat-composer"
        onSubmit={(e) => {
          e.preventDefault()
          void send(draft)
        }}
      >
        <Textarea
          aria-label="Mensagem para a IA"
          placeholder="Consulte suas tarefas, cadastre uma atividade ou peça uma alteração…"
          value={draft}
          disabled={loading || !ready || busy}
          maxLength={4000}
          rows={3}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(draft)
            }
          }}
        />
        <div className="ai-chat-composer-footer">
          <span>Enter para enviar · Shift + Enter para nova linha</span>
          {busy ? (
            <Button type="button" onClick={() => void action(() => window.api.ai.cancel())}>
              <Square size={14} />
              Interromper
            </Button>
          ) : (
            <Button type="submit" variant="primary" disabled={loading || !ready || !draft.trim()}>
              <Send size={16} />
              Enviar
            </Button>
          )}
        </div>
      </form>
      <p className="ai-chat-disclosure">
        A IA pode errar. Confira os dados das tarefas criadas ou alteradas. As mensagens e tarefas
        consultadas são enviadas à OpenAI; a conversa fica disponível apenas nesta sessão do app.
      </p>
    </section>
  )
}
