import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Button, ContentSection } from '../../components/ui'
import { FeatureUnavailable } from '../../components/FeatureUnavailable'

export function LegacyFeatureSettings(): React.JSX.Element {
  const [showBackupNotice, setShowBackupNotice] = useState(false)
  const [showAssistantNotice, setShowAssistantNotice] = useState(false)
  return (
    <>
      <ContentSection title="Backup e recuperação" className="settings-content-section">
        <div className="profile-actions">
          <Button variant="primary" onClick={() => setShowBackupNotice(true)}>
            <Download size={16} />
            Exportar backup
          </Button>
          <Button variant="outline" onClick={() => setShowBackupNotice(true)}>
            <Upload size={16} />
            Importar backup
          </Button>
        </div>
        {showBackupNotice && <FeatureUnavailable />}
      </ContentSection>
      <ContentSection title="Assistente GuiL · Experimental" className="settings-content-section">
        <Button onClick={() => setShowAssistantNotice(true)}>Ativar assistente GuiL</Button>
        {showAssistantNotice && <FeatureUnavailable />}
      </ContentSection>
    </>
  )
}
