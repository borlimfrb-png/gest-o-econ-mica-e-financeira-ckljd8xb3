/* Main entry point for the application - renders the root React component */
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './main.css'

// Recuperação de chunk obsoleto: após um novo deploy, o index.html já aberto no
// browser ainda referencia hashes antigos (ex.: Dashboard-CXlQ4FwM.js). Quando o
// import dinâmico da rota falha, o Vite dispara "vite:preloadError" — recarregamos
// a página UMA vez para buscar o index.html novo com os chunks atuais. A flag em
// sessionStorage evita loop de reload quando o chunk realmente não existe.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  const chave = 'preload-reload'
  const jaRecarregou = sessionStorage.getItem(chave)
  if (!jaRecarregou) {
    sessionStorage.setItem(chave, Date.now().toString())
    window.location.reload()
  }
})

// @skip-protected: Do not remove. Required for React rendering.
createRoot(document.getElementById('root')!).render(<App />)
