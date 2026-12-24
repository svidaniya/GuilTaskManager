import { Checkbox } from '../../components/ui'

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
        Fazer backup dos dados atuais antes do pull?
      </Checkbox>
      <p className="setting-description">
        Se você se arrepender, volte a ele em Configurações &gt; Backup e recuperação &gt; Backups
        automáticos.
      </p>
    </div>
  )
}
