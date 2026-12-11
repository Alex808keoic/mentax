'use client'

import { useState } from 'react'
import { Minus, Plus, Target, X } from 'lucide-react'
import type { DayKey, Objective } from '@/lib/model'
import { CHECK_EVERY_TEXT, checkinSub, HORIZON_KICKER } from '@/lib/plan/checkin'
import { checkObjective } from '@/lib/store/db'
import { celebrate } from './confetti'
import { Sheet } from './ui'

/** «¿Has completado esta misión?»: sí (con confeti) o todavía no (se vuelve a preguntar pasado su plazo). */
export function CheckinSheet({ objective, today, onClose, notify }: { objective: Objective; today: DayKey; onClose: () => void; notify: (m: string) => void }) {
  const [now] = useState(() => Date.now())
  const counted = objective.kind === 'count'
  const target = objective.target ?? 1
  const [current, setCurrent] = useState(objective.current ?? 0)
  const [saving, setSaving] = useState(false)
  const later = CHECK_EVERY_TEXT[objective.horizon]

  const answer = async (outcome: Parameters<typeof checkObjective>[1]) => {
    if (saving) return
    setSaving(true)
    const result = await checkObjective(objective.id, outcome)
    onClose()
    if (result === 'done') {
      celebrate()
      notify('¡Misión cumplida! Objetivo conseguido.')
    } else if (counted) notify(`Apuntado: ${current} de ${target}. Te vuelvo a preguntar ${later}.`)
    else notify(`Sin prisa. Te vuelvo a preguntar ${later}.`)
  }

  return (
    <Sheet label="¿Has completado esta misión?" onClose={onClose}>
      <button type="button" className="icon-btn checkin-close" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      <div className="study-ask checkin">
        <span className="study-ask-icon" aria-hidden><Target size={28} strokeWidth={2} /></span>
        <p className="kicker">{HORIZON_KICKER[objective.horizon]}</p>
        <h2>{counted ? '¿Cuánto llevas de esta misión?' : '¿Has completado esta misión?'}</h2>
        <div className="checkin-goal">
          <b>{objective.title}</b>
          <span>{checkinSub(objective, today, now)}</span>
        </div>

        {counted ? (
          <>
            <div className="screen-stepper checkin-stepper">
              <button type="button" onClick={() => setCurrent((c) => Math.max(0, c - 1))} aria-label="Uno menos"><Minus size={22} strokeWidth={2.2} /></button>
              <div className="ok">
                <b key={current}>{current}<small> / {target}</small></b>
                <span>{current >= target ? '¡Meta alcanzada!' : `Te faltan ${target - current}`}</span>
              </div>
              <button type="button" onClick={() => setCurrent((c) => Math.min(target, c + 1))} aria-label="Uno más"><Plus size={22} strokeWidth={2.2} /></button>
            </div>
            <button type="button" className="btn-primary" onClick={() => void answer({ current })} disabled={saving}>Guardar</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-primary" onClick={() => void answer({ done: true })} disabled={saving}>¡Sí, lo he conseguido!</button>
            <button type="button" className="btn-secondary" onClick={() => void answer({ done: false })} disabled={saving}>Todavía no</button>
          </>
        )}
      </div>
    </Sheet>
  )
}
