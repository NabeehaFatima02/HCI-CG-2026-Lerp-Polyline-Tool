import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import LerpTool from './LerpTool.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LerpTool />
  </StrictMode>,
)
