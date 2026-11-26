import { data as apiData } from '../../api/data'
import { useEffect, useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import type { Tag, TagInput } from '../../../../shared/task'
import { Button, ColorPicker, ContentSection, Input } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'

export function TagSettings(): React.JSX.Element {
  const [tags, setTags] = useState<Tag[]>([])
  const [pendingDelete, setPendingDelete] = useState<Tag | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState('#5a9ee8')
  const [error, setError] = useState('')
  useEffect(() => {
    apiData.tags
      .list()
      .then(setTags)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar tags.'))
  }, [])
  async function save(input: TagInput, id?: string): Promise<void> {
    try {
      setTags(await apiData.tags.save(input, id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar a tag.')
    }
  }
  async function remove(tag: Tag): Promise<void> {
    try {
      setTags(await apiData.tags.delete(tag.id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir a tag.')
    }
  }
  return (
    <>
      <ContentSection title="Tags" className="settings-content-section status-settings tag-settings">
        <p className="setting-description">Crie tags reutilizáveis para organizar as tarefas.</p>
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
              iconOnly
              aria-label={`Excluir tag ${tag.name}`}
              title="Excluir tag"
              onClick={() => setPendingDelete(tag)}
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
      </ContentSection>
      {pendingDelete && (
        <ConfirmationDialog
          title="Excluir tag?"
          message={`Excluir a tag “${pendingDelete.name}”? Ela será removida das tarefas associadas.`}
          confirmLabel="Excluir tag"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const tag = pendingDelete
            setPendingDelete(null)
            void remove(tag)
          }}
        />
      )}
    </>
  )
}
