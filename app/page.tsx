'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAppData } from '@/components/app/data'
import { BottomNav, Loading, TAB_ICON, TAB_LABEL, TABS, tabsFor, type Tab } from '@/components/app/ui'
import { DeskBar } from '@/components/desk/desk-bar'
import { StudyScreen } from '@/components/app/screens/study'
import { StudyAsk } from '@/components/app/study-sheet'
import { CheckinSheet } from '@/components/app/checkin-sheet'
import { nextCheckin } from '@/lib/plan/checkin'
import type { BoxTarget, Objective, TimeBox } from '@/lib/model'
import { colorOf, isStudent, shouldAsk } from '@/lib/plan/study'
import { Today } from '@/components/app/screens/today'
import { NightScreen, PastNight } from '@/components/app/screens/night'
import { GoalsScreen } from '@/components/app/screens/goals'
import { MeScreen } from '@/components/app/screens/me'
import { PastReview, ReviewFlow } from '@/components/app/screens/review'
import { SettingsScreen, type SettingsView } from '@/components/app/screens/settings'
import { Onboarding } from '@/components/app/screens/onboarding'
import { Layer } from '@/components/app/ui'
import { weekTitle } from '@/components/app/format'
import { useEcosystem } from '@/components/mentax/ecosystem'
import { RETURN_TO_PROFILE_KEY } from '@/lib/ecosystem/client'
import { useBackLayer } from '@/lib/navigation/use-back'
import { OfflineNotice } from '@/components/mentax/offline-notice'
import { AccessGate } from '@/components/mentax/access-gate'
import { useScreenStack, type ScreenChange } from '@/lib/navigation/use-back'
import { dayKey } from '@/lib/dates'
import { enablePushups, finishBox, prepareDay, startBox } from '@/lib/store/db'
import { planRows } from '@/lib/plan/dayplan'
import { useBoxAlarm, useScreenOn } from '@/components/app/box-alarm'
import { BoxBar, BoxRunner, BoxSummary } from '@/components/app/box-runner'
import { BoxSheet } from '@/components/app/box-sheet'
import { DayCalendar } from '@/components/app/day-plan'
import { hasPushups } from '@/lib/plan/pushups'
import { refinePlan } from '@/lib/ai/client'

interface Route {
  tab: Tab
}
const HOME: Route = { tab: 'today' }
const sameRoute = (a: Route, b: Route) => a.tab === b.tab

/** Lo que se abre a pantalla completa por encima de las pestañas. */
type LayerState = { kind: 'settings'; view?: SettingsView } | { kind: 'review'; week: string } | { kind: 'night'; date: string } | { kind: 'pastReview'; week: string } | null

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

/** Entrar con Google y tener suscripción (o estar en la lista blanca) antes de abrir nada (D-036 de AXIS). */
export default function Page() {
  return (
    <AccessGate>
      <MentaxApp />
    </AccessGate>
  )
}

function MentaxApp() {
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
  const [layer, setLayer] = useState<LayerState>(null)
  const closeLayer = useCallback(() => setLayer(null), [])
  const eco = useEcosystem()
  // El repaso lleva su propio «atrás» (paso a paso); las demás capas, este.
  useBackLayer(!!layer && layer.kind !== 'review', closeLayer)

  // Al volver de entrar con Google desde Ajustes, se abre Ajustes otra vez. Sin perfil (tras borrar todo), nada abierto.
  useEffect(() => {
    if (!hasMe) {
      setLayer(null)
      return
    }
    try {
      if (window.sessionStorage.getItem(RETURN_TO_PROFILE_KEY)) {
        window.sessionStorage.removeItem(RETURN_TO_PROFILE_KEY)
        setLayer({ kind: 'settings' })
      }
    } catch {
      // Sin sessionStorage, se queda en Hoy.
    }
  }, [hasMe])

  // Al abrir el día, Mentax prepara sus propuestas (una vez por día) y, solo en la cuenta de Alex, el reto de las flexiones.
  const pushups = eco.account.status === 'signedIn' && hasPushups(eco.account.email)
  useEffect(() => {
    if (!hasMe) return
    const prepare = async () => {
      if (pushups) await enablePushups()
      await prepareDay(today)
      await refinePlan(today)
    }
    void prepare().catch(() => {})
  }, [hasMe, today, pushups])

  const notify = useCallback((message: string) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2800)
  }, [])
  const go = useCallback((tab: Tab) => navigate({ tab }), [navigate])

  // A su hora (las 15:00 si no la cambia), los días de clase, «¿Tienes deberes o exámenes?» (al abrir la app o si ya estaba abierta).
  const [asking, setAsking] = useState(false)
  const occupation = data?.me?.occupation
  const studyState = data?.study
  useEffect(() => {
    if (!hasMe) return
    const check = () => {
      if (document.visibilityState === 'visible' && shouldAsk(studyState ?? null, occupation)) setAsking(true)
    }
    check()
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [hasMe, occupation, studyState])

  // «¿Has completado esta misión?»: como mucho una vez al día, al abrir la app (sin pisar la pregunta de deberes).
  const [checkin, setCheckin] = useState<Objective | null>(null)
  const objectives = data?.objectives
  useEffect(() => {
    if (!hasMe || !objectives || asking || checkin) return
    const check = () => {
      if (document.visibilityState !== 'visible') return
      const day = dayKey()
      const next = nextCheckin(objectives, day, Date.now(), readCheckinOn())
      if (!next) return
      writeCheckinOn(day)
      setCheckin(next)
    }
    const first = setTimeout(check, 900)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(first)
      document.removeEventListener('visibilitychange', check)
    }
  }, [hasMe, objectives, asking, checkin])

  // Una caja de tiempo: la hoja para empezarla, el reloj (que se puede dejar de fondo) y lo que sale al acabar.
  const [boxFor, setBoxFor] = useState<BoxTarget | null>(null)
  const [clockOpen, setClockOpen] = useState(true)
  const [boxDone, setBoxDone] = useState<TimeBox | null>(null)
  const [planning, setPlanning] = useState(false)
  const activeBox = data?.activeBox
  useBoxAlarm(activeBox, () => setClockOpen(true))
  useScreenOn(!!activeBox && activeBox.runningSince !== null)
  const openBox = useCallback(
    (target: BoxTarget) => {
      if (activeBox) {
        setClockOpen(true)
        notify('Termina primero lo que tienes en marcha.')
      } else setBoxFor(target)
    },
    [activeBox, notify],
  )

  const restoring = eco.cloud.restoring && !hasMe
  if (!data || restoring) return <main className="app-shell"><div className="phone-frame"><div className="screen"><Loading text={restoring ? 'Recuperando tus datos…' : 'Cargando…'} /></div></div></main>
  if (!data.me) return <main className="app-shell"><div className="phone-frame"><Onboarding /></div></main>

  const openReview = (week: string) => setLayer({ kind: 'review', week })
  const content = {
    today: <Today data={data} notify={notify} go={go} openReview={openReview} openNight={(date) => setLayer({ kind: 'night', date })} openBox={openBox} openPlan={() => setPlanning(true)} />,
    night: <NightScreen data={data} go={go} openNight={(date) => setLayer({ kind: 'night', date })} />,
    goals: <GoalsScreen data={data} notify={notify} go={go} openReview={openReview} />,
    study: <StudyScreen data={data} notify={notify} go={go} openBox={openBox} />,
    me: <MeScreen data={data} notify={notify} openSettings={(view?: SettingsView) => setLayer({ kind: 'settings', view })} openReview={openReview} openPastReview={(week) => setLayer({ kind: 'pastReview', week })} />,
  }[route.tab === 'study' && !isStudent(data.me.occupation) ? 'today' : route.tab]

  const minor = data.me.age < 18
  let overlay: React.ReactNode = null
  if (layer?.kind === 'settings') overlay = <SettingsScreen me={data.me} notify={notify} onClose={closeLayer} initialView={layer.view} />
  else if (layer?.kind === 'review') overlay = <ReviewFlow key={layer.week} data={data} week={layer.week} onClose={closeLayer} notify={notify} />
  else if (layer?.kind === 'night') {
    const night = data.nights.find((n) => n.date === layer.date)
    overlay = night ? <Layer title="Tu noche" onClose={closeLayer}><PastNight night={night} minor={minor} /></Layer> : null
  } else if (layer?.kind === 'pastReview') {
    const review = data.reviews.find((r) => r.weekStart === layer.week)
    overlay = review ? <Layer title={weekTitle(review.weekStart)} onClose={closeLayer}><PastReview review={review} /></Layer> : null
  }

  let clock: React.ReactNode = null
  if (boxDone) {
    const rows = data.plan ? planRows(data.plan, data) : []
    const next = rows.find((r) => !r.done && r.id !== boxDone.planId)
    const again = data.study?.items.find((i) => i.id === boxDone.refId)
    const close = () => setBoxDone(null)
    clock = (
      <BoxSummary
        box={boxDone}
        boxes={data.boxes}
        planDone={!!boxDone.planId && !next}
        next={next && { title: next.target.title, color: next.target.color, start: () => { close(); setBoxFor(next.target) } }}
        onAgain={(minutes) => {
          const { source, refId, title, group, planId, goal, mode } = boxDone
          setClockOpen(true)
          void startBox({ source, refId, title, group, planId, ...(again ? { color: colorOf(data.study, again.subject) } : {}) }, { minutes, mode, goal }).then(close)
        }}
        onClose={close}
      />
    )
  } else if (data.activeBox && clockOpen) {
    const study = data.study?.items.find((i) => i.id === data.activeBox?.refId)
    const doneText = study?.kind === 'exam' ? 'Has repasado lo que querías' : study?.kind === 'project' ? 'El trabajo está acabado del todo' : study ? 'Los marco como hechos' : 'Lo marco en tu día'
    clock = (
      <BoxRunner
        key={data.activeBox.id}
        box={data.activeBox}
        doneText={doneText}
        onMinimize={() => setClockOpen(false)}
        onFinish={(box) => {
          setBoxDone(box)
          void finishBox(box)
        }}
      />
    )
  }

  // En el ordenador, la barra lateral; el repaso de la semana, que pide calma, va a toda la ventana sin ella.
  const pick = (tab: Tab) => {
    setLayer(null)
    go(tab)
  }
  const tabs = tabsFor(isStudent(data.me.occupation))
  /** Con algo a pantalla completa o a medias, las preguntas de Mentax esperan. */
  const busyScreen = !!overlay || !!clock || !!boxFor || planning

  return (
    <>
    {layer?.kind !== 'review' && (
      <DeskBar
        app="mentax"
        // eslint-disable-next-line @next/next/no-img-element
        logo={<img src="/mentax-cerebro.png" alt="" width={30} height={30} />}
        name="mentax"
        items={tabs.map((tab) => {
          const Icon = TAB_ICON[tab]
          return { id: tab, label: TAB_LABEL[tab], icon: (on: boolean) => <Icon size={20} strokeWidth={on ? 2.2 : 1.8} /> }
        })}
        active={layer?.kind === 'settings' || route.tab === 'me' ? null : tabs.includes(route.tab) ? route.tab : 'today'}
        onSelect={pick}
        account={{ icon: (data.me.name.trim() || 'M').charAt(0).toUpperCase(), label: data.me.name.trim() || 'Tú', detail: 'Tu perfil', active: route.tab === 'me' || layer?.kind === 'settings', onClick: () => pick('me') }}
      />
    )}
    <main className="app-shell desk-main">
      <div className="phone-frame">
        <OfflineNotice />
        {content}
        {data.activeBox && !clock && <BoxBar box={data.activeBox} onOpen={() => setClockOpen(true)} />}
        <BottomNav active={route.tab} onPick={go} tabs={tabs} />
        {overlay}
        {planning && !clock && <DayCalendar data={data} onClose={() => setPlanning(false)} onStart={(target) => { setPlanning(false); openBox(target) }} notify={notify} />}
        {boxFor && !clock && <BoxSheet key={boxFor.refId} target={boxFor} boxes={data.boxes} onClose={() => setBoxFor(null)} onStarted={() => { setBoxFor(null); setClockOpen(true) }} />}
        {clock}
        {asking && !busyScreen && <StudyAsk study={data.study ?? { items: [] }} occupation={data.me.occupation} today={today} onClose={() => setAsking(false)} notify={notify} />}
        {!asking && !busyScreen && checkin && <CheckinSheet key={checkin.id} objective={checkin} today={today} onClose={() => setCheckin(null)} notify={notify} />}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </main>
    </>
  )
}

const CHECKIN_KEY = 'mentax.checkinOn'
function readCheckinOn(): string | null {
  try {
    return window.localStorage.getItem(CHECKIN_KEY)
  } catch {
    return null
  }
}
function writeCheckinOn(date: string) {
  try {
    window.localStorage.setItem(CHECKIN_KEY, date)
  } catch {
    // Sin almacenamiento: como mucho, se pregunta otra vez.
  }
}
