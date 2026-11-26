import { useState } from 'react'
import { Button, ContentSection } from '../../components/ui'
import { FeatureUnavailable } from '../../components/FeatureUnavailable'

export function LegacyFeatureSettings(): React.JSX.Element {
  const [showAssistantNotice, setShowAssistantNotice] = useState(false)
  return (
    <ContentSection title="Assistente GuiL · Experimental" className="settings-content-section">
      <Button onClick={() => setShowAssistantNotice(true)}>Ativar assistente GuiL</Button>
      {showAssistantNotice && <FeatureUnavailable />}
    </ContentSection>
  )
}
