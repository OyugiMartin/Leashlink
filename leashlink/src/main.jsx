if (!window.storage) { window.storage = { async get(key, shared) { const raw = localStorage.getItem(`ll_${key}`); if (raw === null) throw new Error("not found"); return { key, value: raw, shared: !!shared }; }, async set(key, value, shared) { localStorage.setItem(`ll_${key}`, value); return { key, value, shared: !!shared }; }, async delete(key, shared) { localStorage.removeItem(`ll_${key}`); return { key, deleted: true, shared: !!shared }; }, async list(prefix = "", shared) { const keys = Object.keys(localStorage) .filter((k) => k.startsWith(`ll_${prefix}`)) .map((k) => k.slice(3)); return { keys, prefix, shared: !!shared }; }, }; }


import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
