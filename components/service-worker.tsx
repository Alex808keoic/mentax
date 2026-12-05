'use client'

import { useEffect } from 'react'

/**
 * Registra el service worker (public/sw.js) que permite abrir Mentax sin conexión.
 *
 * No pinta nada. Solo en producción: en desarrollo, una caché por delante del servidor
 * confunde más de lo que ayuda. Si el registro falla, la app funciona igual, solo que
 * necesita conexión para abrirse.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    // Tras la carga, para no competir por la red con la propia app.
    const register = () => {
      void navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          // Lo que esta página ya descargó antes de que existiera el service worker: que lo guarde
          // ya, para que la app se abra sin conexión desde la primera visita.
          const urls = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .filter((name) => name.startsWith(`${location.origin}/_next/static/`))
          registration.active?.postMessage({ type: 'cache-urls', urls })
        })
        .catch(() => {})
    }
    if (document.readyState === 'complete') {
      register()
      return
    }
    window.addEventListener('load', register)
    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
