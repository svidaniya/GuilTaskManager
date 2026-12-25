import './assets/main.css'
import './services/language'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ProfileGate } from './features/profiles/ProfileGate'
import { mountTitleBar } from './components/TitleBar'
import { installTooltips } from './components/tooltip'

mountTitleBar()
installTooltips()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProfileGate />
  </StrictMode>
)
