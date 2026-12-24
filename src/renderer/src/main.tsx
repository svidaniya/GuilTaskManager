import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ProfileGate } from './features/profiles/ProfileGate'
import { mountTitleBar } from './components/TitleBar'

mountTitleBar()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProfileGate />
  </StrictMode>
)
