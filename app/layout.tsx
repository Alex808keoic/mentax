import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { EcosystemProvider } from '@/components/mentax/ecosystem'
import { ServiceWorkerRegistrar } from '@/components/service-worker'
import { THEME_BOOT } from '@/lib/theme'
import './globals.css'
import './timebox.css'
import './calendar.css'
import './journal.css'
import './desk.css'
import './mobile.css'

// Plus Jakarta Sans: la fuente de la familia AXIS, la misma que Finax y Axthletics.
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' })

export const metadata: Metadata = {
  title: 'Mentax',
  description: 'Tu rutina, tu reflexión de cada noche y tus objetivos.',
  applicationName: 'Mentax',
  // Al añadirla a la pantalla de inicio del iPhone se abre como app, con este nombre.
  appleWebApp: { capable: true, title: 'Mentax', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/favicon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: { url: '/apple-icon.png', sizes: '180x180' },
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  // Claro de serie; si eliges oscuro, la app lo cambia al abrir (lib/theme.ts).
  themeColor: '#f1f5f6',
  width: 'device-width',
  initialScale: 1,
  // La app llega hasta el borde y ella misma aparta el contenido del notch y de la barra de gestos (mobile.css).
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={jakarta.variable} suppressHydrationWarning>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <EcosystemProvider>{children}</EcosystemProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  )
}
