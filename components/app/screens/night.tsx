'use client'

import { useEffect, useRef, useState } from 'react'
import { addDays } from '@/lib/dates'
import type { Night, NightMinutes } from '@/lib/model'
import { detectRisk } from '@/lib/safety'
import { askNight, askNightChat, AIUnavailableError, retryNightChat } from '@/lib/ai/client'
import { saveNightText } from '@/lib/store/db'
import type { AppData } from '../data'
import { clock, longDate, paragraphs, shortDate } from '../format'
import { AppHeader, CrisisCard, MentaxHead, Notice, type Tab } from '../ui'

const MINUTE_OPTIONS: { value: NightMinutes; label: string }[] = [
  { value: 2, label: '2 min' },
  { value: 5, label: '5 min' },
  { value: 0, label: 'Sin prisa' },
]

const PLACEHOLDER: Record<NightMinutes, string> = {
  2: 'Unas líneas: lo mejor, lo peor y cómo te sientes.',
  5: 'Cuéntame qué ha pasado hoy, qué has sentido y qué te ronda la cabeza.',
  0: 'Sin prisa. Escribe todo lo que quieras, como si hablaras con alguien de confianza.',
}

/** La noche de la reflexión: antes de las 5 de la mañana, todavía es la del día anterior. */
export function reflectionDate(today: string, now: Date = new Date()): string {
  return now.getHours() < 5 ? addDays(today, -1) : today
}

const MOOD_WORD: Record<number, string> = { 1: 'Día duro', 2: 'Regular', 3: 'Normal', 4: 'Buen día', 5: 'Gran día' }

const draftKey = (date: string) => `mentax.draft.${date}`

function readDraft(date: string): string {
  try {
    return window.localStorage.getItem(draftKey(date)) ?? ''
  } catch {
    return ''
  }
}

function writeDraft(date: string, text: string) {
  try {
    if (text.trim()) window.localStorage.setItem(draftKey(date), text)
    else window.localStorage.removeItem(draftKey(date))
  } catch {
    // Sin almacenamiento: el borrador no se guarda, lo enviado sí.
  }
}

/** Cuenta atrás suave del tiempo elegido: no corta nada, solo avisa. Empieza al escribir. */
function useWritingTimer(minutes: NightMinutes, started: boolean) {
  const [left, setLeft] = useState<number | null>(null)
  const startAt = useRef<number | null>(null)
  useEffect(() => {
    if (!started || minutes === 0) {
      startAt.current = null
      setLeft(null)
      return
    }
    if (startAt.current === null) startAt.current = Date.now()
    const total = minutes * 60_000
    const tick = () => setLeft(Math.max(0, total - (Date.now() - (startAt.current ?? Date.now()))))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [minutes, started])
  return left
}

function MentaxReply({ night, minor, busyChat, chatError, onChat, onRetryChat }: { night: Night; minor: boolean; busyChat: boolean; chatError: string; onChat: (text: string) => void; onRetryChat: () => void }) {
  const reply = night.reply!
  const [message, setMessage] = useState('')
  const risk = detectRisk(night.text, ...night.chat.filter((l) => l.role === 'me').map((l) => l.text))
  const last = night.chat[night.chat.length - 1]
  const waiting = last?.role === 'me'
  const send = () => {
    const text = message.trim()
    if (!text || busyChat) return
    setMessage('')
    onChat(text)
  }
  return (
    <>
      {(risk || reply.ayuda) && <CrisisCard minor={minor} message={reply.ayuda} />}
      <article className="reply-card">
        <MentaxHead />
        {paragraphs(reply.mensaje).map((p, i) => <p key={i}>{p}</p>)}
        {reply.pregunta && <p className="reply-question">{reply.pregunta}</p>}
        {night.chat.map((l, i) => (
          <p key={i} className={`chat-line ${l.role === 'me' ? 'me' : 'mentax'}`}>{l.text}</p>
        ))}
        {busyChat && <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>}
        {chatError && <Notice text={chatError} action={waiting ? 'Reintentar' : undefined} onAction={onRetryChat} />}
        <div className="reply-input">
          <input aria-label="Responder a Mentax" placeholder={reply.pregunta && night.chat.length === 0 ? 'Contéstale…' : 'Responder…'} value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} maxLength={1500} disabled={busyChat} />
          <button type="button" onClick={send} disabled={!message.trim() || busyChat} aria-label="Enviar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>
        <p className="reply-phrase">{reply.frase}</p>
      </article>
    </>
  )
}

export function NightScreen({ data, go, openNight }: { data: AppData; go: (tab: Tab) => void; openNight: (date: string) => void }) {
  const { me, nights } = data
  const date = reflectionDate(data.today)
  const night = nights.find((n) => n.date === date)
  const hasText = !!night?.text.trim()
  const [editing, setEditing] = useState(!hasText)
  const [text, setText] = useState(() => night?.text || readDraft(date))
  const [minutes, setMinutes] = useState<NightMinutes>(night?.minutes ?? 5)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [busyChat, setBusyChat] = useState(false)
  const [chatError, setChatError] = useState('')
  const left = useWritingTimer(minutes, editing && text.trim().length > 0)
  const minor = (me?.age ?? 18) < 18
  const risk = detectRisk(text)

  // Si cambia de día con la pantalla abierta, empieza en blanco.
  const shownDate = useRef(date)
  useEffect(() => {
    if (shownDate.current === date) return
    shownDate.current = date
    const n = nights.find((x) => x.date === date)
    setText(n?.text || readDraft(date))
    setEditing(!n?.text.trim())
    setError('')
  }, [date, nights])

  const ask = async () => {
    setSending(true)
    setError('')
    try {
      await askNight(date)
    } catch (e) {
      setError(e instanceof AIUnavailableError ? e.message : 'Mentax no ha podido contestar ahora mismo.')
    } finally {
      setSending(false)
    }
  }

  const submit = async () => {
    const clean = text.trim()
    if (!clean || sending) return
    const unchanged = clean === night?.text && minutes === night?.minutes && !!night?.reply
    await saveNightText(date, clean, minutes)
    writeDraft(date, '')
    setEditing(false)
    if (!unchanged) await ask()
  }

  const chat = async (message: string) => {
    setBusyChat(true)
    setChatError('')
    try {
      await askNightChat(date, message)
    } catch (e) {
      setChatError(e instanceof AIUnavailableError ? e.message : 'No se ha podido enviar.')
    } finally {
      setBusyChat(false)
    }
  }

  const retryChat = async () => {
    setBusyChat(true)
    setChatError('')
    try {
      await retryNightChat(date)
    } catch (e) {
      setChatError(e instanceof AIUnavailableError ? e.message : 'No se ha podido enviar.')
    } finally {
      setBusyChat(false)
    }
  }

  const past = nights.filter((n) => n.date !== date && n.text.trim()).slice(0, 14)
  const timerPct = left === null ? 0 : 100 - (left / (minutes * 60_000)) * 100
  const timerText = left === null ? '' : left === 0 ? 'Se acabó tu tiempo: termina la idea y envíalo.' : `Te quedan ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`

  return (
    <div className="screen night">
      <AppHeader name={me?.name ?? ''} onProfile={() => go('me')} />

      <div className="hero">
        <p className="hero-date">{date === data.today ? `${longDate(date)} · ${clock()}` : `${longDate(date)} · anoche`}</p>
        <h1>{hasText && !editing ? 'Tu noche' : '¿Cómo ha ido hoy?'}</h1>
      </div>

      {editing ? (
        <>
          <div className="field">
            <span>¿Cuánto tiempo quieres dedicarle?</span>
            <div className="seg3">
              {MINUTE_OPTIONS.map((o) => (
                <button key={o.value} type="button" className={`chip-btn ${minutes === o.value ? 'on' : ''}`} aria-pressed={minutes === o.value} onClick={() => setMinutes(o.value)}>{o.label}</button>
              ))}
            </div>
            {left !== null && (
              <div className="timer" role="timer" aria-live="off">
                <div className="timer-bar"><i style={{ width: `${timerPct}%` }} /></div>
                <span>{timerText}</span>
              </div>
            )}
          </div>

          <label className="field">
            <span>Escribe lo que quieras, con tus palabras</span>
            <textarea
              className="night-text"
              rows={minutes === 2 ? 5 : minutes === 5 ? 7 : 10}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                writeDraft(date, e.target.value)
              }}
              placeholder={PLACEHOLDER[minutes]}
              maxLength={6000}
            />
          </label>

          {risk && <CrisisCard minor={minor} />}

          <div className="row-actions">
            {hasText && (
              <button type="button" className="btn-ghost" onClick={() => { setText(night?.text ?? ''); setEditing(false) }}>Cancelar</button>
            )}
            <button type="button" className="btn-primary" onClick={() => void submit()} disabled={!text.trim() || sending}>
              {sending ? 'Mentax está leyendo…' : 'Enviar a Mentax'}
            </button>
          </div>
          <p className="fine">Se guarda en tu móvil. Solo se envía a la IA para que Mentax te conteste.</p>
        </>
      ) : (
        night && (
          <>
            <article className="my-night">
              <div className="my-night-head">
                <span>Lo que escribiste</span>
                <button type="button" className="btn-link small" onClick={() => setEditing(true)}>Cambiar</button>
              </div>
              {paragraphs(night.text).map((p, i) => <p key={i}>{p}</p>)}
            </article>

            {sending && (
              <div className="reply-card loading-reply" role="status">
                <MentaxHead />
                <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>
              </div>
            )}

            {!sending && night.reply && <MentaxReply night={night} minor={minor} busyChat={busyChat} chatError={chatError} onChat={(t) => void chat(t)} onRetryChat={() => void retryChat()} />}

            {!sending && !night.reply && (
              <>
                {detectRisk(night.text) && <CrisisCard minor={minor} />}
                <Notice text={error || 'Guardado. Cuando quieras, Mentax te contesta.'} action={error ? 'Reintentar' : 'Pedir respuesta'} onAction={() => void ask()} />
              </>
            )}
          </>
        )
      )}

      {past.length > 0 && (
        <section className="past-nights">
          <h2 className="section-title">Noches anteriores</h2>
          {past.map((n) => (
            <button key={n.date} type="button" className="past-night" onClick={() => openNight(n.date)}>
              <span className="past-top">
                <span className="past-date">{shortDate(n.date)}</span>
                {n.reply?.animo && <span className={`mood-dot m${n.reply.animo}`} aria-label={`Ánimo ${n.reply.animo} de 5`}>{MOOD_WORD[n.reply.animo]}</span>}
              </span>
              <span className="past-text">{n.text}</span>
              {n.reply?.frase && <span className="past-phrase">{n.reply.frase}</span>}
            </button>
          ))}
        </section>
      )}

      {!hasText && past.length === 0 && editing && (
        <p className="fine center">Cada noche, unas líneas. Con el tiempo, Mentax irá viendo cómo eres y te lo contará en «Tú».</p>
      )}
    </div>
  )
}

/** Una noche pasada, para leerla entera (lo que escribiste, lo que contestó Mentax y la conversación). */
export function PastNight({ night, minor }: { night: Night; minor: boolean }) {
  return (
    <div className="past-night-view">
      <p className="hero-date">{longDate(night.date)}</p>
      <article className="my-night">
        <div className="my-night-head"><span>Lo que escribiste</span></div>
        {paragraphs(night.text).map((p, i) => <p key={i}>{p}</p>)}
      </article>
      {night.reply ? (
        <>
          {(night.reply.ayuda || detectRisk(night.text)) && <CrisisCard minor={minor} message={night.reply.ayuda} />}
          <article className="reply-card">
            <MentaxHead />
            {paragraphs(night.reply.mensaje).map((p, i) => <p key={i}>{p}</p>)}
            {night.reply.pregunta && <p className="reply-question">{night.reply.pregunta}</p>}
            {night.chat.map((l, i) => <p key={i} className={`chat-line ${l.role === 'me' ? 'me' : 'mentax'}`}>{l.text}</p>)}
            <p className="reply-phrase">{night.reply.frase}</p>
          </article>
        </>
      ) : (
        <p className="fine">Esa noche Mentax no llegó a contestar.</p>
      )}
    </div>
  )
}
