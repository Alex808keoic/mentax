'use client'

import { useEffect, useRef, useState } from 'react'
import { addDays } from '@/lib/dates'
import { lateNightDate, reflectionDate } from '@/lib/plan/night-day'
import type { JournalEntry, Night, NightMinutes } from '@/lib/model'
import { riskKinds } from '@/lib/safety'
import { askNight, askNightChat, AIUnavailableError, cachedPrompts, ensurePrompts, retryNightChat } from '@/lib/ai/client'
import { DAY_PROMPT, dayEntries, dayText, LATE_DAY_PROMPT } from '@/lib/plan/journal'
import { db, saveNightText } from '@/lib/store/db'
import type { AppData } from '../data'
import { longDate, paragraphs, shortDate } from '../format'
import { ArrowUp, PenLine, Plus, X } from 'lucide-react'
import { AppHeader, Chevron, CrisisCard, HelpHint, HelpLink, MentaxHead, Notice, Section, type Tab } from '../ui'

const MINUTE_OPTIONS: { value: NightMinutes; label: string }[] = [
  { value: 2, label: '2 min' },
  { value: 5, label: '5 min' },
  { value: 0, label: 'Sin prisa' },
]

const PLACEHOLDER: Record<NightMinutes, string> = {
  2: 'Unas líneas sobre lo que piensas o sientes ahora mismo.',
  5: 'Lo que te ronda: qué sientes, por qué crees que es y qué te dice de ti.',
  0: 'Sin prisa. Deja salir lo que tengas dentro, sin ordenarlo.',
}

const PROMPT_PLACEHOLDER = 'Contesta a tu manera, sin pensarlo demasiado.'

export { reflectionDate } from '@/lib/plan/night-day'

/**
 * Pedir que Reflexión se abra en «la de ayer» (desde Hoy). Se consume al montar la pantalla, una vez.
 */
let lateRequest: string | null = null
export function requestLateNight(date: string): void {
  lateRequest = date
}

const MOOD_WORD: Record<number, string> = { 1: 'Día duro', 2: 'Regular', 3: 'Normal', 4: 'Buen día', 5: 'Gran día' }

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length

/** El borrador de la entrada actual; el de una entrada nueva del mismo día va aparte. */
const draftKey = (date: string) => `mentax.draft.${date}`
const newDraftKey = (date: string) => `mentax.draft.${date}.new`

function readDraft(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeDraft(key: string, text: string) {
  try {
    if (text.trim()) window.localStorage.setItem(key, text)
    else window.localStorage.removeItem(key)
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
  const kinds = riskKinds(night.text, ...night.chat.filter((l) => l.role === 'me').map((l) => l.text))
  const last = night.chat[night.chat.length - 1]
  const waiting = last?.role === 'me'
  // Un doble toque no manda el mensaje dos veces (el estado de React tarda un instante en cambiar).
  const sendingChat = useRef(false)
  const send = () => {
    const text = message.trim()
    if (!text || busyChat || sendingChat.current) return
    sendingChat.current = true
    setTimeout(() => (sendingChat.current = false), 800)
    setMessage('')
    onChat(text)
  }
  return (
    <>
      {(kinds.length > 0 || reply.ayuda) && <CrisisCard minor={minor} message={reply.ayuda} kinds={kinds} />}
      <article className="reply">
        <MentaxHead />
        {paragraphs(reply.mensaje).map((p, i) => <p key={i}>{p}</p>)}
        {reply.pregunta && <p className="reply-question">{reply.pregunta}</p>}
        {night.chat.map((l, i) => (
          <p key={i} className={`chat-line ${l.role === 'me' ? 'me' : 'mentax'}`}>{l.text}</p>
        ))}
        {reply.frase && <p className="reply-phrase">{reply.frase}</p>}
        {busyChat && <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>}
        {chatError && <Notice text={chatError} action={waiting ? 'Reintentar' : undefined} onAction={onRetryChat} />}
        {chatError && <HelpHint />}
        <div className="reply-input">
          <input aria-label="Responder a Mentax" placeholder={reply.pregunta && night.chat.length === 0 ? 'Contéstale…' : 'Responder…'} value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} maxLength={1500} disabled={busyChat} />
          <button type="button" onClick={send} disabled={!message.trim() || busyChat} aria-label="Enviar">
            <ArrowUp size={20} strokeWidth={2.2} aria-hidden />
          </button>
        </div>
      </article>
    </>
  )
}

/** Las preguntas guía del día: tocas una y escribes a partir de ella. */
function PromptPicker({ dayPrompt, prompts, onPick }: { dayPrompt: string; prompts: string[] | null; onPick: (p: string) => void }) {
  return (
    <div className="prompts">
      <p className="prompts-label">Elige por dónde empezar o escribe libre</p>
      <button type="button" className="prompt-card day" onClick={() => onPick(dayPrompt)}>
        <PenLine size={18} strokeWidth={2} aria-hidden />
        <span>{dayPrompt}<small>Cuenta tu día, lo que quieras</small></span>
      </button>
      <p className="prompts-label">O piensa sobre ti</p>
      {prompts
        ? prompts.map((p) => (
            <button key={p} type="button" className="prompt-card" onClick={() => onPick(p)}>
              <PenLine size={18} strokeWidth={2} aria-hidden />
              <span>{p}</span>
            </button>
          ))
        : [0, 1, 2].map((i) => <span key={i} className="prompt-card skeleton" aria-hidden>·</span>)}
    </div>
  )
}

/** Una entrada anterior del mismo día: lo que escribiste y, plegado, lo que te dijo Mentax. */
function EarlierEntry({ entry, minor }: { entry: Pick<JournalEntry, 'prompt' | 'text' | 'reply' | 'chat'>; minor: boolean }) {
  const kinds = riskKinds(entry.text, ...entry.chat.filter((l) => l.role === 'me').map((l) => l.text))
  return (
    <article className="my-night">
      {entry.prompt && <p className="entry-prompt">{entry.prompt}</p>}
      {paragraphs(entry.text).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
      {(kinds.length > 0 || entry.reply?.ayuda) && <CrisisCard minor={minor} message={entry.reply?.ayuda ?? null} kinds={kinds} />}
      {entry.reply && (
        <details className="earlier-reply">
          <summary>Lo que te dijo Mentax</summary>
          <div className="reply">
            {paragraphs(entry.reply.mensaje).map((p, i) => <p key={i}>{p}</p>)}
            {entry.reply.pregunta && <p className="reply-question">{entry.reply.pregunta}</p>}
            {entry.chat.map((l, i) => <p key={i} className={`chat-line ${l.role === 'me' ? 'me' : 'mentax'}`}>{l.text}</p>)}
            {entry.reply.frase && <p className="reply-phrase">{entry.reply.frase}</p>}
          </div>
        </details>
      )}
    </article>
  )
}

export function NightScreen({ data, go, openNight }: { data: AppData; go: (tab: Tab) => void; openNight: (date: string) => void }) {
  const { me, nights } = data
  // La de ayer, si no la escribiste, se puede escribir hasta que acabe hoy (si quieres; la de hoy sigue siendo la principal).
  const lateDate = lateNightDate(data.today, new Set(nights.filter((n) => n.text.trim()).map((n) => n.date)), me?.createdAt)
  const [late, setLate] = useState(() => {
    const asked = lateRequest !== null && lateRequest === addDays(data.today, -1)
    lateRequest = null
    return asked
  })
  // Al cambiar de día, se vuelve a la de hoy.
  const shownToday = useRef(data.today)
  useEffect(() => {
    if (shownToday.current === data.today) return
    shownToday.current = data.today
    setLate(false)
  }, [data.today])
  // Si ya no se puede (la escribiste en otro móvil, o ya es otro día), se vuelve a la de hoy.
  useEffect(() => {
    if (late && lateDate === null && !nights.some((n) => n.date === addDays(data.today, -1) && n.text.trim())) setLate(false)
  }, [late, lateDate, nights, data.today])
  const date = late ? addDays(data.today, -1) : reflectionDate(data.today)
  const night = nights.find((n) => n.date === date)
  const hasText = !!night?.text.trim()
  const [editing, setEditing] = useState(!hasText)
  // Escribiendo otra entrada del mismo día (journaling): la actual pasa a «antes» al enviarla.
  const [adding, setAdding] = useState(false)
  const [prompt, setPrompt] = useState<string | null>(night?.prompt ?? null)
  const [prompts, setPrompts] = useState<string[] | null>(null)
  useEffect(() => {
    let live = true
    setPrompts(cachedPrompts(date))
    void ensurePrompts(date).then((list) => live && setPrompts(list))
    return () => {
      live = false
    }
  }, [date])
  // Versión de la noche al empezar a editar: si cambia en otra pestaña o móvil mientras tanto, se avisa antes de pisarla.
  const baseVersion = useRef(night?.updatedAt ?? 0)
  const submitting = useRef(false)
  const startEditing = () => {
    baseVersion.current = night?.updatedAt ?? 0
    setError('')
    setEditing(true)
  }
  const [text, setText] = useState(() => night?.text || readDraft(draftKey(date)))
  const currentDraft = adding ? newDraftKey(date) : draftKey(date)
  const [minutes, setMinutes] = useState<NightMinutes>(night?.minutes ?? me?.nightMinutes ?? 5)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [busyChat, setBusyChat] = useState(false)
  const [chatError, setChatError] = useState('')
  const left = useWritingTimer(minutes, editing && text.trim().length > 0)
  const minor = (me?.age ?? 18) < 18
  const kinds = riskKinds(text)

  // Si cambia de día con la pantalla abierta, empieza en blanco.
  const shownDate = useRef(date)
  useEffect(() => {
    if (shownDate.current === date) return
    shownDate.current = date
    const n = nights.find((x) => x.date === date)
    setText(n?.text || readDraft(draftKey(date)))
    setPrompt(n?.prompt ?? null)
    setEditing(!n?.text.trim())
    setAdding(false)
    setError('')
    baseVersion.current = n?.updatedAt ?? 0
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
    if (!clean || sending || submitting.current) return
    submitting.current = true
    try {
      const current = await db.nights.get(date)
      if (current && current.updatedAt > baseVersion.current && current.text.trim() !== clean && current.text.trim()) {
        baseVersion.current = current.updatedAt
        setError('Esta noche se ha cambiado en otra pestaña o dispositivo. Si vuelves a enviar, se guardará lo que tienes aquí.')
        return
      }
      await submitText(clean)
    } finally {
      submitting.current = false
    }
  }

  const submitText = async (clean: string) => {
    const unchanged = !adding && clean === night?.text && minutes === night?.minutes && (night?.prompt ?? null) === prompt && !!night?.reply
    await saveNightText(date, clean, minutes, { prompt, newEntry: adding })
    writeDraft(currentDraft, '')
    setEditing(false)
    setAdding(false)
    if (!unchanged) await ask()
  }

  /** Otra entrada hoy: lo de antes queda guardado arriba y esta empieza en blanco. */
  const startNewEntry = () => {
    baseVersion.current = night?.updatedAt ?? 0
    setError('')
    setChatError('')
    setText(readDraft(newDraftKey(date)))
    setPrompt(null)
    setAdding(true)
    setEditing(true)
  }

  const cancelEditing = () => {
    setText(night?.text ?? '')
    setPrompt(night?.prompt ?? null)
    setAdding(false)
    setEditing(false)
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
  // Las preguntas que ya usaste hoy no se vuelven a proponer.
  const usedToday = new Set(night ? [night.prompt, ...(night.entries ?? []).map((e) => e.prompt)].filter(Boolean) : [])
  const freshPrompts = prompts?.filter((p) => !usedToday.has(p)) ?? null
  const earlier = night?.entries ?? []
  const showEarlier = adding ? [...earlier, ...(night && hasText ? [{ prompt: night.prompt ?? null, text: night.text, reply: night.reply, chat: night.chat }] : [])] : earlier
  const timerPct = left === null ? 0 : 100 - (left / (minutes * 60_000)) * 100
  const timerText = left === null ? '' : left === 0 ? 'Se acabó tu tiempo: termina la idea y envíalo.' : `Te quedan ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`

  return (
    <div className="screen night">
      <AppHeader />
      <div className="title-block">
        <p className="kicker">{date === data.today ? longDate(date) : late ? `${longDate(date)} · la de ayer` : `${longDate(date)} · anoche`}</p>
        <h1>{adding ? 'Otra entrada' : hasText && !editing ? (date === data.today ? 'Tu página de hoy' : 'Tu página de ayer') : late ? '¿Qué te rondó ayer?' : '¿Qué te ronda hoy?'}</h1>
        {late && (
          <button type="button" className="btn-link small" onClick={() => setLate(false)}>Volver a la de hoy</button>
        )}
        {!late && lateDate && editing && !text.trim() && (
          <button type="button" className="btn-link small" onClick={() => setLate(true)}>¿Ayer no escribiste? Puedes hacerlo hasta el final de hoy</button>
        )}
      </div>

      <div className="desk-group desk-col">
      {showEarlier.length > 0 && (
        <div className="earlier">
          {showEarlier.map((e, i) => <EarlierEntry key={i} entry={e} minor={minor} />)}
        </div>
      )}
      {editing ? (
        <div className="write">
          {!prompt && !text.trim() && <PromptPicker dayPrompt={late || date !== data.today ? LATE_DAY_PROMPT : DAY_PROMPT} prompts={freshPrompts} onPick={setPrompt} />}

          <div className="seg" role="radiogroup" aria-label="Tiempo para escribir">
            {MINUTE_OPTIONS.map((o) => (
              <button key={o.value} type="button" role="radio" className={minutes === o.value ? 'on' : ''} aria-checked={minutes === o.value} onClick={() => setMinutes(o.value)}>{o.label}</button>
            ))}
          </div>

          <div className="write-paper">
            {prompt && (
              <p className="write-prompt">
                <span>{prompt}</span>
                <button type="button" onClick={() => setPrompt(null)} aria-label="Quitar la pregunta y escribir libre"><X size={18} strokeWidth={2} aria-hidden /></button>
              </p>
            )}
            <textarea
              className="night-text"
              aria-label={prompt ? `Tu respuesta a: ${prompt}` : 'Lo que escribes'}
              rows={minutes === 2 ? 6 : minutes === 5 ? 8 : 11}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                writeDraft(currentDraft, e.target.value)
              }}
              placeholder={prompt ? PROMPT_PLACEHOLDER : PLACEHOLDER[minutes]}
              maxLength={6000}
            />
            <div className="write-meta" role="timer" aria-live="off">
              <span>{timerText || (text.trim() ? `${words(text)} ${words(text) === 1 ? 'palabra' : 'palabras'}` : 'Se guarda solo mientras escribes')}</span>
              {left !== null && <span className="timer-bar"><i style={{ width: `${timerPct}%` }} /></span>}
            </div>
          </div>

          {kinds.length > 0 ? <CrisisCard minor={minor} kinds={kinds} /> : <HelpLink minor={minor} />}

          {error && !sending && <Notice text={error} />}
          {(text.trim() || hasText) && (
            <div className="row-actions">
              {hasText && (
                <button type="button" className="btn-ghost" onClick={cancelEditing}>Cancelar</button>
              )}
              <button type="button" className="btn-primary" onClick={() => void submit()} disabled={!text.trim() || sending}>
                {sending ? 'Mentax está leyendo…' : 'Enviar a Mentax'}
              </button>
            </div>
          )}
        </div>
      ) : (
        night && (
          <>
            <article className="my-night">
              <div className="entry-head">
                <span className="entry-label">{earlier.length ? 'Lo último que escribiste' : 'Lo que escribiste'}</span>
                <button type="button" className="btn-link small" onClick={startEditing}>Cambiar</button>
              </div>
              {night.prompt && <p className="entry-prompt">{night.prompt}</p>}
              {paragraphs(night.text).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
            </article>

            {sending && (
              <div className="reply" role="status">
                <MentaxHead />
                <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>
              </div>
            )}

            {!sending && night.reply && <MentaxReply night={night} minor={minor} busyChat={busyChat} chatError={chatError} onChat={(t) => void chat(t)} onRetryChat={() => void retryChat()} />}

            {!sending && !night.reply && (
              <>
                {riskKinds(night.text).length > 0 && <CrisisCard minor={minor} kinds={riskKinds(night.text)} />}
                <Notice text={error || 'Guardado. Cuando quieras, Mentax te contesta.'} action={error ? 'Reintentar' : 'Pedir respuesta'} onAction={() => void ask()} />
                {/* Sin respuesta de Mentax, el 024 a mano aunque la red local no haya reconocido nada. */}
                {riskKinds(night.text).length === 0 && <HelpHint />}
              </>
            )}

            {!sending && !busyChat && (
              <button type="button" className="btn-secondary new-entry" onClick={startNewEntry}>
                <Plus size={18} strokeWidth={2.2} aria-hidden />
                Escribir otra entrada
              </button>
            )}
          </>
        )
      )}

      </div>

      {past.length > 0 && (
        <Section title="Días anteriores">
          <div className="list">
            {past.map((n) => (
              <button key={n.date} type="button" className="row" onClick={() => openNight(n.date)}>
                <span className="row-main">
                  <span className="row-title">{shortDate(n.date)}</span>
                  <span className="row-sub clamp">{dayText(n)}</span>
                  {(n.entries?.length ?? 0) > 0 && <span className="entry-count">{(n.entries?.length ?? 0) + 1} entradas</span>}
                </span>
                {n.reply?.animo && <span className={`mood m${n.reply.animo}`} aria-label={`Ánimo: ${MOOD_WORD[n.reply.animo]}`}>{MOOD_WORD[n.reply.animo]}</span>}
                <Chevron />
              </button>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}

/** Una noche pasada, para leerla entera (lo que escribiste, lo que contestó Mentax y la conversación). */
export function PastNight({ night, minor }: { night: Night; minor: boolean }) {
  const earlier = dayEntries(night).length > 1 ? night.entries ?? [] : []
  return (
    <div className="past-night-view">
      <p className="kicker">{longDate(night.date)}</p>
      {earlier.map((e, i) => <EarlierEntry key={i} entry={e} minor={minor} />)}
      <article className="my-night">
        <div className="entry-head"><span className="entry-label">{earlier.length ? 'Lo último que escribiste' : 'Lo que escribiste'}</span></div>
        {night.prompt && <p className="entry-prompt">{night.prompt}</p>}
        {paragraphs(night.text).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
      </article>
      {night.reply ? (
        <>
          {(night.reply.ayuda || riskKinds(night.text).length > 0) && <CrisisCard minor={minor} message={night.reply.ayuda} kinds={riskKinds(night.text)} />}
          <article className="reply">
            <MentaxHead />
            {paragraphs(night.reply.mensaje).map((p, i) => <p key={i}>{p}</p>)}
            {night.reply.pregunta && <p className="reply-question">{night.reply.pregunta}</p>}
            {night.chat.map((l, i) => <p key={i} className={`chat-line ${l.role === 'me' ? 'me' : 'mentax'}`}>{l.text}</p>)}
            {night.reply.frase && <p className="reply-phrase">{night.reply.frase}</p>}
          </article>
        </>
      ) : (
        <p className="fine">Ese día Mentax no llegó a contestar.</p>
      )}
    </div>
  )
}
