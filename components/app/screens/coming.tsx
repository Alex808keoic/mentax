'use client'

import { Brand } from '../ui'

/** Sección aún en construcción (fase 5): se rellena en las siguientes partes. */
export function Coming({ title, text }: { title: string; text: string }) {
  return (
    <div className="screen">
      <header className="app-header"><Brand /></header>
      <div className="hero">
        <p className="hero-date">En construcción</p>
        <h1>{title}</h1>
        <p className="hero-line">{text}</p>
      </div>
    </div>
  )
}
