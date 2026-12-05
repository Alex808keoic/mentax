'use client'

import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'

/**
 * Sin conexión, una etiqueta arriba lo dice: el diario, los objetivos y la semana
 * siguen funcionando (viven en el móvil); solo Axis necesita internet.
 * Con conexión no se ve nada.
 */
export function OfflineNotice() {
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  if (online) return null
  return (
    <p className="offline-notice" role="status">
      <WifiOff size={13} aria-hidden />
      Sin conexión · Axis volverá con internet
    </p>
  )
}
