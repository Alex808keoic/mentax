'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { HORIZONS, HORIZON_LABEL, HORIZON_RANGE, type Horizon, type Objective } from '@/lib/model'
import { deleteObjective, saveObjective, setObjectiveDone } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import { Sheet } from './ui'

/** Crear o editar un objetivo: nombre, plazo, si es con fecha o con cifra. Al editar, también borrarlo. */
export function ObjectiveSheet({ objective, defaultHorizon = 'short', today, onClose, notify }: { objective?: Objective; defaultHorizon?: Horizon; today: string; onClose: () => void; notify: (m: string) => void }) {
  const editing = !!objective
  const [title, setTitle] = useState(objective?.title ?? '')
  const [horizon, setHorizon] = useState<Horizon>(objective?.horizon ?? defaultHorizon)
  const [kind, setKind] = useState<Objective['kind']>(objective?.kind ?? 'date')
  const [due, setDue] = useState(objective?.due ?? '')
  const [target, setTarget] = useState(objective?.target ?? 4)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  useBackLayer(true, onClose)

  const canSave = title.trim().length > 0 && !busy && (kind === 'date' || target >= 1)

  const save = async () => {
    if (!canSave) return
    setBusy(true)
    try {
      await saveObjective({ title, horizon, kind, ...(due ? { due } : {}), ...(kind === 'count' ? { target } : {}) }, objective?.id)
      notify(editing ? 'Cambios guardados' : 'Objetivo creado. Mentax te propondrá tareas para acercarte.')
      onClose()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!objective) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    await deleteObjective(objective.id)
    notify('Objetivo eliminado')
    onClose()
  }

  const reopen = async () => {
    if (!objective) return
    await setObjectiveDone(objective.id, false)
    notify('Vuelve a estar activo')
    onClose()
  }

  return (
    <Sheet label={editing ? 'Editar objetivo' : 'Nuevo objetivo'} onClose={onClose}>
      <div className="sheet-head">
        <div><h2>{editing ? 'Editar objetivo' : 'Nuevo objetivo'}</h2></div>
        <button type="button" className="icon-round" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
      </div>

      <label className="field">
        <span>¿Qué quieres conseguir?</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Por ejemplo: aprobar el carnet" maxLength={90} autoFocus={!editing} />
      </label>

      <div className="field">
        <span>Plazo</span>
        <div className="seg3">
          {HORIZONS.map((h) => (
            <button key={h} type="button" className={`chip-btn stacked ${horizon === h ? 'on' : ''}`} aria-pressed={horizon === h} onClick={() => setHorizon(h)}>
              <b>{HORIZON_LABEL[h]}</b><small>{HORIZON_RANGE[h]}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>¿Cómo sabrás que lo has conseguido?</span>
        <div className="seg2">
          <button type="button" className={`chip-btn stacked ${kind === 'date' ? 'on' : ''}`} aria-pressed={kind === 'date'} onClick={() => setKind('date')}><b>Lo marco yo</b><small>Aprobar, terminar algo…</small></button>
          <button type="button" className={`chip-btn stacked ${kind === 'count' ? 'on' : ''}`} aria-pressed={kind === 'count'} onClick={() => setKind('count')}><b>Con una cifra</b><small>Leer 4 libros, 10 km…</small></button>
        </div>
      </div>

      {kind === 'count' && (
        <div className="field">
          <span>¿Cuántos?</span>
          <div className="stepper">
            <button type="button" onClick={() => setTarget((t) => Math.max(1, t - 1))} aria-label="Uno menos">−</button>
            <input type="number" inputMode="numeric" min={1} max={9999} value={target} onChange={(e) => setTarget(Math.max(1, Math.min(9999, Number(e.target.value) || 1)))} aria-label="Cifra a alcanzar" />
            <button type="button" onClick={() => setTarget((t) => Math.min(9999, t + 1))} aria-label="Uno más">+</button>
          </div>
        </div>
      )}

      <label className="field">
        <span>Fecha límite <em>(si quieres)</em></span>
        <input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} />
      </label>

      <button type="button" className="btn-primary" onClick={() => void save()} disabled={!canSave}>{editing ? 'Guardar cambios' : 'Crear objetivo'}</button>
      {objective?.status === 'done' && <button type="button" className="btn-ghost" onClick={() => void reopen()}>Volver a activarlo</button>}
      {editing && (
        <button type="button" className={`btn-danger ${confirmDelete ? 'confirm' : ''}`} onClick={() => void remove()}>
          {confirmDelete ? '¿Seguro? Toca otra vez para eliminarlo' : 'Eliminar objetivo'}
        </button>
      )}
    </Sheet>
  )
}
