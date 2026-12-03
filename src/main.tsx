import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import './index.css'
import './lib/instalar' // escuta o aviso de instalação desde o início

// No tablet, "Instalar app" em /separacao cria um app próprio, que abre direto na tela de separação
if (location.pathname.startsWith('/separacao')) {
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/separacao.webmanifest')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#1b5e20')
  document.title = 'Separação 43'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
