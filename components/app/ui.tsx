'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { helpLines } from '@/lib/safety'

export type Tab = 'today' | 'night' | 'goals' | 'me'
export const TABS: readonly Tab[] = ['today', 'night', 'goals', 'me']

const TAB_LABEL: Record<Tab, string> = { today: 'Hoy', night: 'Reflexión', goals: 'Objetivos', me: 'Tú' }

function TabIcon({ tab }: { tab: Tab }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (tab === 'today') return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
  if (tab === 'night') return <svg {...common}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
  if (tab === 'goals') return <svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></svg>
  return <svg {...common}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></svg>
}

export function BottomNav({ active, onPick }: { active: Tab; onPick: (tab: Tab) => void }) {
  const index = TABS.indexOf(active)
  return (
    <nav className="bottom-nav" aria-label="Secciones">
      <div className="bottom-nav-row">
        {/* Pastilla que se desliza hasta la pestaña activa, detrás de su icono (como Finax y Axthletics). */}
        <span className="nav-pill-track" aria-hidden style={{ width: `${100 / TABS.length}%`, transform: `translateX(${index * 100}%)` }}>
          <span className="nav-pill" />
        </span>
        {TABS.map((tab) => (
          <button key={tab} type="button" className={tab === active ? 'active' : ''} aria-current={tab === active ? 'page' : undefined} onClick={() => onPick(tab)}>
            <span className="nav-icon"><TabIcon tab={tab} /></span>
            {TAB_LABEL[tab]}
          </button>
        ))}
      </div>
    </nav>
  )
}

/** Logo y nombre, arriba de cada pestaña: como Finax y Axthletics. */
export function Brand() {
  return (
    <span className="brand">
      <img className="brand-mark" src="/mentax-cerebro.png" alt="" aria-hidden />
      <span className="brand-name">mentax</span>
    </span>
  )
}

/** Cabecera común: logo a la izquierda y tu inicial a la derecha (lleva a «Tú»). */
export function AppHeader({ name, onProfile }: { name: string; onProfile?: () => void }) {
  return (
    <header className="app-header">
      <Brand />
      <button type="button" className="avatar" onClick={onProfile} aria-label="Ir a Tú">{(name || 'M').charAt(0).toUpperCase()}</button>
    </header>
  )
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

/** Anillo de progreso (0–100). */
export function Ring({ pct, size = 40, stroke = 5, label }: { pct: number; size?: number; stroke?: number; label: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const filled = (Math.max(0, Math.min(100, pct)) / 100) * c
  return (
    <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ece9fb" strokeWidth={stroke} />
      <circle className="ring-value" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#7560ee" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${filled} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  )
}

export function Flame({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke="#d9751e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 3 2 0-2-1-3 0-5z" />
    </svg>
  )
}

export function Check({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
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

export type TagKind = 'mentax' | 'mine' | 'goal' | 'axthletics' | 'finax'
const TAG_TEXT: Record<TagKind, string> = { mentax: 'Mentax', mine: 'Tuya', goal: 'Objetivo', axthletics: 'Axthletics', finax: 'Finax' }

export function Tag({ kind }: { kind: TagKind }) {
  return <span className={`tag tag-${kind}`}>{TAG_TEXT[kind]}</span>
}

/** Capa a pantalla completa (repaso, ajustes, una noche pasada…), con «atrás» arriba a la izquierda. */
export function Layer({ title, onClose, children, className = '', bare = false }: { title?: string; onClose: () => void; children: ReactNode; className?: string; bare?: boolean }) {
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
          <button type="button" className="icon-round" onClick={onClose} aria-label="Volver">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          {title && <h2>{title}</h2>}
        </header>
      )}
      <div className="layer-body">{children}</div>
    </div>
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
