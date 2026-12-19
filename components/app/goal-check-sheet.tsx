'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, ListChecks, RotateCw, X } from 'lucide-react'
import type { WeekGoal } from '@/lib/model'
import { AIUnavailableError, checkWeekGoal } from '@/lib/ai/client'
import { verdictLabel } from '@/lib/plan/goal-check'
import { weekdayIndex } from '@/lib/plan/schedule'
import { toggleWeekGoal } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { clock, paragraphs, shortDate } from './format'
import { Check, Chevron, Loading, MentaxHead, Notice, Sheet, tick } from './ui'

/**
 * «¿Lo has cumplido?»: al tocar un objetivo de la semana (no su casilla), Mentax mira tus noches y tu rutina de
 * esta semana y te dice si lo has cumplido, por qué y con qué pruebas. Si no tiene datos, dice que no lo sabe.
 * La casilla la sigues marcando tú: Mentax solo propone.
 */
export function GoalCheckSheet({ reviewWeek, goal, today, onClose, notify }: { reviewWeek: string; goal: WeekGoal; today: string; onClose: () => void; notify: (m: string) => void }) {
  useBackLayer(true, onClose)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = goal.check
  const started = useRef(false)

  const run = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      await checkWeekGoal(reviewWeek, goal, today)
    } catch (e) {
      setError(e instanceof AIUnavailableError ? e.message : 'Mentax no ha podido mirarlo ahora mismo. Inténtalo otra vez en un momento.')
    } finally {
      setBusy(false)
    }
  }, [reviewWeek, goal, today])

  // Al abrir, mira si no lo ha hecho todavía hoy (lo de días anteriores puede haber cambiado).
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!check || check.upTo !== today) void run()
  }, [check, today, run])

  const mark = async () => {
    if (!goal.done) tick()
    await toggleWeekGoal(reviewWeek, goal.id)
    notify(goal.done ? 'Desmarcado' : `Hecho: «${goal.text}». Bien.`)
  }

  const current = check

  return (
    <Sheet label="¿Lo has cumplido?" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>¿Lo has cumplido?</h2>
          <p>{goal.text}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      {busy && <Loading text="Mentax está mirando tus noches y tu rutina…" />}
      {!busy && error && <Notice text={error} action="Reintentar" onAction={() => void run()} />}

      {!busy && current && (
        <>
          <article className="reply goal-check">
            <MentaxHead />
            <span className={`verdict ${current.veredicto}`}>{verdictLabel(current.veredicto, current.weekOver)}</span>
            {paragraphs(current.explicacion).map((p, i) => <p key={i}>{p}</p>)}
          </article>

          {current.pruebas.length > 0 && (
            <section className="evidence" aria-label="En qué se basa">
              <h3>En qué me baso</h3>
              <ul>
                {current.pruebas.map((p, i) => (
                  <li key={i}>
                    <span className="evidence-icon" aria-hidden>{p.fuente === 'noche' ? <BookOpen size={16} /> : <ListChecks size={16} />}</span>
                    <span className="evidence-main">
                      <small>{shortDate(p.dia)} · {p.fuente === 'noche' ? 'tu reflexión' : 'tu rutina'}</small>
                      {p.fuente === 'noche' ? <q>{p.cita}</q> : <span>{p.cita} — <em className={p.hecha ? 'ok' : ''}>{p.hecha ? 'hecha' : 'sin marcar'}</em></span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="goal-check-note">
            Solo uso lo que has escrito en tus noches y tu rutina de esta semana, nada más. Lo miré {current.upTo === today ? `hoy a las ${clock(new Date(current.at))}` : `el ${shortDate(current.upTo).toLowerCase()}`}.
            {' '}<button type="button" className="btn-link small" onClick={() => void run()} disabled={busy}><RotateCw size={14} aria-hidden /> Volver a mirar</button>
          </p>
        </>
      )}

      <button type="button" className={!goal.done && current?.veredicto === 'cumplido' ? 'btn-primary' : 'btn-secondary'} onClick={() => void mark()}>
        {goal.done ? 'Desmarcarlo' : 'Marcarlo como cumplido'}
      </button>
    </Sheet>
  )
}

/** Un objetivo de la semana: la casilla lo marca; el resto abre «¿Lo has cumplido?». */
export function WeekGoalRow({ goal, today, popped, onToggle, onOpen }: { goal: WeekGoal; today: string; popped?: boolean; onToggle: () => void; onOpen: () => void }) {
  const sunday = weekdayIndex(today) === 6
  const seen = goal.check && goal.check.upTo === today ? goal.check : undefined
  const sub = seen ? `Mentax: ${verdictLabel(seen.veredicto, seen.weekOver).toLowerCase()}` : sunday ? '¿Lo has cumplido? Toca y Mentax lo mira' : 'Toca para ver cómo lo llevas'
  return (
    <div className={`row task ${goal.done ? 'is-done' : ''}`}>
      <button type="button" className="task-check" aria-pressed={goal.done} aria-label={goal.done ? `Desmarcar «${goal.text}»` : `Marcar «${goal.text}» como hecho`} onClick={onToggle}>
        <span className={`box ${popped ? 'pop' : ''}`}>{goal.done && <Check />}</span>
      </button>
      <button type="button" className="task-body" onClick={onOpen} aria-label={`¿Has cumplido «${goal.text}»? Que Mentax lo mire`}>
        <span className="row-main">
          <span className="row-title">{goal.text}</span>
          <span className={`row-sub ${seen ? `verdict-text ${seen.veredicto}` : sunday ? 'accent' : ''}`}>{sub}</span>
        </span>
        <Chevron />
      </button>
    </div>
  )
}
