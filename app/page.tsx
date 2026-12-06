'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAppData } from '@/components/app/data'
import { BottomNav, Loading, TABS, type Tab } from '@/components/app/ui'
import { Today } from '@/components/app/screens/today'
import { Coming } from '@/components/app/screens/coming'
import { Onboarding } from '@/components/app/screens/onboarding'
import { OfflineNotice } from '@/components/mentax/offline-notice'
import { useScreenStack, type ScreenChange } from '@/lib/navigation/use-back'
import { dayKey } from '@/lib/dates'
import { prepareDay } from '@/lib/store/db'

interface Route {
  tab: Tab
}
const HOME: Route = { tab: 'today' }
const sameRoute = (a: Route, b: Route) => a.tab === b.tab

/** Entre pestañas, la nueva entra desde su lado (globals.css). Sin View Transitions o con «reducir movimiento», sin animación. */
function animateScreenChange({ from, to }: ScreenChange<Route>, update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }
  if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update()
    return
  }
  document.documentElement.dataset.nav = TABS.indexOf(to.tab) > TABS.indexOf(from.tab) ? 'right' : 'left'
  const transition = doc.startViewTransition(() => flushSync(update))
  transition.ready.catch(() => {})
  transition.finished.catch(() => {})
}

/** El día de hoy; cambia solo si la app sigue abierta pasada la medianoche o al volver a ella. */
function useToday(): string {
  const [today, setToday] = useState(() => dayKey())
  useEffect(() => {
    const check = () => setToday(dayKey())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

export default function Page() {
  const { current: route, navigate } = useScreenStack<Route>(HOME, sameRoute, (update, change) => {
    animateScreenChange(change, () => {
      update()
      window.scrollTo(0, 0)
    })
  })
  const today = useToday()
  const data = useAppData(today)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hasMe = !!data?.me

  // Al abrir el día, Mentax prepara sus propuestas (una vez por día).
  useEffect(() => {
    if (hasMe) void prepareDay(today)
  }, [hasMe, today])

  const notify = useCallback((message: string) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2800)
  }, [])
  const go = useCallback((tab: Tab) => navigate({ tab }), [navigate])

  if (!data) return <main className="app-shell"><div className="phone-frame"><div className="screen"><Loading text="Cargando…" /></div></div></main>
  if (!data.me) return <main className="app-shell"><div className="phone-frame"><Onboarding /></div></main>

  const content = {
    today: <Today data={data} notify={notify} go={go} />,
    night: <Coming title="Reflexión" text="Aquí escribirás cómo te ha ido el día y Mentax te contestará. Llega en la siguiente parte." />,
    goals: <Coming title="Objetivos" text="Tus objetivos a corto, medio y largo plazo. Llega en una de las siguientes partes." />,
    me: <Coming title="Tú" text="Lo que Mentax va aprendiendo de ti y tus repasos de cada semana. Llega en una de las siguientes partes." />,
  }[route.tab]

  return (
    <main className="app-shell">
      <div className="phone-frame">
        <OfflineNotice />
        {content}
        <BottomNav active={route.tab} onPick={go} />
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </main>
  )
}
