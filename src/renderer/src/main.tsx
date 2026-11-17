import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ProfileGate } from './features/profiles/ProfileGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProfileGate />
  </StrictMode>
)
