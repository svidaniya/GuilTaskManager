import { MAX_TASK_DESCRIPTION_LENGTH } from '../../../../shared/config'
import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Eye, FileCode2, Pencil } from 'lucide-react'
import { Button, Textarea } from '../../components/ui'

export function MarkdownPreview({ value }: { value: string }): React.JSX.Element {
  return (
    <div className="markdown-preview">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          )
        }}
      >
        {value}
      </ReactMarkdown>
    </div>
  )
}

export function MarkdownDescription({
  value,
  onChange
}: {
  value: string
  onChange: (value: string) => void
}): React.JSX.Element {
  const [mode, setMode] = useState<'edit' | 'preview'>('preview')
  return (
    <div className="markdown-description">
      <div className="markdown-mode-switch">
        <span className="markdown-mode-hint">
          <FileCode2 size={14} aria-hidden="true" />
          Esse campo aceita Markdown
        </span>
        <Button
          variant="ghost"
          type="button"
          className="markdown-mode-toggle"
          aria-label={mode === 'preview' ? 'Editar descrição' : 'Visualizar descrição'}
          title={mode === 'preview' ? 'Editar descrição' : 'Visualizar descrição'}
          onClick={() => setMode(mode === 'preview' ? 'edit' : 'preview')}
        >
          {mode === 'preview' ? <Pencil size={15} /> : <Eye size={15} />}
        </Button>
      </div>
      {mode === 'edit' ? (
        <Textarea
          className="markdown-source"
          maxLength={MAX_TASK_DESCRIPTION_LENGTH}
          rows={7}
          placeholder={'Escreva em Markdown...\n\n**negrito**, *itálico* e listas com -'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label="Descrição em Markdown"
        />
      ) : (
        <div className="markdown-preview-pane">
          {value.trim() ? (
            <MarkdownPreview value={value} />
          ) : (
            <p className="markdown-empty">Sem conteúdo para visualizar.</p>
          )}
        </div>
      )}
    </div>
  )
}
