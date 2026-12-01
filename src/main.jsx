import React from 'react'
import { createRoot } from 'react-dom/client'
import { StoreProvider } from './state/store.jsx'
import App from './App.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(<StoreProvider><App /></StoreProvider>)

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
