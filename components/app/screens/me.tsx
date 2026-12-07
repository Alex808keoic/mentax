'use client'

import { useEffect, useRef, useState } from 'react'
import { localPatterns, reviewWeekFor, weeksSince } from '@/lib/plan/review'
import { AIUnavailableError, INSIGHTS_MIN_NIGHTS, insightsDue, refreshInsights } from '@/lib/ai/client'
import type { WeekReview } from '@/lib/model'
import type { AppData } from '../data'
import { weekTitle } from '../format'
import { Brand, Notice } from '../ui'

function weeksText(n: number): string {
  if (n === 0) return 'con Mentax desde esta semana'
  return `con Mentax desde hace ${n} ${n === 1 ? 'semana' : 'semanas'}`
}

function reviewLine(r: WeekReview): string {
  const parts = [r.stats.pct === null ? 'sin datos de rutina' : `${r.stats.pct} % de rutina`]
  if (r.stats.streak > 0) parts.push(`${r.stats.streak} ${r.stats.streak === 1 ? 'día' : 'días'} de racha`)
  return parts.join(' · ')
}

export function MeScreen({ data, openSettings, openReview, openPastReview }: { data: AppData; openSettings: () => void; openReview: (week: string) => void; openPastReview: (week: string) => void }) {
  const { me, nights, insights, reviews, days, today } = data
  const written = nights.filter((n) => n.text.trim()).length
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tried = useRef(false)
  const dueWeek = reviewWeekFor(today, reviews)
  const patterns = [...(insights?.patrones ?? []), ...localPatterns(days)].slice(0, 5)
  const done = reviews.filter((r) => r.committedAt)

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
      <header className="app-header"><Brand /></header>

      <section className="me-hero">
        <div className="avatar" aria-hidden>{initial}</div>
        <div>
          <h1>{me.name}</h1>
          <p>{me.age} años · {weeksText(weeksSince(me.createdAt))}</p>
        </div>
      </section>

      {dueWeek && (
        <button type="button" className="card review-prompt" onClick={() => openReview(dueWeek)}>
          <span className="review-prompt-kicker">Toca repaso</span>
          <b>¿Qué tal tu semana?</b>
          <span>Mira tus datos, escucha a Mentax y elige qué cumplir la semana que viene.</span>
        </button>
      )}

      {insights ? (
        <>
          <p className="me-intro">Esto es lo que Mentax ha ido viendo de ti. Se actualiza con lo que escribes y con cómo llevas tu rutina.</p>

          <section className="trait-block">
            <h2 className="section-title">Tus virtudes</h2>
            {insights.virtudes.map((t, i) => (
              <article key={i} className="trait good"><b>{t.titulo}</b><p>{t.texto}</p></article>
            ))}
          </section>

          <section className="trait-block">
            <h2 className="section-title">Lo que puedes mejorar</h2>
            {insights.mejorar.map((t, i) => (
              <article key={i} className="trait improve"><b>{t.titulo}</b><p>{t.texto}</p></article>
            ))}
          </section>
        </>
      ) : (
        <section className="card me-empty">
          <b>Mentax todavía te está conociendo</b>
          <p>
            {written < INSIGHTS_MIN_NIGHTS
              ? `Escribe tu reflexión de la noche unos días (llevas ${written} de ${INSIGHTS_MIN_NIGHTS}) y aquí verás tus virtudes, lo que puedes mejorar y tus patrones.`
              : 'Ya hay suficiente para empezar. Mentax lo prepara en cuanto haya conexión.'}
          </p>
          {written >= INSIGHTS_MIN_NIGHTS && !busy && <button type="button" className="btn-soft" onClick={() => void refresh()}>Preparar ahora</button>}
        </section>
      )}

      {busy && <p className="fine" role="status">Mentax está repasando tus noches…</p>}
      {error && !busy && <Notice text={error} action={written >= INSIGHTS_MIN_NIGHTS ? 'Reintentar' : undefined} onAction={() => void refresh()} />}

      {patterns.length > 0 && (
        <section className="trait-block">
          <h2 className="section-title">Tus patrones</h2>
          <ul className="patterns">
            {patterns.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </section>
      )}

      {insights && !busy && written > insights.nights && (
        <button type="button" className="btn-link" onClick={() => void refresh()}>Actualizar con tus últimas noches</button>
      )}

      {done.length > 0 && (
        <section className="trait-block">
          <h2 className="section-title">Tus repasos del domingo</h2>
          {done.map((r) => (
            <button key={r.weekStart} type="button" className="review-row" onClick={() => openPastReview(r.weekStart)}>
              <span><b>{weekTitle(r.weekStart)}</b><small>{reviewLine(r)}</small></span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
            </button>
          ))}
        </section>
      )}

      <button type="button" className="settings-row" onClick={openSettings}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        <span>Ajustes y tus datos</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </div>
  )
}
