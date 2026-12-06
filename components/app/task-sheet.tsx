'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { MOMENTS, MOMENT_LABEL, type Moment, type Task } from '@/lib/model'
import { ALL_DAYS, DAY_NAME, daysText, nextDayOn, NO_DAYS, weekdayIndex } from '@/lib/plan/schedule'
import { deleteTask, saveTask } from '@/lib/store/db'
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

  const remove = async () => {
    if (!task) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    await deleteTask(task.id, today)
    notify('Tarea eliminada')
    onClose()
  }

  return (
    <Sheet label={editing ? 'Editar tarea' : 'Nueva tarea'} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{editing ? 'Editar tarea' : 'Nueva tarea'}</h2>
          {task && ORIGIN_TEXT[task.origin] && <span className="muted small">{ORIGIN_TEXT[task.origin]}</span>}
        </div>
        <button type="button" className="icon-round" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
      </div>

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
        <div className="seg3">
          {MOMENTS.map((m) => (
            <button key={m} type="button" className={`chip-btn ${moment === m ? 'on' : ''}`} aria-pressed={moment === m} onClick={() => setMoment(m)}>{MOMENT_LABEL[m]}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>¿Qué días?</span>
        <div className="presets">
          <button type="button" className={`pill-btn ${allOn ? 'on' : ''}`} aria-pressed={allOn} onClick={() => { setOnce(false); setDays([...ALL_DAYS]) }}>Cada día</button>
          <button type="button" className={`pill-btn ${weekOn ? 'on' : ''}`} aria-pressed={weekOn} onClick={() => { setOnce(false); setDays([...WEEKDAYS]) }}>Entre semana</button>
          <button type="button" className={`pill-btn ${once ? 'on' : ''}`} aria-pressed={once} onClick={() => setOnce(true)}>Solo hoy</button>
        </div>
        <div className="week-days">
          {DAY_LETTERS.map((d, i) => {
            const on = !once && days[i]
            return <button key={d} type="button" className={`day-btn ${on ? 'on' : ''}`} aria-pressed={on} aria-label={DAY_NAME[i]} onClick={() => toggleDay(i)}>{d}</button>
          })}
        </div>
        <span className="muted small">{once ? 'Aparece hoy y luego desaparece.' : anyDay ? `Se repite: ${daysText(days).toLowerCase()}.` : 'Elige al menos un día.'}</span>
      </div>

      <button type="button" className="btn-primary" onClick={save} disabled={!canSave}>{editing ? 'Guardar cambios' : 'Crear tarea'}</button>
      {editing && (
        <button type="button" className={`btn-danger ${confirmDelete ? 'confirm' : ''}`} onClick={remove}>
          {confirmDelete ? '¿Seguro? Toca otra vez para eliminarla' : 'Eliminar tarea'}
        </button>
      )}
    </Sheet>
  )
}
