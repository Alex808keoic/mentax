'use client'

/** Sección aún en construcción (fase 5): se rellena en las siguientes partes. */
export function Coming({ title, text }: { title: string; text: string }) {
  return (
    <div className="screen">
      <header className="screen-head">
        <div>
          <p className="kicker">En construcción</p>
          <h1>{title}</h1>
        </div>
      </header>
      <p className="muted">{text}</p>
    </div>
  )
}
