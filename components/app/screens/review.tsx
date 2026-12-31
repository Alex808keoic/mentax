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
import { Plus, X } from 'lucide-react'
import { BackButton, Check, CrisisCard, Flame, HelpHint, MentaxHead, Notice, Section } from '../ui'
import { riskKinds } from '@/lib/safety'

const DAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const MAX_GOALS = 6

type Draft = Omit<WeekReview, 'createdAt' | 'updatedAt'>

function StatsView({ stats }: { stats: WeekStats }) {
  return (
    <>
      <div className="stat-strip">
        <div><b>{stats.pct === null ? '—' : `${stats.pct}\u00a0%`}</b><span>de rutina</span></div>
        <div><b>{stats.streak}<Flame size={17} /></b><span>{stats.streak === 1 ? 'día de racha' : 'días de racha'}</span></div>
        <div><b>{stats.goalsTotal > 0 ? `${stats.goalsDone} de ${stats.goalsTotal}` : '—'}</b><span>objetivos</span></div>
      </div>
      <Section title="Tu rutina, día a día">
        <div className="chart-card">
          <div className="week-bars" role="img" aria-label={`Rutina por día: ${stats.days.map((d, i) => `${DAY_LETTER[i]} ${d.pct === null ? 'sin datos' : `${d.pct} %`}`).join(', ')}`}>
            {stats.days.map((d, i) => (
              <div key={d.date} className="week-bar">
                <em>{d.pct === null ? '' : d.pct}</em>
                <div className="week-bar-track"><i className={d.pct === null ? 'none' : d.pct >= 50 ? 'good' : 'low'} style={{ height: `${d.pct === null ? 0 : Math.max(4, d.pct)}%` }} /></div>
                <span>{DAY_LETTER[i]}</span>
              </div>
            ))}
          </div>
          <p className="chart-note"><i />Cuenta para la racha<i className="low" />Menos de la mitad</p>
        </div>
      </Section>
      {(stats.best || stats.worst) && (
        <div className="list">
          {stats.best && <div className="row"><span className="row-main"><span className="row-sub">Lo que más has cumplido</span><span className="row-title">{stats.best.title}</span></span><span className="row-trail num">{stats.best.done}/{stats.best.of}</span></div>}
          {stats.worst && <div className="row"><span className="row-main"><span className="row-sub">Lo que más te ha costado</span><span className="row-title">{stats.worst.title}</span></span><span className="row-trail num">{stats.worst.done}/{stats.worst.of}</span></div>}
        </div>
      )}
      {stats.boxes && (
        <Section title="Tu tiempo" foot={stats.boxes.rhythm.length ? undefined : 'Cuando termines lo mismo 3 veces con el reloj, aquí verás cuánto tardas de verdad.'}>
          <div className="list">
            <div className="row"><span className="row-main"><span className="row-title">Lo que empezaste con reloj y acabaste</span></span><span className="row-trail num">{stats.boxes.done}/{stats.boxes.total}</span></div>
            {stats.boxes.rhythm.map((r) => <div key={r.name} className="row"><span className="row-main"><span className="row-title">{r.name}</span><span className="row-sub">{r.text}</span></span></div>)}
          </div>
        </Section>
      )}
    </>
  )
}

function CommentView({ comment }: { comment: NonNullable<WeekReview['comment']> }) {
  return (
    <article className="reply">
      <MentaxHead label="Lo que opina Mentax" />
      {paragraphs(comment.comentario).map((p, i) => <p key={i}>{p}</p>)}
      {comment.frase && <p className="reply-phrase">{comment.frase}</p>}
    </article>
  )
}

/** El repaso del domingo en 4 pasos y, al final, el compromiso con la huella. */
export function ReviewFlow({ data, week, onClose, notify }: { data: AppData; week: string; onClose: () => void; notify: (m: string) => void }) {
  const existing = data.reviews.find((r) => r.weekStart === week)
  const goalsOfWeek = useMemo(() => data.reviews.find((r) => r.weekStart === addDays(week, -7) && r.committedAt)?.nextGoals ?? [], [data.reviews, week])
  const stats = useMemo(() => weekStats({ weekStart: week, today: data.today, logs: data.days, tasks: data.tasks, completions: data.completions, weekGoals: goalsOfWeek, boxes: data.boxes }), [week, data.today, data.days, data.tasks, data.completions, goalsOfWeek, data.boxes])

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
  const [nextHelp, setNextHelp] = useState(existing?.nextHelp ?? '')
  // La red local también aquí (auditoría 2026-12, S-2): lo que escribes el domingo se mira igual que la noche.
  const minor = (data.me?.age ?? 18) < 18
  const selfKinds = riskKinds(selfText)
  const nextKinds = riskKinds(nextText)
  const [goalsBusy, setGoalsBusy] = useState(false)
  const [goalsNote, setGoalsNote] = useState('')
  const [newGoal, setNewGoal] = useState('')
  const [committing, setCommitting] = useState(false)

  const draft = useCallback(
    (over: Partial<Draft> = {}): Draft => ({ weekStart: week, selfText: selfText.trim(), stats, ...(comment ? { comment } : {}), nextText: nextText.trim(), ...(nextComment ? { nextComment } : {}), ...(nextHelp ? { nextHelp } : {}), nextGoals: goals, ...over }),
    [week, selfText, stats, comment, nextText, nextComment, nextHelp, goals],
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
      setNextHelp(result.ayuda ?? '')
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

  let foot: React.ReactNode = null
  if (step === 1) foot = <button type="button" className="btn-primary" disabled={!selfText.trim()} onClick={() => setStep(2)}>Ver mis datos</button>
  else if (step === 2) foot = <button type="button" className="btn-primary" onClick={toStep3}>¿Qué opina Mentax?</button>
  else if (step === 3) foot = <button type="button" className="btn-primary" disabled={commentBusy} onClick={() => setStep(4)}>{comment ? 'Siguiente' : 'Seguir sin su opinión'}</button>
  else foot = <button type="button" className="btn-primary" disabled={goals.length === 0 || goalsBusy} onClick={() => setCommitting(true)}>Comprometerme</button>

  return (
    <div className="layer review" role="dialog" aria-modal="true" aria-label="Repaso de la semana">
      <header className="review-head">
        <BackButton onClick={back} label={step === 1 ? 'Cerrar' : 'Paso anterior'} />
        <div className="review-steps" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step} aria-label={`Paso ${step} de 4`}>
          {[1, 2, 3, 4].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}
        </div>
      </header>

      <div className="layer-body" key={step}>
        <p className="kicker">Repaso de la semana · {weekRange(week)}</p>

        {step === 1 && (
          <>
            <h1 className="review-title">¿Cómo crees que te ha ido la semana?</h1>
            <p className="review-sub">Escríbelo como lo pienses. Ni mejor ni peor de lo que fue.</p>
            <div className="write-paper">
              <textarea className="night-text" aria-label="Cómo te ha ido la semana" rows={7} value={selfText} onChange={(e) => setSelfText(e.target.value)} placeholder="Creo que…" maxLength={3000} autoFocus />
            </div>
            {selfKinds.length > 0 && <CrisisCard minor={minor} kinds={selfKinds} />}
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="review-title">Tus datos de la semana</h1>
            <StatsView stats={stats} />
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="review-title">Lo que opina Mentax</h1>
            {commentBusy && (
              <div className="reply" role="status">
                <MentaxHead label="Lo que opina Mentax" />
                <p className="chat-line typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>
              </div>
            )}
            {!commentBusy && (comment?.ayuda || selfKinds.length > 0) && <CrisisCard minor={minor} message={comment?.ayuda} kinds={selfKinds} />}
            {!commentBusy && comment && <CommentView comment={comment} />}
            {!commentBusy && commentError && <Notice text={commentError} action="Reintentar" onAction={() => void loadComment()} />}
            {!commentBusy && commentError && selfKinds.length === 0 && <HelpHint />}
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="review-title">¿Qué quieres cumplir la semana que viene?</h1>
            <div className="write-paper">
              <textarea className="night-text" style={{ minHeight: 96 }} aria-label="Qué quieres cumplir" rows={3} value={nextText} onChange={(e) => setNextText(e.target.value)} placeholder="Por ejemplo: entrenar 3 días y acostarme antes de las 12 entre semana." maxLength={1500} />
            </div>
            {(nextHelp || nextKinds.length > 0) && <CrisisCard minor={minor} message={nextHelp || null} kinds={nextKinds} />}
            {(goalsStale || goals.length === 0) && (
              <button type="button" className="btn-secondary" style={{ marginTop: -12 }} disabled={!nextText.trim() || goalsBusy} onClick={() => void collectGoals()}>
                {goalsBusy ? 'Mentax lo está mirando…' : goals.length ? 'Volver a recogerlo' : 'Que Mentax lo recoja'}
              </button>
            )}

            {!goalsBusy && goals.length > 0 && (
              <>
                {nextComment ? (
                  <div className="reply">
                    <MentaxHead />
                    {paragraphs(nextComment).map((p, i) => <p key={i}>{p}</p>)}
                  </div>
                ) : null}
                <Section title="Tus objetivos de la semana" meta={`${goals.length} de ${MAX_GOALS}`} foot={!nextComment && goalsNote ? goalsNote.replace(/ Revísalo:$/, '') : undefined}>
                  <div className="list">
                    {goals.map((g) => (
                      <div key={g.id} className="row">
                        <span className="row-main"><span className="row-title">{g.text}</span></span>
                        <button type="button" className="remove-btn" onClick={() => setGoals((list) => list.filter((x) => x.id !== g.id))} aria-label={`Quitar «${g.text}»`}>
                          <X size={18} strokeWidth={2} aria-hidden />
                        </button>
                      </div>
                    ))}
                    {goals.length < MAX_GOALS && (
                      <div className="row add-row">
                        <input aria-label="Añadir un objetivo" placeholder="Añadir otro…" value={newGoal} onChange={(e) => setNewGoal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} maxLength={90} />
                        <button type="button" onClick={addGoal} disabled={!newGoal.trim()} aria-label="Añadir"><Plus size={18} strokeWidth={2.4} aria-hidden /></button>
                      </div>
                    )}
                  </div>
                </Section>
              </>
            )}
          </>
        )}
      </div>
      <div className="layer-foot">{foot}</div>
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
  // El disco (140 px) tiene que tapar toda la ventana, también en un monitor ancho.
  const fullScale = typeof window === 'undefined' ? 14 : Math.max(14, (Math.hypot(window.innerWidth / 2, window.innerHeight) * 2.1) / 140)
  const scale = covered ? fullScale : p * fullScale
  const mouse = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

  return (
    <div className={`layer commitment ${phase === 'leaving' ? 'leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Tu compromiso">
      {!covered && (
        <span className="commit-back" style={{ opacity: Math.max(0, 1 - p * 3) }}><BackButton onClick={onBack} label="Volver al repaso" /></span>
      )}
      <div className="commit-intro" style={{ opacity: Math.max(0, 1 - p * 2.2) }}>
        <p className="kicker">Tu compromiso</p>
        <h1>¿Te comprometes a cumplir esto esta semana?</h1>
        <div className="list">{goals.map((g, i) => <div key={i} className="row"><span className="row-main"><span className="row-title">{g}</span></span></div>)}</div>
      </div>

      <div className="commit-pad">
        {phase === 'idle' && <i className="commit-pulse" aria-hidden />}
        <i className="commit-disc-bg" aria-hidden />
        <i className={`commit-disc ${phase === 'holding' ? 'holding' : ''}`} style={{ transform: `scale(${scale})` }} aria-hidden />
        <button
          type="button"
          className={`commit-print ${p > 0.05 ? 'lit' : ''}`}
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
            <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              {RIDGES.map((r, i) => <path key={i} d={r.d} opacity={r.o} />)}
            </g>
          </svg>
        </button>
        <p className={`commit-hint ${p > 0.3 ? 'lit' : ''}`} style={{ opacity: covered ? 0 : 1 }}>{phase === 'holding' ? 'Sigue, no sueltes…' : mouse ? 'Mantén pulsada la huella' : 'Mantén el dedo en la huella'}</p>
      </div>

      {covered && (
        <div className="commit-done" role="status">
          <svg width="68" height="68" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M7 12.5l3.2 3.2L17 9" /></svg>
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
      {review.selfText && (
        <article className="my-night">
          <div className="entry-head"><span className="entry-label">Lo que pensabas</span></div>
          {paragraphs(review.selfText).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
        </article>
      )}
      <StatsView stats={review.stats} />
      {review.comment && <CommentView comment={review.comment} />}
      {review.nextGoals.length > 0 && (
        <Section title="Te comprometiste a" meta={`${review.nextGoals.filter((g) => g.done).length} de ${review.nextGoals.length}`}>
          <div className="list with-lead">
            {review.nextGoals.map((g) => (
              <div key={g.id} className={`row ${g.done ? 'is-done' : ''}`}>
                <span className="box">{g.done && <Check />}</span>
                <span className="row-main"><span className="row-title">{g.text}</span></span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
