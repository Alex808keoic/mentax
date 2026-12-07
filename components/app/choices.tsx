'use client'

import type { Option } from '@/lib/plan/profile'
import { Check } from './ui'

/** Una sola opción, en tarjetas. */
export function Choice<T extends string>({ options, value, onPick }: { options: readonly Option<T>[]; value: T | undefined; onPick: (v: T) => void }) {
  return (
    <div className="onb-options" role="radiogroup">
      {options.map((o, i) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} style={{ animationDelay: `${0.1 + i * 0.04}s` }} onClick={() => onPick(o.id)}>
          <span className="onb-option-text">
            <b>{o.label}</b>
            {o.sub && <span>{o.sub}</span>}
          </span>
          <span className="onb-radio" aria-hidden>{value === o.id && <Check size={11} />}</span>
        </button>
      ))}
    </div>
  )
}

/** Varias opciones, en fichas, hasta `max`. */
export function Chips({ options, value, onChange, max }: { options: readonly Option[]; value: string[]; onChange: (v: string[]) => void; max: number }) {
  const full = value.length >= max
  return (
    <>
      <div className="onb-chips">
        {options.map((o, i) => {
          const on = value.includes(o.id)
          return (
            <button key={o.id} type="button" aria-pressed={on} className={on ? 'on' : ''} disabled={!on && full} style={{ animationDelay: `${0.1 + i * 0.03}s` }} onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}>
              {on && <Check size={12} />}
              {o.label}
            </button>
          )
        })}
      </div>
      <p className="onb-hint">{value.length === 0 ? `Hasta ${max}` : `${value.length} de ${max}`}</p>
    </>
  )
}
