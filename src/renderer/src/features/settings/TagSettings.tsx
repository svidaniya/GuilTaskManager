import { useEffect, useState } from 'react'
import { CirclePlus, Tag as TagIcon, Trash2 } from 'lucide-react'
import type { Tag, TagInput } from '../../../../shared/task'
import { Button, ColorPicker, Input } from '../../components/ui'

export function TagSettings(): React.JSX.Element {
  const [tags, setTags] = useState<Tag[]>([])
  const [name, setName] = useState('')
  const [color, setColor] = useState('#5a9ee8')
  const [error, setError] = useState('')
  useEffect(() => {
    window.api.tags
      .list()
      .then(setTags)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar tags.'))
  }, [])
  async function save(input: TagInput, id?: string): Promise<void> {
    try {
      setTags(await window.api.tags.save(input, id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar a tag.')
    }
  }
  async function remove(tag: Tag): Promise<void> {
    if (!window.confirm(`Excluir a tag “${tag.name}”? Ela será removida das tarefas associadas.`))
      return
    try {
      setTags(await window.api.tags.delete(tag.id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir a tag.')
    }
  }
  return (
    <div className="settings-card status-settings tag-settings">
      <div className="setting-heading">
        <div className="setting-icon">
          <TagIcon size={17} />
        </div>
        <div>
          <h2>Tags</h2>
          <p>Crie tags reutilizáveis para organizar as tarefas.</p>
        </div>
      </div>
      {tags.map((tag) => (
        <div className="status-setting-row" key={tag.id}>
          <Input
            aria-label={`Nome da tag ${tag.name}`}
            maxLength={40}
            defaultValue={tag.name}
            onBlur={(e) => {
              if (e.target.value.trim() !== tag.name)
                void save({ name: e.target.value.trim(), color: tag.color }, tag.id)
            }}
          />
          <ColorPicker
            label={`Cor da tag ${tag.name}`}
            value={tag.color}
            onChange={(color) => void save({ name: tag.name, color }, tag.id)}
          />
          <Button
            variant="destructive"
            className="settings-icon-button"
            type="button"
            aria-label={`Excluir tag ${tag.name}`}
            title="Excluir tag"
            onClick={() => void remove(tag)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <form
        className="status-create-row"
        onSubmit={(e) => {
          e.preventDefault()
          void save({ name, color }).then(() => setName(''))
        }}
      >
        <Input
          aria-label="Nome da nova tag"
          placeholder="Nova tag"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <ColorPicker label="Cor da nova tag" value={color} onChange={setColor} />
        <Button variant="primary" className="settings-add-button" type="submit">
          <CirclePlus size={14} /> Adicionar
        </Button>
      </form>
      {error && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
