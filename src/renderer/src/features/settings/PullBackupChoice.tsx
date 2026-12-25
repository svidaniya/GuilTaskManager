import { Checkbox } from '../../components/ui'
import { tr } from '../../../../shared/i18n'

export function PullBackupChoice({
  checked,
  disabled,
  onChange
}: {
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}): React.JSX.Element {
  return (
    <div className="pull-backup-choice">
      <Checkbox checked={checked} disabled={disabled} onChange={onChange}>
        {tr('pullBackupChoice.fazerBackupDosDadosAtuais')}
      </Checkbox>
      <p className="setting-description">{tr('pullBackupChoice.seVoceSeArrependerVolte')}</p>
    </div>
  )
}
