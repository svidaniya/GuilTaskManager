import { useState } from 'react'
import { Button, ContentSection } from '../../components/ui'
import { FeatureUnavailable } from '../../components/FeatureUnavailable'
import { tr } from '../../../../shared/i18n'

export function LegacyFeatureSettings(): React.JSX.Element {
  const [showAssistantNotice, setShowAssistantNotice] = useState(false)
  return (
    <ContentSection
      title={tr('legacyFeatureSettings.assistenteGuilExperimental')}
      className="settings-content-section"
    >
      <Button onClick={() => setShowAssistantNotice(true)}>
        {tr('legacyFeatureSettings.ativarAssistenteGuil')}
      </Button>
      {showAssistantNotice && <FeatureUnavailable />}
    </ContentSection>
  )
}
