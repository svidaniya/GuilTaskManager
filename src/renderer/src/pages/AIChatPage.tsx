import { useEffect, useRef, useState } from 'react'
import { Bot, Check, LoaderCircle, Mic, Send, Settings2, Square, UserRound, Plus } from 'lucide-react'
import { Button, Textarea } from '../components/ui'
import type { AIChatState, AISettings } from '../../../shared/ai'

export function AIChatPage({ onOpenSettings }: { onOpenSettings: () => void }): React.JSX.Element {
  const [settings, setSettings] = useState<AISettings | null>(null)
  const [chat, setChat] = useState<AIChatState>({ messages: [], busy: false })
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  const busyRef = useRef(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const ready = settings?.enabled && settings.configured && settings.secureStorageAvailable
  const busy = sending || chat.busy || transcribing
  const interactionBusy = busy || recording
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
    if (busyRef.current || busy || recording || !ready || !text.trim()) return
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
  async function startRecording(): Promise<void> {
    if (busy || recording || !ready) return
    setError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('A gravação de áudio não está disponível neste dispositivo.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type)
      )
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      streamRef.current = stream
      recorderRef.current = recorder
      audioChunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size) audioChunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        recorderRef.current = null
        setRecording(false)
        if (!alive.current) return
        const audio = new Blob(audioChunksRef.current, { type: recorder.mimeType })
        audioChunksRef.current = []
        if (!audio.size) {
          setError('A gravação ficou vazia. Tente gravar novamente.')
          return
        }
        if (audio.size > 24 * 1024 * 1024) {
          setError('A gravação excede o limite de 24 MB. Faça uma gravação mais curta.')
          return
        }
        void (async () => {
          setTranscribing(true)
          setError('')
          try {
            const bytes = new Uint8Array(await audio.arrayBuffer())
            let binary = ''
            const chunkSize = 0x8000
            for (let offset = 0; offset < bytes.length; offset += chunkSize) {
              binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
            }
            const text = await window.api.ai.transcribe(btoa(binary), audio.type)
            if (alive.current) await send(text)
          } catch (cause) {
            if (alive.current)
              setError(cause instanceof Error ? cause.message : 'Não foi possível transcrever o áudio.')
          } finally {
            if (alive.current) setTranscribing(false)
          }
        })()
      }
      recorder.onerror = () => {
        if (alive.current) setError('A gravação de áudio foi interrompida.')
      }
      recorder.start()
      setRecording(true)
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setError(
        cause instanceof Error && cause.name === 'NotAllowedError'
          ? 'A permissão para usar o microfone foi negada. Verifique as permissões do sistema.'
          : cause instanceof Error
            ? cause.message
            : 'Não foi possível iniciar a gravação de áudio.'
      )
    }
  }
  useEffect(
    () => () => {
      recorderRef.current?.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
    },
    []
  )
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
            data-sound="delete"
            disabled={interactionBusy || !chat.messages.length}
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
            iconOnly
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
                  disabled={!ready || interactionBusy}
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
          disabled={loading || !ready || interactionBusy}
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
          <span role={recording || transcribing ? 'status' : undefined}>
            {recording
              ? 'Gravando áudio…'
              : transcribing
                ? 'Transcrevendo áudio…'
                : 'Enter para enviar · Shift + Enter para nova linha'}
          </span>
          <div className="ai-chat-composer-actions">
            {recording ? (
              <Button
                type="button"
                variant="destructive"
                aria-label="Parar gravação e enviar áudio"
                onClick={() => recorderRef.current?.stop()}
              >
                <Square size={14} />
                Parar e enviar
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                aria-label="Gravar mensagem de áudio"
                title="Gravar mensagem de áudio"
                disabled={loading || !ready || interactionBusy}
                onClick={() => void startRecording()}
              >
                <Mic size={15} />
                Áudio
              </Button>
            )}
            {busy ? (
              <Button
                type="button"
                data-sound="cancel"
                onClick={() => void action(() => window.api.ai.cancel())}
              >
                <Square size={14} />
                Interromper
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                disabled={loading || !ready || recording || !draft.trim()}
              >
                <Send size={16} />
                Enviar
              </Button>
            )}
          </div>
        </div>
      </form>
      <p className="ai-chat-disclosure">
        A IA pode errar. Confira os dados das tarefas criadas ou alteradas. As mensagens e tarefas
        consultadas são enviadas à OpenAI. Ao gravar áudio, a gravação também é enviada para
        transcrição antes do envio da mensagem; a conversa fica disponível apenas nesta sessão do
        app.
      </p>
    </section>
  )
}
