'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays } from '@/lib/dates'
import type { WeekGoal, WeekReview, WeekStats } from '@/lib/model'
import { splitGoals } from '@/lib/plan/review'
import { weekStats } from '@/lib/plan/week'
import { AIUnavailableError, askWeek, askWeekGoals } from '@/lib/ai/client'
import { newId, saveReview } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import type { AppData } from '../data'
import { paragraphs, weekRange } from '../format'
import { Flame, MentaxHead, Notice } from '../ui'

const DAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const MAX_GOALS = 6

type Draft = Omit<WeekReview, 'createdAt' | 'updatedAt'>

function StatsView({ stats }: { stats: WeekStats }) {
  return (
    <>
      <div className="stat-trio">
        <div><b>{stats.pct === null ? '—' : `${stats.pct} %`}</b><span>de rutina</span></div>
        <div><b className="with-icon">{stats.streak}<Flame size={18} /></b><span>{stats.streak === 1 ? 'día de racha' : 'días de racha'}</span></div>
        <div><b>{stats.goalsTotal > 0 ? `${stats.goalsDone} de ${stats.goalsTotal}` : '—'}</b><span>objetivos</span></div>
      </div>
      <section className="card">
        <h3 className="card-mini-title">Tu rutina, día a día</h3>
        <div className="week-bars" role="img" aria-label={`Rutina por día: ${stats.days.map((d, i) => `${DAY_LETTER[i]} ${d.pct === null ? 'sin datos' : `${d.pct} %`}`).join(', ')}`}>
          {stats.days.map((d, i) => (
            <div key={d.date} className="week-bar">
              <div className="week-bar-track"><i className={d.pct === null ? 'none' : d.pct >= 50 ? 'good' : 'low'} style={{ height: `${d.pct === null ? 6 : Math.max(6, d.pct)}%` }} /></div>
              <span>{DAY_LETTER[i]}</span>
            </div>
          ))}
        </div>
      </section>
      {(stats.best || stats.worst) && (
        <div className="best-worst">
          {stats.best && <div className="card"><span>Lo que más has cumplido</span><b>{stats.best.title} · {stats.best.done}/{stats.best.of}</b></div>}
          {stats.worst && <div className="card"><span>Lo que más te ha costado</span><b>{stats.worst.title} · {stats.worst.done}/{stats.worst.of}</b></div>}
        </div>
      )}
    </>
  )
}

function CommentView({ comment }: { comment: NonNullable<WeekReview['comment']> }) {
  return (
    <article className="reply-card">
      <MentaxHead label="Lo que opina Mentax" />
      {paragraphs(comment.comentario).map((p, i) => <p key={i}>{p}</p>)}
      <p className="reply-phrase">{comment.frase}</p>
    </article>
  )
}

/** El repaso del domingo en 4 pasos y, al final, el compromiso con la huella. */
export function ReviewFlow({ data, week, onClose, notify }: { data: AppData; week: string; onClose: () => void; notify: (m: string) => void }) {
  const existing = data.reviews.find((r) => r.weekStart === week)
  const goalsOfWeek = useMemo(() => data.reviews.find((r) => r.weekStart === addDays(week, -7) && r.committedAt)?.nextGoals ?? [], [data.reviews, week])
  const stats = useMemo(() => weekStats({ weekStart: week, today: data.today, logs: data.days, tasks: data.tasks, completions: data.completions, weekGoals: goalsOfWeek }), [week, data.today, data.days, data.tasks, data.completions, goalsOfWeek])

  const [step, setStep] = useState(1)
  const [selfText, setSelfText] = useState(existing?.selfText ?? '')
  const [comment, setComment] = useState(existing?.comment)
  const [commentFor, setCommentFor] = useState(existing?.comment ? existing.selfText : '')
  const [commentBusy, setCommentBusy] = useState(false)
  const [commentError, setCommentError] = useState('')
  const [nextText, setNextText] = useState(existing?.nextText ?? '')
  const [goals, setGoals] = useState<WeekGoal[]>(existing?.nextGoals ?? [])
  const [goalsFor, setGoalsFor] = useState(existing?.nextGoals.length ? existing.nextText : '')
  const [nextComment, setNextComment] = useState(existing?.nextComment ?? '')
  const [goalsBusy, setGoalsBusy] = useState(false)
  const [goalsNote, setGoalsNote] = useState('')
  const [newGoal, setNewGoal] = useState('')
  const [committing, setCommitting] = useState(false)

  const draft = useCallback(
    (over: Partial<Draft> = {}): Draft => ({ weekStart: week, selfText: selfText.trim(), stats, ...(comment ? { comment } : {}), nextText: nextText.trim(), ...(nextComment ? { nextComment } : {}), nextGoals: goals, ...over }),
    [week, selfText, stats, comment, nextText, nextComment, goals],
  )

  // Lo escrito se va guardando: si sales a medias, al volver sigue ahí.
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (committing) return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (selfText.trim() || nextText.trim() || goals.length) void saveReview(draft())
    }, 600)
    return () => clearTimeout(saveTimer.current)
  }, [draft, selfText, nextText, goals, committing])

  const back = () => {
    if (committing) setCommitting(false)
    else if (step > 1) setStep((s) => s - 1)
    else onClose()
  }
  useBackLayer(true, back)

  const loadComment = async () => {
    setCommentBusy(true)
    setCommentError('')
    try {
      const result = await askWeek(week, selfText, stats)
      setComment(result)
      setCommentFor(selfText.trim())
    } catch (e) {
      setCommentError(e instanceof AIUnavailableError ? e.message : 'Mentax no ha podido opinar ahora.')
    } finally {
      setCommentBusy(false)
    }
  }

  const toStep3 = () => {
    setStep(3)
    if (!comment || commentFor !== selfText.trim()) void loadComment()
  }

  const collectGoals = async () => {
    const text = nextText.trim()
    if (!text) return
    setGoalsBusy(true)
    setGoalsNote('')
    try {
      const result = await askWeekGoals(week, text, stats, comment?.comentario)
      setGoals(result.objetivos.slice(0, MAX_GOALS).map((t) => ({ id: newId(), text: t, done: false })))
      setNextComment(result.comentario)
    } catch (e) {
      setGoals(splitGoals(text).map((t) => ({ id: newId(), text: t, done: false })))
      setNextComment('')
      setGoalsNote(e instanceof AIUnavailableError && e.code === 'not-configured' ? 'Te lo he separado yo. Revísalo:' : 'Sin Mentax ahora mismo: te lo he separado yo. Revísalo:')
    } finally {
      setGoalsFor(text)
      setGoalsBusy(false)
    }
  }

  const addGoal = () => {
    const t = newGoal.trim()
    if (!t || goals.length >= MAX_GOALS) return
    setGoals((g) => [...g, { id: newId(), text: t.charAt(0).toUpperCase() + t.slice(1), done: false }])
    setNewGoal('')
  }

  const commit = async () => {
    await saveReview(draft({ committedAt: Date.now() }))
  }

  if (committing) {
    return (
      <Commitment
        goals={goals.map((g) => g.text)}
        onCommit={commit}
        onDone={() => {
          notify('Trato hecho. Tus objetivos de la semana están en Objetivos.')
          onClose()
        }}
        onBack={() => setCommitting(false)}
      />
    )
  }

  const goalsStale = goalsFor !== nextText.trim()

  return (
    <div className="layer review" role="dialog" aria-modal="true" aria-label="Repaso de la semana">
      <header className="review-head">
        <button type="button" className="icon-round" onClick={back} aria-label={step === 1 ? 'Cerrar' : 'Paso anterior'}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <div className="review-steps" aria-label={`Paso ${step} de 4`}>
          {[1, 2, 3, 4].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}
        </div>
        <span className="review-count">{step} de 4</span>
      </header>

      <div className="layer-body" key={step}>
        <p className="review-kicker">Repaso de la semana · {weekRange(week)}</p>

        {step === 1 && (
          <>
            <h1 className="review-title">¿Cómo crees que te ha ido la semana?</h1>
            <p className="review-sub">Escríbelo como lo pienses. Sé realista: ni mejor ni peor de lo que fue.</p>
            <textarea className="night-text" rows={7} value={selfText} onChange={(e) => setSelfText(e.target.value)} placeholder="Creo que…" maxLength={3000} autoFocus />
            <button type="button" className="btn-primary" disabled={!selfText.trim()} onClick={() => setStep(2)}>Ver mis datos</button>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="review-title">Tus datos de la semana</h1>
            <StatsView stats={stats} />
            <button type="button" className="btn-primary" onClick={toStep3}>¿Qué opina Mentax?</button>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="review-title">Lo que opina Mentax</h1>
            {commentBusy && (
              <div className="reply-card" role="status">
                <MentaxHead label="Lo que opina Mentax" />
                <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>
              </div>
            )}
            {!commentBusy && comment && <CommentView comment={comment} />}
            {!commentBusy && commentError && <Notice text={commentError} action="Reintentar" onAction={() => void loadComment()} />}
            <button type="button" className="btn-primary" disabled={commentBusy} onClick={() => setStep(4)}>{comment ? 'Siguiente' : 'Seguir sin su opinión'}</button>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="review-title">¿Qué quieres cumplir la semana que viene?</h1>
            <textarea className="night-text" rows={4} value={nextText} onChange={(e) => setNextText(e.target.value)} placeholder="Por ejemplo: entrenar 3 días y acostarme antes de las 12 entre semana." maxLength={1500} />
            {(goalsStale || goals.length === 0) && (
              <button type="button" className="btn-soft" disabled={!nextText.trim() || goalsBusy} onClick={() => void collectGoals()}>
                {goalsBusy ? 'Mentax lo está mirando…' : goals.length ? 'Volver a recogerlo' : 'Que Mentax lo recoja'}
              </button>
            )}

            {!goalsBusy && goals.length > 0 && (
              <section className="reply-card">
                {nextComment ? (
                  <>
                    <MentaxHead />
                    {paragraphs(nextComment).map((p, i) => <p key={i}>{p}</p>)}
                  </>
                ) : (
                  goalsNote && <p className="fine">{goalsNote}</p>
                )}
                <ul className="goal-edit">
                  {goals.map((g) => (
                    <li key={g.id}>
                      <span>{g.text}</span>
                      <button type="button" onClick={() => setGoals((list) => list.filter((x) => x.id !== g.id))} aria-label={`Quitar «${g.text}»`}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
                {goals.length < MAX_GOALS && (
                  <div className="reply-input">
                    <input aria-label="Añadir un objetivo" placeholder="Añadir otro…" value={newGoal} onChange={(e) => setNewGoal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} maxLength={90} />
                    <button type="button" onClick={addGoal} disabled={!newGoal.trim()} aria-label="Añadir">+</button>
                  </div>
                )}
              </section>
            )}

            <button type="button" className="btn-primary" disabled={goals.length === 0 || goalsBusy} onClick={() => setCommitting(true)}>Comprometerme</button>
          </>
        )}
      </div>
    </div>
  )
}

// ── El compromiso: mantener el dedo en la huella ─────────

/** Huella tipo «remolino»: surcos ovalados alrededor de un núcleo en espiral, con cortes y bifurcaciones. */
function buildRidges(): { d: string; o: number }[] {
  const rnd = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  const oval = (x: number, y: number) => ((x - 50) / 42) ** 2 + ((y - 60) / 55) ** 2
  const out: { d: string; o: number }[] = []
  const push = (pts: [number, number][]) => {
    if (pts.length < 3) return
    const mid = pts[Math.floor(pts.length / 2)]
    out.push({ d: 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L'), o: oval(mid[0], mid[1]) > 0.8 ? 0.55 : 1 })
  }
  const angDist = (a: number, b: number) => {
    const d = Math.abs(a - b) % 360
    return d > 180 ? 360 - d : d
  }
  let pts: [number, number][] = []
  for (let t = 0; t <= 3.1 * Math.PI; t += 0.2) {
    const r = 0.6 + 0.62 * t
    pts.push([50 + r * Math.cos(t + 2) * 0.9, 56 + r * 1.2 * Math.sin(t + 2)])
  }
  push(pts)
  for (let k = 0; k < 15; k++) {
    const r = 7 + k * 3.25
    const cy = 57.5 - k * 0.5
    const g1 = rnd(k + 1) * 360
    const g2 = (g1 + 110 + rnd(k + 9) * 140) % 360
    const w1 = 5 + rnd(k + 3) * 5
    const w2 = k % 3 === 1 ? 4 + rnd(k + 5) * 4 : 0
    pts = []
    for (let a = 0; a <= 360; a += 3) {
      const rad = (a * Math.PI) / 180
      const wob = 1 + 0.035 * Math.sin(2 * rad + k * 0.7) + 0.02 * Math.cos(3 * rad + k)
      const x = 50 + r * Math.cos(rad) * 0.9 * wob
      const y = cy + r * 1.2 * Math.sin(rad) * wob
      const cut = angDist(a, g1) < w1 || (w2 > 0 && angDist(a, g2) < w2) || oval(x, y) > 1
      if (cut) {
        push(pts)
        pts = []
      } else pts.push([x, y])
    }
    push(pts)
    if (k > 1 && k < 12 && k % 2 === 0) {
      const a0 = rnd(k + 20) * 360
      const bp: [number, number][] = []
      for (let s = 0; s <= 6; s++) {
        const rad = ((a0 + s * 3) * Math.PI) / 180
        const rr = r + (s / 6) * 1.6
        const x = 50 + rr * Math.cos(rad) * 0.9
        const y = cy - s * 0.04 + rr * 1.2 * Math.sin(rad)
        if (oval(x, y) <= 1) bp.push([x, y])
      }
      push(bp)
    }
  }
  return out
}

const RIDGES = buildRidges()
const HOLD_STEP = 0.022 // ≈1,4 s manteniendo

type Phase = 'idle' | 'holding' | 'full' | 'leaving'

export function Commitment({ goals, onCommit, onDone, onBack }: { goals: string[]; onCommit: () => Promise<void>; onDone: () => void; onBack: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [p, setP] = useState(0)
  const tick = useRef<ReturnType<typeof setInterval>>(undefined)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const progress = useRef(0)
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const clear = () => {
    clearInterval(tick.current)
    tick.current = undefined
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  useEffect(() => clear, [])

  const finish = () => {
    clear()
    setP(1)
    setPhase('full')
    if (navigator.vibrate) navigator.vibrate(30)
    void onCommit()
    timers.current.push(setTimeout(() => setPhase('leaving'), reduced ? 900 : 1300))
    timers.current.push(setTimeout(onDone, reduced ? 1000 : 2200))
  }

  const start = () => {
    if (phase !== 'idle') return
    clear()
    setPhase('holding')
    progress.current = 0
    tick.current = setInterval(() => {
      progress.current = Math.min(1, progress.current + HOLD_STEP)
      if (progress.current < 1) setP(progress.current)
      else finish()
    }, 30)
  }

  const stop = () => {
    if (phase !== 'holding' || progress.current >= 1) return
    clear()
    progress.current = 0
    setP(0)
    setPhase('idle')
  }

  const covered = phase === 'full' || phase === 'leaving'
  const scale = covered ? 14 : 1 + p * 13

  return (
    <div className={`layer commitment ${phase === 'leaving' ? 'leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Tu compromiso">
      {!covered && (
        <button type="button" className="icon-round commit-back" onClick={onBack} aria-label="Volver al repaso" style={{ opacity: Math.max(0, 1 - p * 3) }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
        </button>
      )}
      <div className="commit-intro" style={{ opacity: Math.max(0, 1 - p * 2.2) }}>
        <p className="review-kicker">Tu compromiso</p>
        <h1>¿Te comprometes a cumplir tus objetivos de esta semana?</h1>
        <ul>{goals.map((g, i) => <li key={i}>{g}</li>)}</ul>
      </div>

      <div className="commit-pad">
        {phase === 'idle' && <i className="commit-pulse" aria-hidden />}
        <i className="commit-disc-bg" aria-hidden />
        <i className={`commit-disc ${phase === 'holding' ? 'holding' : ''}`} style={{ transform: `scale(${scale})` }} aria-hidden />
        <button
          type="button"
          className="commit-print"
          aria-label="Mantén pulsado para comprometerte"
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
          onKeyDown={(e) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
              e.preventDefault()
              start()
            }
          }}
          onKeyUp={stop}
          onContextMenu={(e) => e.preventDefault()}
          style={{ opacity: covered ? 0 : 1 }}
        >
          <svg width="96" height="115" viewBox="0 0 100 120" aria-hidden>
            <g fill="none" stroke={p > 0.05 ? '#ffffff' : '#7560ee'} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              {RIDGES.map((r, i) => <path key={i} d={r.d} opacity={r.o} />)}
            </g>
          </svg>
        </button>
        <p className="commit-hint" style={{ color: p > 0.3 ? '#ffffff' : undefined, opacity: covered ? 0 : 1 }}>{phase === 'holding' ? 'Sigue, no sueltes…' : 'Mantén el dedo en la huella'}</p>
      </div>

      {covered && (
        <div className="commit-done" role="status">
          <svg width="68" height="68" viewBox="0 0 24 24" aria-hidden fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M7 12.5l3.2 3.2L17 9" /></svg>
          <h2>Trato hecho</h2>
          <p>Tus objetivos ya están en tu plan.</p>
        </div>
      )}
    </div>
  )
}

/** Un repaso ya hecho, para volver a leerlo desde «Tú». */
export function PastReview({ review }: { review: WeekReview }) {
  return (
    <div className="past-review">
      <p className="review-kicker">{weekRange(review.weekStart)}</p>
      {review.selfText && (
        <article className="my-night">
          <div className="my-night-head"><span>Lo que pensabas</span></div>
          {paragraphs(review.selfText).map((p, i) => <p key={i}>{p}</p>)}
        </article>
      )}
      <StatsView stats={review.stats} />
      {review.comment && <CommentView comment={review.comment} />}
      {review.nextGoals.length > 0 && (
        <section className="card">
          <h3 className="card-mini-title">Te comprometiste a</h3>
          <ul className="goal-list">
            {review.nextGoals.map((g) => <li key={g.id} className={g.done ? 'done' : ''}>{g.done ? '✓ ' : ''}{g.text}</li>)}
          </ul>
        </section>
      )}
    </div>
  )
}
