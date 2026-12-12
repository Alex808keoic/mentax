'use client'

import { useEffect, useRef, useState } from 'react'
import { Compass, Plus, Sparkles, X } from 'lucide-react'
import { HORIZON_LABEL, type Objective } from '@/lib/model'
import { MAX_VISION, readFits, visibleIdeas, type GoalIdeas, type VisionRead } from '@/lib/plan/vision'
import { refreshGoalIdeas, refreshVisionRead } from '@/lib/ai/client'
import { acceptGoalIdea, dismissGoalIdea, saveVision } from '@/lib/store/db'
import { Chevron, Section, Sheet, tick } from './ui'

export const VISION_TITLE = '¿Qué vida quieres tener en el futuro?'
export const VISION_SUB = 'Escríbelo con tus palabras: cómo te ves dentro de unos años, a qué te dedicas, cómo es tu día, con quién estás, qué tipo de persona eres. Mentax lo tendrá en cuenta en todo: tu plan, tus objetivos y cómo te habla.'
export const VISION_HINT = 'Por ejemplo: me veo viviendo por mi cuenta, trabajando en algo que me guste, en forma, con tiempo para mis amigos y tranquilo con el dinero…'

/** Escribir o cambiar la vida que quieres. */
export function VisionSheet({ initial, onClose, notify }: { initial: string; onClose: () => void; notify: (m: string) => void }) {
  const [text, setText] = useState(initial)
  const [saving, setSaving] = useState(false)
  const changed = text.trim() !== initial.trim()

  const save = async () => {
    if (saving) return
    setSaving(true)
    await saveVision(text)
    onClose()
    notify(text.trim() ? 'Guardado. Mentax lo está leyendo…' : 'Borrado.')
    if (text.trim()) void refreshVisionRead().catch(() => {}).finally(() => void refreshGoalIdeas(true))
  }

  return (
    <Sheet label="La vida que quieres" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{VISION_TITLE}</h2>
          <p>{VISION_SUB}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>
      <div className="field">
        <textarea aria-label="La vida que quieres" value={text} onChange={(e) => setText(e.target.value)} placeholder={VISION_HINT} maxLength={MAX_VISION} rows={7} />
      </div>
      <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving || !changed}>Guardar</button>
    </Sheet>
  )
}

/** «Lo que veo en ti»: lo que Mentax ha leído en la vida que quieres, con tus valores. */
export function VisionReadCard({ read, onEdit }: { read: VisionRead; onEdit?: () => void }) {
  return (
    <div className="vision-read">
      <span className="vision-read-head"><Sparkles size={15} strokeWidth={2.2} aria-hidden />Lo que veo en ti</span>
      <p>{read.text}</p>
      {read.values.length > 0 && (
        <div className="vision-values" aria-label="Lo que más te importa">
          {read.values.map((v) => <span key={v}>{v}</span>)}
        </div>
      )}
      {onEdit && <button type="button" className="btn-link" onClick={onEdit}>Cambiar lo que he escrito</button>}
    </div>
  )
}

/** En «Tú»: la vida que quieres, para leerla y cambiarla, y lo que Mentax ve en ella. */
export function VisionCard({ vision, read, notify }: { vision: string | undefined; read: VisionRead | null; notify: (m: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const text = vision?.trim() ?? ''
  const fits = readFits(read, text)
  const tried = useRef('')

  // Si aún no hay lectura de esta visión (sin conexión al escribirla, o la cambiaste), Mentax la hace al entrar.
  useEffect(() => {
    if (!text || fits || editing || tried.current === text) return
    tried.current = text
    setBusy(true)
    void refreshVisionRead().catch(() => {}).finally(() => setBusy(false))
  }, [text, fits, editing])
  return (
    <>
      {text ? (
        <Section title="La vida que quieres" foot="Tu brújula: Mentax la tiene en cuenta en tu plan, tus objetivos y cómo te habla.">
          <button type="button" className="card vision-card" onClick={() => setEditing(true)}>
            <span className="vision-text">{text}</span>
            <span className="vision-edit">Cambiar</span>
          </button>
          {fits ? <VisionReadCard read={read} /> : busy ? <div className="vision-reading" role="status"><span className="vision-reading-dot" aria-hidden />Mentax está leyendo tu visión…</div> : null}
        </Section>
      ) : (
        <div className="list">
          <button type="button" className="row accent" onClick={() => setEditing(true)}>
            <span className="row-main">
              <span className="row-title">¿Qué vida quieres tener?</span>
              <span className="row-sub">Escríbelo y Mentax te ayudará a ir hacia ella</span>
            </span>
            <Chevron />
          </button>
        </div>
      )}
      {editing && <VisionSheet initial={text} onClose={() => setEditing(false)} notify={notify} />}
    </>
  )
}

/** En «Objetivos»: lo que Mentax recomienda para la vida que quieres (o la invitación a escribirla). */
export function VisionIdeas({ vision, ideas, objectives, notify }: { vision: string | undefined; ideas: GoalIdeas | null; objectives: Objective[]; notify: (m: string) => void }) {
  const [editing, setEditing] = useState(false)
  const shown = visibleIdeas(ideas, objectives)
  const hasVision = !!vision?.trim()

  // Al entrar, si toca, Mentax mira si te falta algún objetivo para esa vida.
  useEffect(() => {
    if (hasVision) void refreshGoalIdeas()
  }, [hasVision])

  if (!hasVision) {
    return (
      <>
        <div className="list">
          <button type="button" className="row accent" onClick={() => setEditing(true)}>
            <span className="vision-icon" aria-hidden><Compass size={20} strokeWidth={2} /></span>
            <span className="row-main">
              <span className="row-title">¿Qué vida quieres tener?</span>
              <span className="row-sub">Cuéntamelo y te recomiendo objetivos para llegar</span>
            </span>
            <Chevron />
          </button>
        </div>
        {editing && <VisionSheet initial="" onClose={() => setEditing(false)} notify={notify} />}
      </>
    )
  }
  if (!shown.length) return null

  return (
    <Section title="Para la vida que quieres" meta="Te recomiendo">
      <div className="list">
        {shown.map((idea) => (
          <div key={idea.id} className="row multiline idea">
            <span className="row-main">
              <span className="row-title">{idea.title}</span>
              <span className="row-sub"><b>Plazo {HORIZON_LABEL[idea.horizon].toLowerCase()}</b> · {idea.why}</span>
            </span>
            <span className="idea-actions">
              <button type="button" className="idea-add" onClick={() => { tick(); void acceptGoalIdea(idea).then(() => notify(`Añadido: «${idea.title}».`)) }} aria-label={`Añadir «${idea.title}» a tus objetivos`}><Plus size={18} strokeWidth={2.4} aria-hidden /></button>
              <button type="button" className="idea-no" onClick={() => void dismissGoalIdea(idea.id)} aria-label={`No me interesa «${idea.title}»`}><X size={16} strokeWidth={2.2} aria-hidden /></button>
            </span>
          </div>
        ))}
      </div>
    </Section>
  )
}
