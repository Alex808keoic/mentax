'use client'

import { dayKey } from '@/lib/dates'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Check as CheckIcon, Settings, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { MEMORY_KIND_LABEL, MEMORY_KINDS, type Memory } from '@/lib/plan/memory'
import { db, forgetMemory, forgiveRejection } from '@/lib/store/db'
import { sanitizeRejections } from '@/lib/store/sanitize'
import { addDays } from '@/lib/dates'
import { findPatterns } from '@/lib/plan/patterns'
import { localPatterns, reviewWeekFor, weeksSince } from '@/lib/plan/review'
import { rhythms, rhythmText } from '@/lib/plan/timebox'
import { hasAbout, MOTIVATORS, STRENGTHS, STRUGGLES, type Option, type Profile } from '@/lib/plan/profile'
import { AIUnavailableError, INSIGHTS_MIN_NIGHTS, insightsDue, refreshInsights } from '@/lib/ai/client'
import type { DayLog, Night, WeekReview } from '@/lib/model'
import { dayMood, dayText } from '@/lib/plan/journal'
import type { AppData } from '../data'
import { weekTitle } from '../format'
import { AppHeader, Chevron, Notice, Section } from '../ui'
import { VisionCard } from '../vision'

function weeksText(n: number): string {
  if (n === 0) return 'con Mentax desde esta semana'
  return `con Mentax desde hace ${n} ${n === 1 ? 'semana' : 'semanas'}`
}

function reviewLine(r: WeekReview): string {
  const parts = [r.stats.pct === null ? 'sin datos de rutina' : `${r.stats.pct} % de rutina`]
  if (r.stats.streak > 0) parts.push(`${r.stats.streak} ${r.stats.streak === 1 ? 'día' : 'días'} de racha`)
  return parts.join(' · ')
}

const MOOD_AVG_WORD = (v: number) => (v >= 4.3 ? 'muy bien' : v >= 3.6 ? 'bien' : v >= 2.8 ? 'normal' : v >= 2 ? 'regular' : 'difícil')

/** Tu ánimo de las últimas noches, de 1 a 5 (el que dijiste; si no, el que leyó Mentax), como una línea suave. */
function MoodChart({ nights }: { nights: Night[] }) {
  const points = nights.filter((n) => dayMood(n)).slice(0, 21).reverse()
  if (points.length < 3) return null
  const values = points.map((n) => dayMood(n) as number)
  const avg = values.reduce((a, b) => a + b, 0) / values.length
  const W = 300
  const H = 92
  const x = (i: number) => (i / (values.length - 1)) * W
  const y = (v: number) => H - 6 - ((v - 1) / 4) * (H - 12)
  // Curva suave (Catmull-Rom → Bézier).
  let d = `M${x(0)} ${y(values[0])}`
  for (let i = 0; i < values.length - 1; i++) {
    const p0 = [x(Math.max(0, i - 1)), y(values[Math.max(0, i - 1)])]
    const p1 = [x(i), y(values[i])]
    const p2 = [x(i + 1), y(values[i + 1])]
    const p3 = [x(Math.min(values.length - 1, i + 2)), y(values[Math.min(values.length - 1, i + 2)])]
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  const first = points[0].date
  const last = points[points.length - 1].date
  const short = (k: string) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(new Date(`${k}T12:00:00`)).replace('.', '')
  return (
    <div className="chart-card">
      <div className="chart-head">
        <span>Tu ánimo · últimas {values.length} noches</span>
        <b>{MOOD_AVG_WORD(avg)}</b>
      </div>
      <svg className="mood-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Ánimo de las últimas ${values.length} noches, de media ${MOOD_AVG_WORD(avg)}`}>
        {[1, 3, 5].map((v) => <line key={v} className="grid" x1="0" x2={W} y1={y(v)} y2={y(v)} />)}
        <path className="area" d={`${d} L${W} ${H} L0 ${H} Z`} />
        <path className="line" d={d} />
      </svg>
      <div className="chart-axis"><span>{short(first)}</span><span>{short(last)}</span></div>
    </div>
  )
}

/** Las últimas 5 semanas, día a día: cuanto más turquesa, más cumpliste tu plan. */
function DaysMap({ days, today }: { days: DayLog[]; today: string }) {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7
  const start = addDays(today, -dow - 28)
  const cells = Array.from({ length: 35 }, (_, i) => addDays(start, i))
  const withPlan = cells.map((k) => byDate.get(k)).filter((d): d is DayLog => !!d && d.total > 0)
  if (withPlan.length < 5) return null
  const level = (k: string) => {
    if (k > today) return 'future'
    const d = byDate.get(k)
    if (!d || d.total === 0) return ''
    const p = d.done / d.total
    return p >= 0.9 ? 'l4' : p >= 0.6 ? 'l3' : p >= 0.3 ? 'l2' : p > 0 ? 'l1' : ''
  }
  const good = withPlan.filter((d) => d.done / d.total >= 0.5).length
  return (
    <div className="chart-card">
      <div className="chart-head">
        <span>Tus días · 5 semanas</span>
        <b>{good} <span>de {withPlan.length} cumplidos</span></b>
      </div>
      <div className="heat-days" aria-hidden>{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="heat" role="img" aria-label={`${good} de ${withPlan.length} días con más de la mitad del plan hecho`}>
        {cells.map((k) => <i key={k} className={`${level(k)} ${k === today ? 'today' : ''}`} />)}
      </div>
      <div className="heat-legend" aria-hidden>Menos <i /><i className="l2" /><i className="l4" /> Más</div>
    </div>
  )
}

export function MeScreen({ data, notify, openSettings, openReview, openPastReview }: { data: AppData; notify: (m: string) => void; openSettings: (view?: 'about') => void; openReview: (week: string) => void; openPastReview: (week: string) => void }) {
  const { me, nights, insights, reviews, days, today } = data
  // Las que Mentax puede leer: lo que es solo para ti no cuenta.
  const written = nights.filter((n) => dayText(n)).length
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tried = useRef(false)
  const dueWeek = reviewWeekFor(today, reviews, me ? dayKey(new Date(me.createdAt)) : undefined)
  // Primero lo que sale de contar sus días; después lo que Mentax lee en lo que escribe.
  const patterns = useMemo(() => {
    const measured = findPatterns({ today, tasks: data.tasks, completions: data.completions, logs: days, nights, phone: data.screen?.logs }).patterns.map((p) => p.text)
    return [...measured, ...localPatterns(days).slice(0, 1), ...(insights?.patrones ?? [])].slice(0, 6)
  }, [today, data.tasks, data.completions, data.screen, days, nights, insights])
  const done = reviews.filter((r) => r.committedAt)
  const pace = rhythms(data.boxes).slice(0, 5)

  const refresh = async () => {
    setBusy(true)
    setError('')
    try {
      await refreshInsights(today)
    } catch (e) {
      setError(e instanceof AIUnavailableError ? e.message : 'No se ha podido actualizar ahora.')
    } finally {
      setBusy(false)
    }
  }

  // Al entrar, si hay noches nuevas desde la última vez, Mentax se pone al día solo (una vez por visita).
  useEffect(() => {
    if (tried.current || !insightsDue(insights, written)) return
    tried.current = true
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insights, written])

  if (!me) return null
  const initial = me.name.trim().charAt(0).toUpperCase() || '·'

  return (
    <div className="screen me">
      <AppHeader right={<button type="button" className="round-btn" onClick={() => openSettings()} aria-label="Ajustes y tus datos"><Settings size={19} strokeWidth={1.9} aria-hidden /></button>} />
      <section className="me-hero">
        <div className="me-avatar" aria-hidden>{initial}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{me.name}</h1>
          <p>{me.age} años · {weeksText(weeksSince(me.createdAt))}</p>
        </div>
      </section>

      <div className="desk-group me-flow">
      <VisionCard vision={me.vision} read={data.visionRead} notify={notify} />

      {!hasAbout(me) && (
        <div className="list">
          <button type="button" className="row accent" onClick={() => openSettings('about')}>
            <span className="row-main">
              <span className="row-title">Cuéntale más a Mentax</span>
              <span className="row-sub">Qué te cuesta, qué te mueve, en qué eres bueno · 1 minuto</span>
            </span>
            <Chevron />
          </button>
        </div>
      )}

      {dueWeek && (
        <div className="list">
          <button type="button" className="row accent" onClick={() => openReview(dueWeek)}>
            <span className="row-main">
              <span className="row-title">¿Qué tal tu semana?</span>
              <span className="row-sub">Tu repaso del domingo está listo</span>
            </span>
            <Chevron />
          </button>
        </div>
      )}

      {(nights.filter((n) => dayMood(n)).length >= 3 || days.filter((d) => d.total > 0).length >= 5) && (
        <Section title="Cómo vas">
          <MoodChart nights={nights} />
          <DaysMap days={days} today={today} />
        </Section>
      )}

      {insights ? (
        <>
          <Section title="Tus virtudes" foot="Lo que Mentax ha visto en tus noches y tu rutina.">
            <div className="list traits">
              {insights.virtudes.map((t, i) => (
                <div key={i} className="row multiline">
                  <span className="trait-icon good"><CheckIcon size={15} strokeWidth={2.4} aria-hidden /></span>
                  <span className="row-main"><span className="row-title">{t.titulo}</span><span className="row-sub">{t.texto}</span></span>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Lo que puedes mejorar">
            <div className="list traits">
              {insights.mejorar.map((t, i) => (
                <div key={i} className="row multiline">
                  <span className="trait-icon improve"><ArrowUp size={15} strokeWidth={2.4} aria-hidden /></span>
                  <span className="row-main"><span className="row-title">{t.titulo}</span><span className="row-sub">{t.texto}</span></span>
                </div>
              ))}
            </div>
          </Section>
        </>
      ) : (
        <div className="card">
          <b>Mentax todavía te está conociendo</b>
          <p className="card-text">
            {written < INSIGHTS_MIN_NIGHTS
              ? `Cuéntale a Mentax unas noches (llevas ${written} de ${INSIGHTS_MIN_NIGHTS}) y aquí verás tus virtudes, lo que puedes mejorar y tus patrones.`
              : 'Ya hay suficiente para empezar. Mentax lo prepara en cuanto haya conexión.'}
          </p>
          {written >= INSIGHTS_MIN_NIGHTS && !busy && <button type="button" className="btn-secondary" onClick={() => void refresh()}>Preparar ahora</button>}
        </div>
      )}

      {!insights && hasAbout(me) && <ToldMe me={me} onEdit={() => openSettings('about')} />}

      <Remembers />
      <NotWanted />

      {busy && <p className="fine center" role="status">Mentax está repasando tus noches…</p>}
      {error && !busy && <Notice text={error} action={written >= INSIGHTS_MIN_NIGHTS ? 'Reintentar' : undefined} onAction={() => void refresh()} />}
      {insights && !busy && written > insights.nights && (
        <button type="button" className="btn-link" style={{ alignSelf: 'center', marginTop: -20 }} onClick={() => void refresh()}>Actualizar con tus últimas noches</button>
      )}

      {patterns.length > 0 && (
        <Section title="Tus patrones" foot="Salen de contar tus días y de lo que escribes. Que dos cosas vayan juntas no quiere decir que una cause la otra.">
          <div className="list">
            {patterns.map((p, i) => (
              <div key={i} className="row"><span className="row-main"><span className="row-title" style={{ fontWeight: 400 }}>{p}</span></span></div>
            ))}
          </div>
        </Section>
      )}

      {pace.length > 0 && (
        <Section title="Tu ritmo" foot="Lo que calculas frente a lo que tardas, de lo que haces con el reloj.">
          <div className="list">
            {pace.map((r) => (
              <div key={r.name} className="row"><span className="row-main"><span className="row-title">{r.name}</span><span className="row-sub">{rhythmText(r)}</span></span></div>
            ))}
          </div>
        </Section>
      )}

      {done.length > 0 && (
        <Section title="Tus repasos">
          <div className="list">
            {done.map((r) => (
              <button key={r.weekStart} type="button" className="row" onClick={() => openPastReview(r.weekStart)}>
                <span className="row-main"><span className="row-title">{weekTitle(r.weekStart)}</span><span className="row-sub">{reviewLine(r)}</span></span>
                <Chevron />
              </button>
            ))}
          </div>
        </Section>
      )}
      </div>
    </div>
  )
}

/** Mientras Mentax te conoce: lo que contaste al empezar, para que «Tú» no empiece vacío. */
/** Lo que Mentax recuerda de tus noches: lo ves, y si algo no está bien o no quieres que lo sepa, lo borras. */
function Remembers() {
  const memory = useLiveQuery(async () => ((await db.settings.get('memory'))?.value as Memory | undefined) ?? null)
  const [sure, setSure] = useState(false)
  if (!memory || (!memory.items.length && !memory.style)) return null
  const groups = MEMORY_KINDS.map((kind) => ({ kind, items: memory.items.filter((i) => i.kind === kind) })).filter((g) => g.items.length)
  return (
    <Section title="Lo que Mentax recuerda" foot="Lo apunta de tus noches para no olvidarlo y lo usa al hablarte y al preparar tu plan. Toca la × para que lo olvide.">
      <div className="card memory">
        {groups.map((g) => (
          <div key={g.kind}>
            <span className="told-title">{MEMORY_KIND_LABEL[g.kind]}</span>
            <ul>
              {g.items.map((i) => (
                <li key={i.id}>
                  <span>{i.text}</span>
                  <button type="button" className="icon-btn" aria-label={`Olvidar «${i.text}»`} onClick={() => void forgetMemory(i.id)}><X size={16} strokeWidth={2.2} /></button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {memory.style && (
          <div>
            <span className="told-title">Cómo escribes</span>
            <p className="card-text">{memory.style}</p>
          </div>
        )}
        {sure ? (
          <div className="memory-sure">
            <span>¿Olvidar todo? No se puede deshacer.</span>
            <button type="button" className="btn-link danger" onClick={() => { void forgetMemory(); setSure(false) }}>Sí, olvidar</button>
            <button type="button" className="btn-link" onClick={() => setSure(false)}>No</button>
          </div>
        ) : (
          <button type="button" className="btn-link" onClick={() => setSure(true)}>Olvidar todo</button>
        )}
      </div>
    </Section>
  )
}

/** Las propuestas que has dicho que no quieres: Mentax no las repite. Se pueden recuperar. */
function NotWanted() {
  const list = useLiveQuery(async () => sanitizeRejections((await db.settings.get('planFeedback'))?.value).filter((r) => r.kind === 'never'))
  if (!list?.length) return null
  return (
    <Section title="Lo que no te propongo" foot="Porque me dijiste que no lo querías. Toca la × si quieres que vuelva a salir.">
      <div className="card memory">
        <ul>
          {[...list].reverse().map((r) => (
            <li key={r.id}>
              <span>{r.title}</span>
              <button type="button" className="icon-btn" aria-label={`Volver a proponer «${r.title}»`} onClick={() => void forgiveRejection(r.id)}><X size={16} strokeWidth={2.2} /></button>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

function ToldMe({ me, onEdit }: { me: Profile; onEdit: () => void }) {
  const labels = (ids: string[] | undefined, options: readonly Option[]) => (ids ?? []).map((id) => options.find((o) => o.id === id)?.label).filter((l): l is string => !!l)
  const groups = [
    { title: 'Dices que eres', items: labels(me.strengths, STRENGTHS) },
    { title: 'Te está costando', items: labels(me.struggles, STRUGGLES) },
    { title: 'Te mueve', items: labels(me.motivators, MOTIVATORS) },
  ].filter((g) => g.items.length > 0)
  if (!groups.length) return null
  return (
    <Section title="Lo que me contaste" foot="Con esto Mentax prepara tu plan y te habla. Tus noches lo irán completando.">
      <div className="card told">
        {groups.map((g) => (
          <div key={g.title}>
            <span className="told-title">{g.title}</span>
            <div className="told-tags">{g.items.map((t) => <span key={t}>{t}</span>)}</div>
          </div>
        ))}
        <button type="button" className="btn-link" onClick={onEdit}>Cambiar</button>
      </div>
    </Section>
  )
}
