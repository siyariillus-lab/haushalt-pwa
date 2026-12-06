import { createRoot } from 'react-dom/client'
import App from './App'
import { setupPWA } from './lib/pwa'
import './index.css'

createRoot(document.getElementById('root')!).render(<App />)
setupPWA()
