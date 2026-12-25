import { data as apiData } from '../../api/data'
import { useEffect, useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import type { Tag, TagInput } from '../../../../shared/task'
import { Button, ColorPicker, ContentSection, Input } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { tr } from '../../../../shared/i18n'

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
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : tr('tagSettings.falhaAoCarregarTags'))
      )
  }, [])
  async function save(input: TagInput, id?: string): Promise<void> {
    try {
      setTags(await apiData.tags.save(input, id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('tagSettings.naoFoiPossivelSalvarA'))
    }
  }
  async function remove(tag: Tag): Promise<void> {
    try {
      setTags(await apiData.tags.delete(tag.id))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('tagSettings.naoFoiPossivelExcluirA'))
    }
  }
  return (
    <>
      <ContentSection
        title="Tags"
        className="settings-content-section status-settings tag-settings"
      >
        <p className="setting-description">
          {tr('tagSettings.crieTagsReutilizaveisParaOrganizar')}
        </p>
        {tags.map((tag) => (
          <div className="status-setting-row" key={tag.id}>
            <Input
              aria-label={tr('tagSettings.nomeDaTag', { name: tag.name })}
              maxLength={40}
              defaultValue={tag.name}
              onBlur={(e) => {
                if (e.target.value.trim() !== tag.name)
                  void save({ name: e.target.value.trim(), color: tag.color }, tag.id)
              }}
            />
            <ColorPicker
              label={tr('tagSettings.corDaTag', { name: tag.name })}
              value={tag.color}
              onChange={(color) => void save({ name: tag.name, color }, tag.id)}
            />
            <Button
              variant="destructive"
              className="settings-icon-button"
              type="button"
              iconOnly
              aria-label={tr('tagSettings.excluirTag', { name: tag.name })}
              title={tr('tagSettings.excluirTag2')}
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
            aria-label={tr('tagSettings.nomeDaNovaTag')}
            placeholder={tr('tagSettings.novaTag')}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <ColorPicker label={tr('tagSettings.corDaNovaTag')} value={color} onChange={setColor} />
          <Button variant="primary" className="settings-add-button" type="submit">
            <CirclePlus size={14} /> {tr('statusSettings.adicionar')}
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
          title={tr('tagSettings.excluirTag3')}
          message={tr('tagSettings.excluirATagElaSera', { name: pendingDelete.name })}
          confirmLabel={tr('tagSettings.excluirTag2')}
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
