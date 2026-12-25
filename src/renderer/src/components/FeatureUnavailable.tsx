import { tr } from '../../../shared/i18n'
export function FeatureUnavailable(): React.JSX.Element {
  return (
    <p className="setting-feedback" role="status">
      {tr('featureUnavailable.funcionalidadeIndisponivel')}
    </p>
  )
}
