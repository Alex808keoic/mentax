'use client'

import { useState } from 'react'
import { Ban, CalendarX, RefreshCw, X } from 'lucide-react'
import { MOMENTS, MOMENT_LABEL, type Moment, type Task } from '@/lib/model'
import { ALL_DAYS, DAY_NAME, daysText, nextDayOn, NO_DAYS, weekdayIndex } from '@/lib/plan/schedule'
import { deleteTask, rejectProposal, saveTask, swapProposal } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { Sheet } from './ui'

const DAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const WEEKDAYS = [true, true, true, true, true, false, false]

const ORIGIN_TEXT: Partial<Record<Task['origin'], string>> = {
  mentax: 'Te la propuso Mentax',
  goal: 'Te acerca a uno de tus objetivos',
}

/** Crear o editar una tarea: nombre, descripción, momento del día y días. Al editar, también eliminarla. */
export function TaskSheet({ task, today, defaultMoment = 'afternoon', onClose, notify }: { task?: Task; today: string; defaultMoment?: Moment; onClose: () => void; notify: (m: string) => void }) {
  const editing = !!task
  const [title, setTitle] = useState(task?.title ?? '')
  const [desc, setDesc] = useState(task?.desc ?? '')
  const [moment, setMoment] = useState<Moment>(task?.moment ?? defaultMoment)
  const [once, setOnce] = useState<boolean>(task ? !!task.once : true)
  const [days, setDays] = useState<boolean[]>(task && !task.once ? [...task.days] : [...NO_DAYS])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)

  const anyDay = days.some(Boolean)
  const canSave = title.trim().length > 0 && (once || anyDay) && !busy
  const allOn = !once && days.every(Boolean)
  const weekOn = !once && days.every((d, i) => d === WEEKDAYS[i])

  const toggleDay = (i: number) => {
    const base = once ? [...NO_DAYS] : [...days]
    base[i] = !base[i]
    setOnce(false)
    setDays(base)
  }

  const save = async () => {
    if (!canSave) return
    setBusy(true)
    try {
      const draft = { title, desc, moment, days: once ? [...NO_DAYS] : days, ...(once ? { once: task?.once && task.once >= today ? task.once : today } : {}) }
      await saveTask(draft, today, task?.id)
      const onToday = once || days[weekdayIndex(today)]
      if (!onToday) {
        const next = nextDayOn({ days, once: undefined }, today)
        notify(next ? `Guardada. Hoy no toca: la verás el ${DAY_NAME[weekdayIndex(next)]}.` : 'Guardada.')
      } else notify(editing ? 'Cambios guardados' : 'Tarea creada')
      onClose()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  /** Una propuesta de Mentax para hoy: se puede cambiar por otra o decirle que no, y aprende de ello. */
  const proposal = !!task && task.origin !== 'mine' && !!task.once
  const answer = async (what: 'swap' | 'today' | 'never') => {
    if (!task || busy) return
    setBusy(true)
    if (what === 'swap') {
      const next = await swapProposal(task.id, today)
      notify(next ? `Cambiada: «${next}»` : 'Hoy no se me ocurre otra que te encaje. La quito.')
    } else {
      await rejectProposal(task.id, what, today)
      notify(what === 'never' ? 'Apuntado: no te la vuelvo a proponer.' : 'Quitada por hoy. Tardará unos días en volver.')
    }
    onClose()
  }

  const remove = async () => {
    if (!task) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    // Una de Mentax que quitas de tu rutina tampoco vuelve como propuesta suelta (se puede deshacer en «Tú»).
    if (task.origin === 'mentax') await rejectProposal(task.id, 'never', today)
    else await deleteTask(task.id, today)
    notify(task.origin === 'mentax' ? 'Eliminada. No te la vuelvo a proponer.' : 'Tarea eliminada')
    onClose()
  }

  return (
    <Sheet label={editing ? 'Editar tarea' : 'Nueva tarea'} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{editing ? 'Editar tarea' : 'Nueva tarea'}</h2>
          {task && ORIGIN_TEXT[task.origin] && <p>{ORIGIN_TEXT[task.origin]}</p>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      {proposal && (
        <div className="field">
          <span>¿No te encaja?</span>
          <div className="answer-row">
            <button type="button" onClick={() => void answer('swap')} disabled={busy}><RefreshCw size={18} strokeWidth={2} aria-hidden />Dame otra</button>
            <button type="button" onClick={() => void answer('today')} disabled={busy}><CalendarX size={18} strokeWidth={2} aria-hidden />Hoy no</button>
            <button type="button" onClick={() => void answer('never')} disabled={busy}><Ban size={18} strokeWidth={2} aria-hidden />Nunca</button>
          </div>
        </div>
      )}

      <label className="field">
        <span>Nombre</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Por ejemplo: recoger el cuarto" maxLength={80} autoFocus={!editing} />
      </label>

      <label className="field">
        <span>Descripción <em>(si quieres)</em></span>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} placeholder="Algún detalle para acordarte" maxLength={300} />
      </label>

      <div className="field">
        <span>Momento del día</span>
        <div className="seg" role="radiogroup" aria-label="Momento del día">
          {MOMENTS.map((m) => (
            <button key={m} type="button" role="radio" className={moment === m ? 'on' : ''} aria-checked={moment === m} onClick={() => setMoment(m)}>{MOMENT_LABEL[m]}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>¿Qué días?</span>
        <div className="seg">
          <button type="button" className={once ? 'on' : ''} aria-pressed={once} onClick={() => setOnce(true)}>Solo hoy</button>
          <button type="button" className={allOn ? 'on' : ''} aria-pressed={allOn} onClick={() => { setOnce(false); setDays([...ALL_DAYS]) }}>Cada día</button>
          <button type="button" className={weekOn ? 'on' : ''} aria-pressed={weekOn} onClick={() => { setOnce(false); setDays([...WEEKDAYS]) }}>Entre semana</button>
        </div>
        <div className="week-days">
          {DAY_LETTERS.map((d, i) => {
            const on = !once && days[i]
            return <button key={d} type="button" className={`day-btn ${on ? 'on' : ''}`} aria-pressed={on} aria-label={DAY_NAME[i]} onClick={() => toggleDay(i)}>{d}</button>
          })}
        </div>
        <span className="field-hint">{once ? 'Aparece hoy y luego desaparece.' : anyDay ? `Se repite: ${daysText(days).toLowerCase()}.` : 'Elige al menos un día.'}</span>
      </div>

      <button type="button" className="btn-primary" onClick={save} disabled={!canSave}>{editing ? 'Guardar cambios' : 'Crear tarea'}</button>
      {editing && !proposal && (
        <button type="button" className={`btn-danger ${confirmDelete ? 'confirm' : ''}`} onClick={remove}>
          {confirmDelete ? '¿Seguro? Toca otra vez para eliminarla' : 'Eliminar tarea'}
        </button>
      )}
    </Sheet>
  )
}
