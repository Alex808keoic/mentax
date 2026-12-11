'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Flame as FlameIcon, Moon, Sun, Target, User } from 'lucide-react'
import { helpLines } from '@/lib/safety'

export type Tab = 'today' | 'night' | 'goals' | 'study' | 'me'
export const TABS: readonly Tab[] = ['today', 'night', 'goals', 'study', 'me']
/** Las pestañas del dock: «Estudios» solo si estudias. «Tú» no está: se abre desde la «A» de Hoy. */
export const tabsFor = (student: boolean): Tab[] => TABS.filter((t) => t !== 'me' && (t !== 'study' || student))

const TAB_LABEL: Record<Tab, string> = { today: 'Hoy', night: 'Reflexión', goals: 'Objetivos', study: 'Estudios', me: 'Tú' }
const TAB_ICON = { today: Sun, night: Moon, goals: Target, study: BookOpen, me: User }

/** Una sola familia de iconos (lucide), trazo 1,75; el de la pestaña activa, un poco más firme. */
export const ICON = { size: 20, strokeWidth: 1.75 } as const

export function BottomNav({ active: current, onPick, tabs = TABS }: { active: Tab; onPick: (tab: Tab) => void; tabs?: readonly Tab[] }) {
  // «Tú» se abre desde Hoy: mientras se ve, el dock sigue marcando Hoy.
  const active: Tab = tabs.includes(current) ? current : 'today'
  const index = Math.max(0, tabs.indexOf(active))
  return (
    <nav className="bottom-nav" aria-label="Secciones">
      <div className="bottom-nav-row" style={{ "--tabs": tabs.length } as CSSProperties}>
        {/* Pastilla que se desliza hasta la pestaña activa, detrás de su icono (como Finax y Axthletics). */}
        <span className="nav-pill-track" aria-hidden style={{ width: `${100 / tabs.length}%`, transform: `translateX(${index * 100}%)` }}>
          <span className="nav-pill" />
        </span>
        {tabs.map((tab) => {
          const Icon = TAB_ICON[tab]
          const on = tab === active
          return (
            <button key={tab} type="button" className={on ? 'active' : ''} aria-current={on ? 'page' : undefined} onClick={() => onPick(tab)}>
              <span className="nav-icon"><Icon size={23} strokeWidth={on ? 2.2 : 1.75} aria-hidden /></span>
              {TAB_LABEL[tab]}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/** Cabecera de la familia AXIS: el cerebro y «mentax» a la izquierda (como el logo de Finax y Axthletics) y un botón redondo a la derecha. */
export function AppHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="app-header">
      <span className="wordmark">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mentax-cerebro.png" alt="" aria-hidden />
        <span>mentax</span>
      </span>
      {right}
    </header>
  )
}

/** Tu inicial en un círculo: lleva a «Tú». */
export function AvatarButton({ name, onClick }: { name: string; onClick: () => void }) {
  return <button type="button" className="round-btn" onClick={onClick} aria-label="Ir a Tú">{(name.trim() || 'M').charAt(0).toUpperCase()}</button>
}

/** Un bloque con título y, debajo, su contenido (normalmente una lista agrupada). */
export function Section({ title, meta, foot, children, label }: { title?: ReactNode; meta?: ReactNode; foot?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section className="section" aria-label={label}>
      {(title || meta) && (
        <div className="section-head">
          {title && <h2>{title}</h2>}
          {meta && <span className="meta">{meta}</span>}
        </div>
      )}
      {children}
      {foot && <p className="section-foot">{foot}</p>}
    </section>
  )
}

export function Chevron() {
  return <ChevronRight className="chev" size={18} strokeWidth={2} aria-hidden />
}

/** Hoja que sube desde abajo, con fondo oscurecido. Se cierra tocando fuera, con la X o con Escape. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latest.current()
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [])
  return (
    <div className="sheet-backdrop">
      <button type="button" className="sheet-dismiss" aria-label="Cerrar" tabIndex={-1} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <span className="sheet-grip" aria-hidden />
        {children}
      </div>
    </div>
  )
}

/** Anillo de progreso (0–100). Los colores salen del tema. */
export function Ring({ pct, size = 40, stroke = 4, label }: { pct: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const filled = (Math.max(0, Math.min(100, pct)) / 100) * c
  return (
    <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
      {filled > 0 && <circle className="ring-value" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${filled} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
    </svg>
  )
}

export function Flame({ size = 18 }: { size?: number }) {
  return <FlameIcon className="flame" size={size} strokeWidth={2} aria-hidden />
}

export function Check({ size = 13, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5 9-10" />
    </svg>
  )
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="loading" role="status">
      <span className="loading-dot" aria-hidden />
      {text}
    </div>
  )
}

/** Una vibración muy corta al marcar algo como hecho (donde el móvil lo permita). */
export function tick() {
  try {
    navigator.vibrate?.(8)
  } catch {
    // Sin vibración, nada.
  }
}

/** Capa a pantalla completa (repaso, ajustes, una noche pasada…), con «atrás» arriba a la izquierda. */
export function Layer({ title, onClose, children, className = '', bare = false, foot }: { title?: string; onClose: () => void; children: ReactNode; className?: string; bare?: boolean; foot?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className={`layer ${className}`} role="dialog" aria-modal="true" aria-label={title}>
      {!bare && (
        <header className="layer-head">
          <BackButton onClick={onClose} />
          {title ? <h2>{title}</h2> : <span />}
          <span />
        </header>
      )}
      <div className="layer-body">{children}</div>
      {foot && <div className="layer-foot">{foot}</div>}
    </div>
  )
}

export function BackButton({ onClick, label = 'Volver', className = '' }: { onClick: () => void; label?: string; className?: string }) {
  return (
    <button type="button" className={`icon-btn ${className}`} onClick={onClick} aria-label={label}>
      <ChevronLeft size={24} strokeWidth={2} aria-hidden />
    </button>
  )
}

/** Quién habla: el cerebro de Mentax con su nombre. */
export function MentaxHead({ label = 'Mentax' }: { label?: string }) {
  return (
    <div className="mentax-head">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mentax-cerebro.png" alt="" aria-hidden />
      <span>{label}</span>
    </div>
  )
}

/** Teléfonos de ayuda en España (024, 112 y, si es menor, ANAR). No depende de la IA. */
export function CrisisCard({ minor, message }: { minor: boolean; message?: string | null }) {
  const lines = helpLines(minor)
  return (
    <section className="crisis-card" role="note" aria-label="Ayuda">
      <b>No tienes que pasar por esto solo</b>
      <p>{message || 'Lo que escribes suena muy duro. Hablar con alguien ayuda: un profesional, o alguien de confianza. Si estás en peligro, llama ahora.'}</p>
      {lines.map((l) => (
        <a key={l.phone} className="crisis-line" href={`tel:${l.phone}`}>
          <span><em>{l.name}</em><small>{l.text}</small></span>
        </a>
      ))}
    </section>
  )
}

/** Un mensaje de error o de aviso con su botón para reintentar. */
export function Notice({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="notice" role="status">
      <span>{text}</span>
      {action && onAction && <button type="button" onClick={onAction}>{action}</button>}
    </div>
  )
}
