'use client'

import { useMemo, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import type { BusySlot, DayKey, TimeBox } from '@/lib/model'
import { isHeavyDay } from '@/lib/plan/dayplan'
import { EXAM_MINUTES, examDays, examDoneDays, examNow, MAX_EXAM_BOXES, spreadBoxes, suggestedBoxes } from '@/lib/plan/exam-boxes'
import { shortDate, whenText, type StudyItem } from '@/lib/plan/study'
import { setExamBoxes } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { Sheet } from './ui'

/** Repartir un examen: cuántos ratos, de cuántos minutos y qué días. Tocar un día lo cambia. */
export function ExamSheet({ item, boxes, busy, today, onClose, notify }: { item: StudyItem; boxes: readonly TimeBox[]; busy: readonly BusySlot[]; today: DayKey; onClose: () => void; notify: (m: string) => void }) {
  useBackLayer(true, onClose)
  const days = useMemo(() => examDays(today, item.due), [today, item.due])
  const now = examNow(item, boxes, today)
  const spread = (n: number) => spreadBoxes(days, n, (d) => isHeavyDay(busy, d))
  const [minutes, setMinutes] = useState(item.boxes?.minutes ?? 30)
  // Al cambiarlo solo se mueve lo que queda: lo ya hecho se conserva.
  const [picked, setPicked] = useState<DayKey[]>(() => now?.left ?? spread(suggestedBoxes(days.length)))
  const countOn = (d: DayKey) => picked.filter((x) => x === d).length

  /** Nada → uno → dos → nada. */
  const tap = (d: DayKey) =>
    setPicked((list) => {
      const rest = list.filter((x) => x !== d)
      const n = list.length - rest.length
      const next = n < 2 && list.length < MAX_EXAM_BOXES ? n + 1 : 0
      return n === 0 && next === 0 ? list : [...rest, ...Array<DayKey>(next).fill(d)].sort()
    })

  const save = async () => {
    // Lo hecho ocupa su sitio con los días en que se hizo, para que el total siga siendo «hechas + las que quedan».
    await setExamBoxes(item.id, { minutes, days: [...examDoneDays(item, boxes), ...picked].sort() })
    notify(`Repartido: ${picked.length} ${picked.length === 1 ? 'rato' : 'ratos'} de ${minutes} min hasta el examen.`)
    onClose()
  }

  const drop = async () => {
    await setExamBoxes(item.id, null)
    notify('Sin repartir: te lo pongo cada día, como antes.')
    onClose()
  }

  return (
    <Sheet label="Repartir el repaso" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>Repartir {item.subject}</h2>
          <p>El examen es {whenText(item.due, today)}. Varios ratos en días distintos se te quedan mejor que todo el último día.</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      <div className="field">
        <span>{now?.done ? 'Ratos que te quedan' : '¿Cuántos ratos?'}</span>
        <div className="screen-stepper box-stepper">
          <button type="button" onClick={() => setPicked(spread(Math.max(1, picked.length - 1)))} disabled={picked.length <= 1} aria-label="Un rato menos"><Minus size={22} strokeWidth={2.2} /></button>
          <div><b key={picked.length} aria-live="polite">{picked.length}</b></div>
          <button type="button" onClick={() => setPicked(spread(Math.min(MAX_EXAM_BOXES, picked.length + 1)))} disabled={picked.length >= MAX_EXAM_BOXES} aria-label="Un rato más"><Plus size={22} strokeWidth={2.2} /></button>
        </div>
      </div>

      <div className="field">
        <span>¿De cuánto?</span>
        <div className="chips box-chips">
          {EXAM_MINUTES.map((m) => <button key={m} type="button" className={`chip ${minutes === m ? 'on' : ''}`} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}
        </div>
      </div>

      <div className="field">
        <span>¿Qué días?</span>
        <div className="chips exam-days">
          {days.map((d) => {
            const n = countOn(d)
            return (
              <button key={d} type="button" className={`chip ${n ? 'on' : ''}`} aria-label={`${d === today ? 'Hoy' : shortDate(d, today)}: ${n === 0 ? 'nada' : `${n} ${n === 1 ? 'rato' : 'ratos'}`}`} onClick={() => tap(d)}>
                {d === today ? 'Hoy' : shortDate(d, today)}{n > 1 ? ` ×${n}` : ''}
              </button>
            )
          })}
        </div>
        <span className="field-hint">Toca un día para quitarlo, ponerlo o hacer dos ratos. Si un día no puedes, lo paso solo a otro.</span>
      </div>

      <button type="button" className="btn-primary" onClick={() => void save()} disabled={picked.length === 0}>Guardar el reparto</button>
      {item.boxes && <button type="button" className="btn-danger" onClick={() => void drop()}>Quitar el reparto</button>}
    </Sheet>
  )
}
