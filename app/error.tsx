'use client' // Los límites de error tienen que ser componentes de cliente.

/**
 * Si una pantalla falla (un dato roto, un error inesperado), en vez de «This page couldn't load» se ve esto:
 * reintentar y, por si acaso, descargar tus datos. Nada se borra (auditoría 2026-12, D-1).
 */
import { useEffect } from 'react'
import { dayKey } from '@/lib/dates'
import { downloadText, exportAll } from '@/lib/store/legacy'

export default function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error('[mentax] error en pantalla', error)
  }, [error])

  const download = async () => {
    try {
      downloadText(`mentax-${dayKey()}.json`, await exportAll())
    } catch {
      // Si ni siquiera se puede leer la base, no hay nada que descargar.
    }
  }

  return (
    <main className="screen" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1>Algo ha fallado en esta pantalla</h1>
      <p>Tus datos siguen guardados en este móvil. Prueba otra vez; si vuelve a pasar, descarga una copia por si acaso.</p>
      <button type="button" className="btn-primary" onClick={() => retry()}>Reintentar</button>
      <button type="button" className="btn-secondary" onClick={() => void download()}>Descargar mis datos</button>
      <p className="help-hint">Si lo estás pasando mal, el <a href="tel:024">024</a> te atiende gratis a cualquier hora.</p>
    </main>
  )
}
