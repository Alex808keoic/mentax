'use client'

import { useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import type { DayKey, Task } from '@/lib/model'
import { formatHours, SCREEN_STEP, type ScreenState } from '@/lib/plan/screen'
import { logScreen } from '@/lib/store/db'
import { Sheet } from './ui'

const MAX_HOURS = 16

/** «¿Cuánto has estado hoy con el móvil?»: lo miras en Bienestar digital y lo apuntas en dos toques. */
export function ScreenSheet({ task, today, yesterday = false, screen, onClose, notify }: { task: Task; today: DayKey; yesterday?: boolean; screen: ScreenState; onClose: () => void; notify: (m: string) => void }) {
  const logged = screen.logs[today]
  const [hours, setHours] = useState(logged ?? screen.limit)
  const [saving, setSaving] = useState(false)
  const step = (d: number) => setHours((h) => Math.min(MAX_HOURS, Math.max(0, Math.round((h + d) * 4) / 4)))

  const save = async () => {
    if (saving) return
    setSaving(true)
    const result = await logScreen(task.id, today, hours)
    onClose()
    if (!result) return
    if (result.change === 'down') notify(`¡Tres días cumpliendo! Tu límite baja a ${formatHours(result.limit)}.`)
    else if (result.change === 'up') notify(`Te está costando: subimos tu límite a ${formatHours(result.limit)} unos días.`)
    else if (result.met) notify(`¡Cumplido! ${formatHours(hours)} de ${formatHours(result.before)}.`)
    else notify(yesterday ? `Ayer ${formatHours(hours)}. Apuntado.` : `Hoy ${formatHours(hours)}. Mañana lo intentas otra vez.`)
  }

  return (
    <Sheet label="Tiempo de móvil" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>¿Cuánto {yesterday ? 'estuviste ayer' : 'has estado hoy'} con el móvil?</h2>
          <p>Míralo en los Ajustes del móvil, en «Bienestar digital».</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>

      <div className="screen-stepper">
        <button type="button" onClick={() => step(-SCREEN_STEP / 2)} aria-label="15 minutos menos"><Minus size={22} strokeWidth={2.2} /></button>
        <div className={hours <= screen.limit ? 'ok' : 'over'}>
          <b key={hours}>{formatHours(hours)}</b>
          <span>{hours <= screen.limit ? `Dentro de tu límite de ${formatHours(screen.limit)}` : `Tu límite es ${formatHours(screen.limit)}`}</span>
        </div>
        <button type="button" onClick={() => step(SCREEN_STEP / 2)} aria-label="15 minutos más"><Plus size={22} strokeWidth={2.2} /></button>
      </div>

      <p className="fine center">
        Tu meta: {formatHours(screen.goal)}.{screen.limit > screen.goal ? ' Cada 3 días cumpliendo, el límite baja 30 minutos.' : ' ¡Ya estás en tu meta!'}
      </p>

      <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving}>{logged !== undefined ? 'Cambiar' : 'Apuntar'}</button>
    </Sheet>
  )
}
