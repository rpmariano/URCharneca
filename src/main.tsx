import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { startAppUpdates } from './lib/appUpdate'

// Procura uma versão nova ao abrir, ao voltar à app e de hora a hora; aplica-a ao mudar de página
startAppUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
