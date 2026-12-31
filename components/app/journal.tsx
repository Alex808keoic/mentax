'use client'

import { useMemo, useState } from 'react'
import { ArrowUp, CircleHelp, Feather, HeartCrack, Lock, NotebookPen, Scale, Search, Sprout, Wind, X, type LucideIcon } from 'lucide-react'
import { useBackLayer } from '@/lib/navigation/use-back'
import type { DayKey, Mood, Night, Task } from '@/lib/model'
import { dayMood, feelingsFor, lookBack, MAX_FEELINGS, OTHER_PATHS, pageText, searchNights, type PathId, type WritingPath } from '@/lib/plan/journal'
import { MOOD_OPTIONS } from '@/lib/plan/profile'
import { NO_DAYS } from '@/lib/plan/schedule'
import { saveTask } from '@/lib/store/db'
import { shortDate } from './format'
import { Chevron, Section, Sheet, tick } from './ui'

export const MOOD_WORD: Record<Mood, string> = { 1: 'Día duro', 2: 'Regular', 3: 'Normal', 4: 'Buen día', 5: 'Gran día' }

/** Cómo ha ido el día: un toque, y si quieres, hasta tres palabras para lo que has sentido. */
export function MoodPicker({ mood, feelings, label, onChange }: { mood: Mood | null; feelings: readonly string[]; label: string; onChange: (mood: Mood | null, feelings: string[]) => void }) {
  const toggle = (f: string) => {
    if (!mood) return
    onChange(mood, feelings.includes(f) ? feelings.filter((x) => x !== f) : [...feelings, f].slice(-MAX_FEELINGS))
  }
  return (
    <div className="mood-pick">
      <div className="onb-moods" role="group" aria-label={label}>
        {MOOD_OPTIONS.map((m) => (
          <button
            key={m.value}
            type="button"
            aria-pressed={mood === m.value}
            className={mood === m.value ? 'on' : ''}
            onClick={() => {
              tick()
              onChange(mood === m.value ? null : m.value, mood === m.value ? [] : [...feelings])
            }}
          >
            <span className="face" aria-hidden>{m.face}</span>
            <span>{m.label}</span>
          </button>
        ))}
      </div>
      {mood && (
        <div className="feelings">
          <p className="prompts-label" id="feelings-label">¿Qué has sentido? <small>Hasta tres, si quieres</small></p>
          <div className="chips" role="group" aria-labelledby="feelings-label">
            {feelingsFor(mood, feelings).map((f) => (
              <button key={f} type="button" className={`chip ${feelings.includes(f) ? 'on' : ''}`} aria-pressed={feelings.includes(f)} onClick={() => toggle(f)}>{f}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Cómo fue el día, encima de una página ya escrita. */
export function HowItWent({ night }: { night: Night }) {
  const mood = dayMood(night)
  if (!mood) return null
  return (
    <p className="how-it-went">
      <span className={`mood m${mood}`}>{MOOD_WORD[mood]}</span>
      {night.feelings?.length ? <span>{night.feelings.join(' · ')}</span> : null}
    </p>
  )
}

export function PrivateTag() {
  return <span className="private-tag"><Lock size={12} strokeWidth={2.4} aria-hidden />Solo para mí</span>
}

const PATH_ICON: Record<PathId, LucideIcon> = { day: NotebookPen, empty: Wind, hurt: HeartCrack, good: Sprout, decide: Scale, you: CircleHelp, free: Feather }

/** «Escribir de otra cosa»: para cuando contar el día no es lo que hace falta. */
export function PathSheet({ day, current, busy, onPick, onYou, onFree, onClose }: { day: WritingPath; current: PathId; busy: boolean; onPick: (path: WritingPath) => void; onYou: () => void; onFree: () => void; onClose: () => void }) {
  useBackLayer(true, onClose)
  const row = (id: PathId, label: string, sub: string, onClick: () => void) => {
    const Icon = PATH_ICON[id]
    return (
      <button key={id} type="button" className={`row path-row ${current === id ? 'on' : ''}`} aria-current={current === id || undefined} onClick={onClick} disabled={busy}>
        <span className="path-icon"><Icon size={18} strokeWidth={1.9} aria-hidden /></span>
        <span className="row-main"><span className="row-title">{label}</span><span className="row-sub">{sub}</span></span>
      </button>
    )
  }
  return (
    <Sheet label="De qué quieres escribir" onClose={onClose}>
      <div className="sheet-head">
        <div><h2>¿De qué quieres escribir?</h2><p>Lo que ya has escrito se queda en la página.</p></div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} aria-hidden /></button>
      </div>
      <div className="list">
        {[day, ...OTHER_PATHS].map((p) => row(p.id, p.label, p.sub, () => onPick(p)))}
        {row('you', 'Una pregunta para ti', busy ? 'Buscando una…' : 'Según lo que has ido contando', onYou)}
        {row('free', 'Página en blanco', 'Sin preguntas', onFree)}
      </div>
    </Sheet>
  )
}

/** Al cerrar la página, lo que queda pendiente se apunta para mañana y sale de la cabeza. */
export function TomorrowCard({ tasks, today, tomorrow }: { tasks: readonly Task[]; today: DayKey; tomorrow: DayKey }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = tasks.filter((t) => t.origin === 'mine' && t.once === tomorrow).sort((a, b) => a.createdAt - b.createdAt)
  const add = async () => {
    const title = text.trim()
    if (!title || busy) return
    setBusy(true)
    try {
      await saveTask({ title, desc: '', moment: 'afternoon', days: [...NO_DAYS], once: tomorrow }, today)
      setText('')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="¿Algo para mañana?" foot={mine.length ? 'Mañana lo tienes en Hoy.' : 'Apúntalo y no tendrás que acordarte: mañana sale en Hoy.'}>
      <div className="list">
        {mine.map((t) => <div key={t.id} className="row"><span className="row-main"><span className="row-title">{t.title}</span></span></div>)}
        <div className="row add-row">
          <input aria-label="Algo para mañana" placeholder="Por ejemplo: pedir los apuntes" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} maxLength={80} />
          <button type="button" onClick={() => void add()} disabled={!text.trim() || busy} aria-label="Apuntar para mañana"><ArrowUp size={18} strokeWidth={2.2} aria-hidden /></button>
        </div>
      </div>
    </Section>
  )
}

const PAGE = 10
/** A partir de cuántas páginas merece la pena buscar. */
const SEARCH_FROM = 6

function PageRow({ night, kicker, onOpen }: { night: Night; kicker?: string; onOpen: () => void }) {
  const mood = dayMood(night)
  const more = night.entries?.length ?? 0
  return (
    <button type="button" className="row" onClick={onOpen}>
      <span className="row-main">
        <span className="row-title">{kicker ? `${kicker} · ${shortDate(night.date)}` : shortDate(night.date)}</span>
        <span className="row-sub clamp">{pageText(night)}</span>
        {(more > 0 || night.private) && <span className="entry-count">{[more > 0 ? `${more + 1} entradas` : '', night.private ? 'Solo para mí' : ''].filter(Boolean).join(' · ')}</span>}
      </span>
      {mood && <span className={`mood m${mood}`} aria-label={`Ánimo: ${MOOD_WORD[mood]}`}>{MOOD_WORD[mood]}</span>}
      <Chevron />
    </button>
  )
}

/** Todas tus páginas: buscar, seguir hacia atrás y, si hay, una de hace un tiempo para volver a leerla. */
export function PastPages({ nights, date, onOpen }: { nights: readonly Night[]; date: DayKey; onOpen: (date: DayKey) => void }) {
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const past = useMemo(() => nights.filter((n) => n.date !== date && pageText(n)), [nights, date])
  const back = useMemo(() => lookBack(past, date), [past, date])
  const found = useMemo(() => searchNights(past, query), [past, query])
  if (!past.length) return null
  const searching = query.trim().length > 0
  return (
    <Section title="Tu diario" meta={`${past.length} ${past.length === 1 ? 'página' : 'páginas'}`}>
      {past.length >= SEARCH_FROM && (
        <label className="page-search">
          <Search size={17} strokeWidth={2} aria-hidden />
          <input type="search" aria-label="Buscar en tu diario" placeholder="Buscar en lo que has escrito" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE) }} />
        </label>
      )}
      {found.length > 0 ? (
        <div className="list">
          {back && !searching && <PageRow night={back.night} kicker={back.label} onOpen={() => onOpen(back.night.date)} />}
          {found.slice(0, shown).map((n) => <PageRow key={n.date} night={n} onOpen={() => onOpen(n.date)} />)}
        </div>
      ) : (
        <p className="fine">No hay ninguna página con «{query.trim()}».</p>
      )}
      {found.length > shown && <button type="button" className="btn-link small" onClick={() => setShown((n) => n + PAGE * 2)}>Ver más antiguas</button>}
    </Section>
  )
}
