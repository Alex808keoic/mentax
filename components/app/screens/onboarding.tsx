'use client'

import { useEffect, useRef, useState } from 'react'
import { AREA_IDS, AREA_LABEL, HORIZONS, HORIZON_LABEL, HORIZON_RANGE, MOMENT_LABEL, type AreaId, type Horizon } from '@/lib/model'
import { firstTaskFor } from '@/lib/plan/proposals'
import { FIRST_TASKS_MAX, finishOnboarding } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { Check } from '../ui'
import { useEcosystem } from '@/components/mentax/ecosystem'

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

const CHECKS = ['Mirando lo que quieres mejorar', 'Preparando tus primeras tareas', 'Ajustando cómo te voy a hablar']
const LAST_QUESTION = 5

const toMinutes = (t: string) => {
  const [h, m] = (t || '00:00').split(':').map(Number)
  return h * 60 + m
}

function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
}

/** Las preguntas iniciales (unos 5 minutos): nombre, edad, horario, áreas y objetivos. Luego prepara el plan. */
export function Onboarding() {
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const [name, setName] = useState('')
  const [age, setAge] = useState(16)
  const [wake, setWake] = useState('07:30')
  const [sleep, setSleep] = useState('23:30')
  const [areas, setAreas] = useState<AreaId[]>([])
  const [goalText, setGoalText] = useState('')
  const [horizon, setHorizon] = useState<Horizon>('short')
  const [goals, setGoals] = useState<{ title: string; horizon: Horizon }[]>([])
  const [checked, setChecked] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const go = (next: number) => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setDir(next > step ? 1 : -1)
    setStep(next)
    setChecked(0)
    if (next === 6) {
      ;[700, 1400, 2100].forEach((ms, i) => timers.current.push(setTimeout(() => setChecked(i + 1), ms)))
      timers.current.push(setTimeout(() => { setDir(1); setStep(7) }, 2900))
    }
  }
  useBackLayer(step >= 1 && step <= LAST_QUESTION, () => go(step - 1))

  const cleanName = name.trim()
  const valid = step === 1 ? cleanName.length > 0 : step === 4 ? areas.length > 0 : true
  const next = () => {
    if (valid) go(step + 1)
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

  const preview = areas.slice(0, FIRST_TASKS_MAX).map((a) => firstTaskFor(a)).filter((t) => !!t).map((t) => ({ title: t.normal, when: `${MOMENT_LABEL[t.moment]} · cada día` }))
  if (goals[0]) preview.push({ title: `20 minutos para «${goals[0].title}»`, when: 'Tarde · tu objetivo' })

  const finish = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      // Si quedó un objetivo escrito sin añadir, también cuenta.
      const all = goalText.trim() ? [...goals, { title: goalText.trim(), horizon }] : goals
      await finishOnboarding({ name: cleanName, age, wake, sleep, areas, goals: all })
    } catch {
      setError('No se ha podido guardar. Inténtalo otra vez.')
      setSaving(false)
    }
  }

  const anim = dir > 0 ? 'from-right' : 'from-left'
  const showChrome = step >= 1 && step <= LAST_QUESTION

  return (
    <div className="onb">
      {showChrome && (
        <header className="onb-top">
          <button type="button" className="icon-round" onClick={() => go(step - 1)} aria-label="Pregunta anterior">
            <Icon d="M15 18l-6-6 6-6" />
          </button>
          <div className="onb-bar"><i style={{ width: `${(step / LAST_QUESTION) * 100}%` }} /></div>
          <span className="onb-count">{step} de {LAST_QUESTION}</span>
        </header>
      )}

      <section key={step} className={`onb-step ${anim}`}>
        {step === 0 && (
          <div className="onb-hello">
            <div className="onb-logo" aria-hidden><span className="halo" /><span className="halo h2" /><img src="/mentax-cerebro.png" alt="" /></div>
            <h1>Hola, soy Mentax</h1>
            <p>Te ayudo a tener una rutina que te haga mejor, a conocerte de verdad y a ver la vida con otros ojos.</p>
            <span className="onb-pill">5 preguntas · unos 5 minutos</span>
            <button type="button" className="btn-primary" onClick={() => go(1)}>Empezar</button>
            <RestoreLink />
          </div>
        )}

        {step === 1 && (
          <>
            <h1>¿Cómo te llamas?</h1>
            <p className="onb-sub">Así sabré cómo dirigirme a ti.</p>
            <input className="onb-input" aria-label="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && next()} placeholder="Tu nombre" maxLength={40} autoFocus autoComplete="given-name" />
            {cleanName && <p className="onb-hint">Encantado, {cleanName}.</p>}
          </>
        )}

        {step === 2 && (
          <>
            <h1>¿Cuántos años tienes, {cleanName}?</h1>
            <p className="onb-sub">Para hablarte como habla la gente de tu edad, sin sonar a robot.</p>
            <div className="onb-age">
              <button type="button" onClick={() => setAge((a) => Math.max(10, a - 1))} aria-label="Un año menos">−</button>
              <div><b key={age}>{age}</b><span>años</span></div>
              <button type="button" onClick={() => setAge((a) => Math.min(99, a + 1))} aria-label="Un año más">+</button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1>¿Cómo es tu día?</h1>
            <p className="onb-sub">Con esto reparto tus tareas entre mañana, tarde y noche.</p>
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
          </>
        )}

        {step === 4 && (
          <>
            <h1>¿Qué quieres mejorar?</h1>
            <p className="onb-sub">Elige las que quieras. Con esto preparo tus primeras tareas, y siempre podrás borrarlas.</p>
            <div className="onb-areas">
              {AREA_IDS.map((a, i) => {
                const on = areas.includes(a)
                return (
                  <button key={a} type="button" className={on ? 'on' : ''} aria-pressed={on} style={{ animationDelay: `${0.2 + i * 0.05}s` }} onClick={() => setAreas((list) => (on ? list.filter((x) => x !== a) : [...list, a]))}>
                    <Icon d={AREA_ICON[a]} />
                    <span>{AREA_LABEL[a]}</span>
                    {on && <span className="tick"><Check size={11} /></span>}
                  </button>
                )
              })}
            </div>
            <p className="onb-hint">{areas.length === 0 ? 'Elige al menos una' : areas.length === 1 ? '1 elegida' : `${areas.length} elegidas`}</p>
          </>
        )}

        {step === 5 && (
          <>
            <h1>¿Tienes ya algún objetivo?</h1>
            <p className="onb-sub">Si lo tienes, apúntalo y te propondré tareas para acercarte. Si no, puedes saltarlo.</p>
            <div className="onb-goal">
              <input className="onb-input" aria-label="Tu objetivo" value={goalText} onChange={(e) => setGoalText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} placeholder="Por ejemplo: aprobar el carnet" maxLength={80} />
              <div className="onb-horizons">
                {HORIZONS.map((h) => (
                  <button key={h} type="button" className={horizon === h ? 'on' : ''} aria-pressed={horizon === h} onClick={() => setHorizon(h)}>
                    <b>{HORIZON_LABEL[h]}</b><span>{HORIZON_RANGE[h]}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="btn-soft" onClick={addGoal} disabled={!goalText.trim()}>+ Añadir objetivo</button>
            </div>
            {goals.map((g, i) => (
              <div key={i} className="onb-goal-row">
                <span className="tick"><Check size={11} /></span>
                <span><b>{g.title}</b><span>Plazo {HORIZON_LABEL[g.horizon].toLowerCase()} · {HORIZON_RANGE[g.horizon]}</span></span>
              </div>
            ))}
          </>
        )}

        {step === 6 && (
          <div className="onb-center">
            <div className="onb-spinner" aria-hidden><img src="/mentax-cerebro.png" alt="" /></div>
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
        )}

        {step === 7 && (
          <div className="onb-done">
            <div className="onb-done-badge" aria-hidden><Check size={30} /></div>
            <h1>Todo listo, {cleanName}</h1>
            <p className="onb-sub">Te he preparado tus primeras tareas. Puedes cambiarlas o borrarlas cuando quieras.</p>
            <div className="onb-preview">
              {preview.map((t, i) => (
                <div key={t.title} style={{ animationDelay: `${0.35 + i * 0.1}s` }}>
                  <span className="dot" />
                  <span><b>{t.title}</b><span>{t.when}</span></span>
                  <span className="tag tag-mentax">Mentax</span>
                </div>
              ))}
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="button" className="btn-primary" onClick={finish} disabled={saving}>{saving ? 'Guardando…' : 'Ver mi día'}</button>
          </div>
        )}
      </section>

      {showChrome && (
        <footer className="onb-nav">
          {step === LAST_QUESTION && goals.length === 0 && !goalText.trim() && <button type="button" className="btn-link" onClick={next}>Saltar por ahora</button>}
          <button type="button" className="onb-next" onClick={next} disabled={!valid} aria-label="Continuar">
            <Icon d="M5 12h14M13 6l6 6-6 6" />
          </button>
        </footer>
      )}
    </div>
  )
}

/** «¿Ya usas Mentax?»: entra con Google y recupera tu copia de la nube. */
function RestoreLink() {
  const eco = useEcosystem()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button
        type="button"
        className="btn-link"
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
        ¿Ya usas Mentax? Recupera tus datos
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  )
}
