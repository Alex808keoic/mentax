'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CalendarCheck, Lock, Moon, Plus, Sparkles, Target, UserRound } from 'lucide-react'
import { AREA_IDS, AREA_LABEL, HORIZONS, HORIZON_LABEL, HORIZON_RANGE, MOMENT_LABEL, type AreaId, type Horizon, type NightMinutes } from '@/lib/model'
import { firstTaskFor } from '@/lib/plan/proposals'
import {
  BARRIERS,
  DAILY_MINUTES,
  ENERGIES,
  firstTasksFor,
  MOOD_OPTIONS,
  MOTIVATORS,
  NIGHT_OPTIONS,
  OCCUPATIONS,
  STRENGTHS,
  STRUGGLES,
  SUPPORTS,
  type DailyMinutes,
  type Energy,
  type Occupation,
  type Support,
} from '@/lib/plan/profile'
import { AREA_QUESTIONS, easyAreas, keepAreas, MAX_AREAS, preferredTemplates, screenGoalHours, type AreaAnswers } from '@/lib/plan/area-questions'
import { screenTaskTitle, startLimit } from '@/lib/plan/screen'
import { FIRST_TASKS_MAX, finishOnboarding, saveVisionRead } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { Check } from '../ui'
import { Chips, Choice } from '../choices'
import { useEcosystem } from '@/components/mentax/ecosystem'
import { MAX_VISION, readFits, type VisionRead } from '@/lib/plan/vision'
import { VISION_HINT, VISION_SUB, VISION_TITLE, VisionReadCard } from '../vision'
import { readVision } from '@/lib/ai/client'
import { DIRECTNESS_FOR, profileLines } from '@/lib/plan/profile'

const AREA_ICON: Record<AreaId, string> = {
  health: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  sport: 'M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12',
  sleep: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  study: 'M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 11a3 3 0 1 0 0-6M21 20c0-2.5-1.8-4.3-4-4.8',
  money: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.1-.5-2.6-1.5M12 6.5v1.5M12 16v1.5',
  mind: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8M9 9.5h.01M15 9.5h.01',
  habits: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM4 4l16 16',
}

/** Lo que hace Mentax, como en la bienvenida de Finax y Axthletics. */
const INTRO_POINTS = [
  { icon: CalendarCheck, title: 'Tu plan de cada día', text: 'Tareas para mañana, tarde y noche que cambian según cómo vas.' },
  { icon: Moon, title: 'Tu reflexión de la noche', text: 'Cuentas tu día y Mentax te contesta como alguien que te conoce.' },
  { icon: UserRound, title: 'Conocerte de verdad', text: 'Tus virtudes, lo que puedes mejorar y tus patrones, sin adornos.' },
  { icon: Target, title: 'Tus objetivos', text: 'Un paso cada día y un repaso el domingo para ver cómo vas.' },
  { icon: Lock, title: 'Tus datos, tuyos', text: 'Se guardan en tu móvil, y en tu cuenta si entras con Google.' },
]

/** Las preguntas, por bloques. El bloque sale encima de cada una, como antetítulo. */
const QUESTIONS = [
  { id: 'name', block: 'Tú' },
  { id: 'age', block: 'Tú' },
  { id: 'occupation', block: 'Tú' },
  { id: 'schedule', block: 'Tu día' },
  { id: 'energy', block: 'Tu día' },
  { id: 'minutes', block: 'Tu día' },
  { id: 'mood', block: 'Ahora mismo' },
  { id: 'struggles', block: 'Ahora mismo' },
  { id: 'areas', block: 'Ahora mismo' },
  { id: 'barriers', block: 'Cómo eres' },
  { id: 'motivators', block: 'Cómo eres' },
  { id: 'strengths', block: 'Cómo eres' },
  { id: 'support', block: 'Cómo eres' },
  { id: 'vision', block: 'Hacia dónde' },
  { id: 'goals', block: 'Hacia dónde' },
  { id: 'night', block: 'Hacia dónde' },
  { id: 'about', block: 'Hacia dónde' },
] as const
type QuestionId = (typeof QUESTIONS)[number]['id'] | 'area'
/** Un paso: una pregunta fija o la pantalla de un área elegida (sus preguntas propias). */
type Step = { id: QuestionId; block: string; area?: AreaId }

const CHECKS = ['Mirando lo que te cuesta y lo que te mueve', 'Preparando tus primeras tareas', 'Ajustando cómo te voy a hablar']

const toMinutes = (t: string) => {
  const [h, m] = (t || '00:00').split(':').map(Number)
  return h * 60 + m
}

function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
}

function Wordmark() {
  return (
    <span className="wordmark">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mentax-cerebro.png" alt="" aria-hidden />
      <span>mentax</span>
    </span>
  )
}

/**
 * La primera vez: dos pantallas de bienvenida (como Finax y Axthletics) y 17 preguntas por bloques, las que haría
 * alguien especializado en hábitos y reflexión. Luego prepara el plan.
 *
 * Pasos: -2 bienvenida · -1 qué hace Mentax · 0…16 preguntas (más una por área elegida) · luego preparando y listo.
 */
export function Onboarding() {
  const [step, setStep] = useState(-2)
  const [dir, setDir] = useState<1 | -1>(1)
  const [name, setName] = useState('')
  const [age, setAge] = useState(16)
  const [occupation, setOccupation] = useState<Occupation>()
  const [wake, setWake] = useState('07:30')
  const [sleep, setSleep] = useState('23:30')
  const [energy, setEnergy] = useState<Energy>()
  const [dailyMinutes, setDailyMinutes] = useState<DailyMinutes>()
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5>()
  const [struggles, setStruggles] = useState<string[]>([])
  const [areas, setAreas] = useState<AreaId[]>([])
  const [barriers, setBarriers] = useState<string[]>([])
  const [motivators, setMotivators] = useState<string[]>([])
  const [strengths, setStrengths] = useState<string[]>([])
  const [support, setSupport] = useState<Support>()
  const [goalText, setGoalText] = useState('')
  const [horizon, setHorizon] = useState<Horizon>('short')
  const [goals, setGoals] = useState<{ title: string; horizon: Horizon }[]>([])
  const [nightMinutes, setNightMinutes] = useState<NightMinutes>()
  const [about, setAbout] = useState('')
  const [vision, setVision] = useState('')
  /** Lo que Mentax ve en tu visión (se pide al darle a «Continuar» y se guarda al terminar). */
  const [read, setRead] = useState<VisionRead | null>(null)
  const [reading, setReading] = useState(false)
  const [checked, setChecked] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [areaAnswers, setAreaAnswers] = useState<AreaAnswers>({})
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  // Después de «¿Qué quieres mejorar?», una pantalla por cada área elegida, en el orden en que las elegiste.
  const steps = useMemo<Step[]>(() => {
    const at = QUESTIONS.findIndex((q) => q.id === 'areas') + 1
    const extra: Step[] = areas.map((area) => ({ id: 'area', block: AREA_LABEL[area], area }))
    return [...QUESTIONS.slice(0, at), ...extra, ...QUESTIONS.slice(at)]
  }, [areas])
  const TOTAL = steps.length

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const go = (next: number) => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setDir(next > step ? 1 : -1)
    setStep(next)
    setChecked(0)
    if (next === TOTAL) {
      ;[700, 1400, 2100].forEach((ms, i) => timers.current.push(setTimeout(() => setChecked(i + 1), ms)))
      timers.current.push(setTimeout(() => { setDir(1); setStep(TOTAL + 1) }, 2900))
    }
  }
  // La bienvenida es la raíz: desde ella, «atrás» sale de la app.
  useBackLayer(step >= -1 && step < TOTAL, () => go(step - 1))

  const current: Step | null = step >= 0 && step < TOTAL ? steps[step] : null
  const question: QuestionId | null = current?.id ?? null
  const area = current?.area
  const answerOf = (a: AreaId, q: string) => areaAnswers[a]?.[q] ?? []
  const setAnswer = (a: AreaId, q: string, v: string[]) => setAreaAnswers((all) => ({ ...all, [a]: { ...all[a], [q]: v } }))
  const cleanName = name.trim()

  /** Qué hace falta para seguir. Las de elegir varias son opcionales (se pueden saltar). */
  const valid = (() => {
    switch (question) {
      case 'name': return cleanName.length > 0
      case 'occupation': return !!occupation
      case 'energy': return !!energy
      case 'minutes': return !!dailyMinutes
      case 'mood': return !!mood
      case 'areas': return areas.length > 0
      case 'support': return !!support
      case 'night': return nightMinutes !== undefined
      default: return true
    }
  })()
  const optional = question === 'area' || question === 'struggles' || question === 'barriers' || question === 'motivators' || question === 'strengths' || question === 'goals' || question === 'about' || question === 'vision'
  const empty =
    (question === 'area' && !!area && !Object.values(areaAnswers[area] ?? {}).some((v) => v.length > 0)) ||
    (question === 'struggles' && !struggles.length) ||
    (question === 'barriers' && !barriers.length) ||
    (question === 'motivators' && !motivators.length) ||
    (question === 'strengths' && !strengths.length) ||
    (question === 'goals' && !goals.length && !goalText.trim()) ||
    (question === 'about' && !about.trim()) ||
    (question === 'vision' && !vision.trim())
  const next = () => {
    if (!valid || reading) return
    // Tras escribir la vida que quieres, Mentax la lee y te dice un poco cómo eres (sin conexión, se sigue).
    if (question === 'vision' && vision.trim() && !readFits(read, vision)) {
      void readNow()
      return
    }
    go(step + 1)
  }

  const readNow = async () => {
    setReading(true)
    try {
      setRead(
        await readVision({
          nombre: cleanName,
          edad: age,
          directo: support ? DIRECTNESS_FOR[support] : 4,
          areas: areas.map((a) => AREA_LABEL[a]),
          levanta: wake,
          acuesta: sleep,
          vida: vision.trim().slice(0, MAX_VISION),
          sobre: profileLines({ occupation, energy, dailyMinutes, mood, struggles, barriers, motivators, strengths, support, areaAnswers: keepAreas(areaAnswers, areas) }),
        }),
      )
    } catch {
      go(step + 1)
    } finally {
      setReading(false)
    }
  }

  const sleepMinutes = ((toMinutes(wake) - toMinutes(sleep)) % 1440 + 1440) % 1440
  const sleepText = `${Math.floor(sleepMinutes / 60)} h${sleepMinutes % 60 ? ` ${sleepMinutes % 60} min` : ''}`
  const sleepNote = sleepMinutes < 420 ? 'Es un poco justo: lo tendremos en cuenta.' : sleepMinutes > 600 ? 'Bastante: igual podemos aprovechar mejor las mañanas.' : 'Bien, es un buen descanso.'

  const addGoal = () => {
    const title = goalText.trim()
    if (!title) return
    setGoals((g) => [...g, { title, horizon }])
    setGoalText('')
  }

  const firsts = firstTasksFor({ dailyMinutes }, FIRST_TASKS_MAX)
  const chosenAnswers = keepAreas(areaAnswers, areas)
  const easy = new Set(easyAreas(chosenAnswers))
  const preview = areas.slice(0, firsts).map((a) => firstTaskFor(a, preferredTemplates(a, chosenAnswers))).filter((t) => !!t).map((t) => ({ title: easy.has(t.area) ? t.easy : t.normal, when: `${MOMENT_LABEL[t.moment]} · cada día` }))
  const screenHours = screenGoalHours(areas, chosenAnswers)
  if (screenHours !== null) preview.push({ title: screenTaskTitle(startLimit(chosenAnswers.habits?.screen?.[0], screenHours)), when: `Noche · cada día, hasta llegar a ${screenHours} h` })
  const allGoals = goalText.trim() ? [...goals, { title: goalText.trim(), horizon }] : goals
  if (allGoals[0]) preview.push({ title: `Un paso hacia «${allGoals[0].title}»`, when: 'Tarde · tu objetivo, distinto cada día' })

  const finish = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (readFits(read, vision)) await saveVisionRead(read)
      await finishOnboarding({
        name: cleanName,
        age,
        wake,
        sleep,
        areas,
        goals: allGoals,
        profile: { occupation, energy, dailyMinutes, mood, struggles, barriers, motivators, strengths, support, nightMinutes, about, ...(vision.trim() ? { vision: vision.trim().slice(0, MAX_VISION) } : {}), areaAnswers: chosenAnswers },
      })
    } catch {
      setError('No se ha podido guardar. Inténtalo otra vez.')
      setSaving(false)
    }
  }

  const anim = dir > 0 ? 'from-right' : 'from-left'

  // ── Bienvenida ──────────────────────────────────────────
  if (step < 0) {
    return (
      <div className="onb">
        <header className="onb-head">
          {step === -1 ? (
            <button type="button" className="onb-back" onClick={() => go(-2)} aria-label="Atrás"><ArrowLeft size={22} strokeWidth={1.9} aria-hidden /></button>
          ) : (
            <Wordmark />
          )}
          <button type="button" className="onb-skip" onClick={() => go(0)}>Saltar</button>
        </header>

        <section key={step} className={`onb-intro ${anim}`}>
          {step === -2 ? (
            <div className="onb-hello">
              <div className="onb-logo" aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/mentax-cerebro.png" alt="" />
              </div>
              <h1>Bienvenido a Mentax</h1>
              <p>Tu cabeza, en orden. Una rutina que te haga mejor, una reflexión cada noche para conocerte de verdad y una forma más positiva de ver tus días.</p>
            </div>
          ) : (
            <div className="onb-what">
              <h1>Qué hace Mentax</h1>
              <p className="onb-sub">Unas preguntas para conocerte y empiezas hoy mismo.</p>
              <ul className="onb-points">
                {INTRO_POINTS.map(({ icon: PointIcon, title, text }) => (
                  <li key={title}>
                    <span className="onb-point-icon" aria-hidden><PointIcon size={19} strokeWidth={1.9} /></span>
                    <span>
                      <b>{title}</b>
                      <span>{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <footer className="onb-foot">
          <div className="onb-dots" aria-hidden>
            {[-2, -1].map((i) => <span key={i} className={i === step ? 'on' : ''} />)}
          </div>
          <button type="button" className="btn-primary" onClick={() => go(step + 1)}>
            {step === -2 ? 'Empezar' : 'Conocerte'}
            <ArrowRight size={18} strokeWidth={2.2} aria-hidden />
          </button>
          {step === -2 && <RestoreLink />}
        </footer>
      </div>
    )
  }

  // ── Preparando y listo ──────────────────────────────────
  if (step >= TOTAL) {
    return (
      <div className="onb">
        <section key={step} className={`onb-step ${anim}`}>
          {step === TOTAL ? (
            <div className="onb-center">
              <div className="onb-spinner" aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/mentax-cerebro.png" alt="" />
              </div>
              <h1>Preparando tu plan, {cleanName}…</h1>
              <div className="onb-checks" role="status">
                {CHECKS.map((label, i) => (
                  <div key={label} className={checked > i ? 'ok' : ''}>
                    <span className="dot">{checked > i && <Check size={11} />}</span>
                    {label}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="onb-done">
              <div className="onb-done-badge" aria-hidden><Check size={30} /></div>
              <h1>Todo listo, {cleanName}</h1>
              <p className="onb-sub">Tus primeras tareas. Cada día Mentax añadirá otras según cómo vas, y puedes cambiarlas o borrarlas cuando quieras.</p>
              <div className="list with-lead onb-preview">
                {preview.map((t) => (
                  <div key={t.title} className="row">
                    <span className="box" />
                    <span className="row-main"><span className="row-title">{t.title}</span><span className="row-sub">{t.when}</span></span>
                  </div>
                ))}
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button type="button" className="btn-primary" onClick={finish} disabled={saving}>{saving ? 'Guardando…' : 'Ver mi día'}</button>
            </div>
          )}
        </section>
      </div>
    )
  }

  // ── Las preguntas ───────────────────────────────────────
  return (
    <div className="onb">
      <header className="onb-head">
        <button type="button" className="onb-back" onClick={() => go(step - 1)} aria-label="Pregunta anterior"><ArrowLeft size={22} strokeWidth={1.9} aria-hidden /></button>
        <span className="onb-count">{step + 1} de {TOTAL}</span>
      </header>
      <div className="onb-bar" aria-hidden><i style={{ transform: `scaleX(${(step + 1) / TOTAL})` }} /></div>

      <section key={step} className={`onb-step ${anim}`}>
        <p className="kicker">{steps[step].block}</p>

        {question === 'name' && (
          <Ask title="¿Cómo te llamas?" sub="Así sabré cómo dirigirme a ti.">
            <input className="onb-input" aria-label="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && next()} placeholder="Tu nombre" maxLength={40} autoFocus autoComplete="given-name" />
            {cleanName && <p className="onb-hint">Encantado, {cleanName}.</p>}
          </Ask>
        )}

        {question === 'age' && (
          <Ask title={`¿Cuántos años tienes, ${cleanName}?`} sub="Para hablarte como habla la gente de tu edad, sin sonar a robot.">
            <div className="onb-age">
              <button type="button" onClick={() => setAge((a) => Math.max(10, a - 1))} aria-label="Un año menos">−</button>
              <div><b key={age}>{age}</b><span>años</span></div>
              <button type="button" onClick={() => setAge((a) => Math.min(99, a + 1))} aria-label="Un año más">+</button>
            </div>
          </Ask>
        )}

        {question === 'occupation' && (
          <Ask title="¿A qué te dedicas?" sub="Tu día no es igual si estudias, trabajas o las dos cosas.">
            <Choice options={OCCUPATIONS} value={occupation} onPick={setOccupation} />
          </Ask>
        )}

        {question === 'schedule' && (
          <Ask title="¿Cómo es tu día?" sub="Con esto reparto tus tareas entre mañana, tarde y noche.">
            <label className="onb-time">
              <span className="onb-time-icon sun"><Icon d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2" size={20} /></span>
              <span>Me levanto a las</span>
              <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
            <label className="onb-time">
              <span className="onb-time-icon moon"><Icon d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" size={20} /></span>
              <span>Me acuesto a las</span>
              <input type="time" value={sleep} onChange={(e) => setSleep(e.target.value)} />
            </label>
            <p className="onb-note">Duermes unas <b>{sleepText}</b>. {sleepNote}</p>
          </Ask>
        )}

        {question === 'energy' && (
          <Ask title="¿Cuándo tienes más energía?" sub="Lo que más cuesta, mejor a esa hora.">
            <Choice options={ENERGIES} value={energy} onPick={setEnergy} />
          </Ask>
        )}

        {question === 'minutes' && (
          <Ask title="¿Cuánto tiempo al día puedes dedicar a tu rutina?" sub="Siendo realista. Mejor poco y cada día que mucho y dejarlo.">
            <Choice options={DAILY_MINUTES} value={dailyMinutes} onPick={setDailyMinutes} />
          </Ask>
        )}

        {question === 'mood' && (
          <Ask title="¿Cómo te sientes últimamente?" sub="Sin pensarlo mucho. Es tu punto de partida.">
            <div className="onb-moods" role="radiogroup" aria-label="Cómo te sientes">
              {MOOD_OPTIONS.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={mood === m.value} className={mood === m.value ? 'on' : ''} onClick={() => setMood(m.value)}>
                  <span className="face" aria-hidden>{m.face}</span>
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
            {mood !== undefined && mood <= 2 && <p className="onb-note">Gracias por decirlo. Iremos con calma, y si algún día pesa demasiado, hablarlo con alguien de confianza ayuda.</p>}
          </Ask>
        )}

        {question === 'struggles' && (
          <Ask title="¿Qué te está costando más ahora mismo?" sub="Elige hasta 3. Por ahí empezaré.">
            <Chips options={STRUGGLES} value={struggles} onChange={setStruggles} max={3} />
          </Ask>
        )}

        {question === 'areas' && (
          <Ask title="¿Qué quieres mejorar?" sub={`Elige hasta ${MAX_AREAS}, las más importantes para ti. Después te preguntaré un poco de cada una.`}>
            <div className="onb-areas">
              {AREA_IDS.map((a, i) => {
                const on = areas.includes(a)
                const full = !on && areas.length >= MAX_AREAS
                return (
                  <button key={a} type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={full} style={{ animationDelay: `${0.2 + i * 0.05}s` }} onClick={() => setAreas((list) => (on ? list.filter((x) => x !== a) : [...list, a]))}>
                    <Icon d={AREA_ICON[a]} />
                    <span>{AREA_LABEL[a]}</span>
                    {on && <span className="tick"><Check size={11} /></span>}
                  </button>
                )
              })}
            </div>
            <p className="onb-hint">{areas.length === 0 ? `Elige al menos una, hasta ${MAX_AREAS}` : areas.length >= MAX_AREAS ? `${MAX_AREAS} de ${MAX_AREAS}: si quieres otra, quita una` : `${areas.length} de ${MAX_AREAS}`}</p>
          </Ask>
        )}

        {question === 'area' && area && (
          <Ask title={AREA_QUESTIONS[area].title} sub={AREA_QUESTIONS[area].sub}>
            {AREA_QUESTIONS[area].questions.map((q) => (
              <div key={q.id} className="onb-area-q">
                <h3>{q.title}</h3>
                {q.sub && <p className="onb-q-sub">{q.sub}</p>}
                {q.kind === 'single' ? (
                  <Choice options={q.options} value={answerOf(area, q.id)[0]} onPick={(v) => setAnswer(area, q.id, [v])} />
                ) : (
                  <Chips options={q.options} value={answerOf(area, q.id)} onChange={(v) => setAnswer(area, q.id, v)} max={q.max ?? 3} />
                )}
              </div>
            ))}
          </Ask>
        )}

        {question === 'barriers' && (
          <Ask title="Cuando has intentado tener una rutina, ¿qué ha pasado?" sub="Elige hasta 3. Saberlo me ayuda a que esta vez no te pase.">
            <Chips options={BARRIERS} value={barriers} onChange={setBarriers} max={3} />
          </Ask>
        )}

        {question === 'motivators' && (
          <Ask title="¿Qué te mueve a seguir?" sub="Elige hasta 3. Te hablaré de eso cuando cueste.">
            <Chips options={MOTIVATORS} value={motivators} onChange={setMotivators} max={3} />
          </Ask>
        )}

        {question === 'strengths' && (
          <Ask title="¿En qué eres bueno?" sub="Elige hasta 4. Sin vergüenza: también vamos a buscar lo bueno.">
            <Chips options={STRENGTHS} value={strengths} onChange={setStrengths} max={4} />
          </Ask>
        )}

        {question === 'support' && (
          <Ask title="Cuando no cumples algo, ¿qué te ayuda más?" sub="Es cómo empezaré a hablarte. Luego lo iré ajustando según te vea.">
            <Choice options={SUPPORTS} value={support} onPick={setSupport} />
          </Ask>
        )}

        {question === 'vision' && (
          <Ask title={VISION_TITLE} sub={VISION_SUB}>
            {reading ? (
              <div className="vision-reading" role="status">
                <span className="vision-reading-dot" aria-hidden />
                Mentax está leyendo lo que has escrito…
              </div>
            ) : readFits(read, vision) ? (
              <VisionReadCard read={read} onEdit={() => setRead(null)} />
            ) : (
              <>
                <textarea className="onb-input onb-textarea onb-vision" aria-label="La vida que quieres" value={vision} onChange={(e) => setVision(e.target.value)} placeholder={VISION_HINT} maxLength={MAX_VISION} rows={7} />
                <p className="onb-note"><Sparkles size={14} strokeWidth={2} aria-hidden /> Puedes cambiarlo cuando quieras en «Tú». Con esto, Mentax te dirá lo que ve en ti y te recomendará objetivos.</p>
              </>
            )}
          </Ask>
        )}

        {question === 'goals' && (
          <Ask title="¿Tienes ya algún objetivo?" sub={vision.trim() ? 'Algo concreto que te acerque a esa vida. Apúntalo y cada día te propondré un paso. Si no se te ocurre, sáltalo: Mentax te recomendará alguno.' : 'Si lo tienes, apúntalo y cada día te propondré un paso para acercarte. Si no, puedes saltarlo.'}>
            <div className="onb-goal">
              <input className="onb-input" aria-label="Tu objetivo" value={goalText} onChange={(e) => setGoalText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} placeholder="Por ejemplo: aprobar el carnet" maxLength={80} />
              <div className="onb-horizons">
                {HORIZONS.map((h) => (
                  <button key={h} type="button" className={horizon === h ? 'on' : ''} aria-pressed={horizon === h} onClick={() => setHorizon(h)}>
                    <b>{HORIZON_LABEL[h]}</b><span>{HORIZON_RANGE[h]}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="btn-secondary" onClick={addGoal} disabled={!goalText.trim()}><Plus size={18} strokeWidth={2.2} aria-hidden />Añadir objetivo</button>
            </div>
            {goals.map((g, i) => (
              <div key={i} className="onb-goal-row">
                <span className="tick"><Check size={11} /></span>
                <span><b>{g.title}</b><span>Plazo {HORIZON_LABEL[g.horizon].toLowerCase()} · {HORIZON_RANGE[g.horizon]}</span></span>
              </div>
            ))}
          </Ask>
        )}

        {question === 'night' && (
          <Ask title="¿Cuánto tiempo quieres para tu reflexión de la noche?" sub="Escribes cómo te ha ido el día y Mentax te contesta. Cada noche puedes cambiarlo.">
            <Choice options={NIGHT_OPTIONS.map((o) => ({ id: String(o.value), label: o.label, sub: o.sub }))} value={nightMinutes === undefined ? undefined : String(nightMinutes)} onPick={(v) => setNightMinutes(Number(v) as NightMinutes)} />
          </Ask>
        )}

        {question === 'about' && (
          <Ask title={`¿Algo más que quieras que sepa de ti, ${cleanName}?`} sub="Lo que quieras: algo que te importe, algo que estés pasando… Solo lo usa Mentax para entenderte mejor.">
            <textarea className="onb-input onb-textarea" aria-label="Algo más sobre ti" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Por ejemplo: este año tengo selectividad y me agobio fácil" maxLength={600} rows={4} />
            <p className="onb-note"><Sparkles size={14} strokeWidth={2} aria-hidden /> Se guarda en tu móvil y solo sale para que Mentax te conteste; no se guarda en ningún servidor.</p>
          </Ask>
        )}
      </section>

      <footer className="onb-foot">
        <button type="button" className="btn-primary" onClick={next} disabled={!valid || reading}>
          {optional && empty ? 'Saltar' : step === TOTAL - 1 ? 'Preparar mi plan' : 'Continuar'}
          <ArrowRight size={18} strokeWidth={2.2} aria-hidden />
        </button>
      </footer>
    </div>
  )
}

function Ask({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <>
      <h1>{title}</h1>
      <p className="onb-sub">{sub}</p>
      {children}
    </>
  )
}

/** «¿Ya usas Mentax?»: entra con Google y recupera tu copia de la nube. */
function RestoreLink() {
  const eco = useEcosystem()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Con sesión (es obligatoria para abrir Mentax, D-036 de AXIS) la copia de la nube ya se buscó al entrar.
  if (eco.account.status === 'signedIn') return null
  return (
    <>
      <button
        type="button"
        className="btn-link onb-restore"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          const failure = await eco.restoreWithGoogle()
          if (failure) {
            setError('No se ha podido entrar. Inténtalo de nuevo.')
            setBusy(false)
          }
        }}
      >
        {busy ? 'Abriendo Google…' : '¿Ya usas Mentax? Entrar con Google'}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  )
}
