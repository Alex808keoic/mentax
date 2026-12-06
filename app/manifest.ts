import type { MetadataRoute } from 'next'

/** Manifiesto web: icono y nombre al instalar Mentax en la pantalla de inicio. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Mentax',
    short_name: 'Mentax',
    description: 'Tu rutina, tu reflexión de cada noche y tus objetivos.',
    lang: 'es',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
