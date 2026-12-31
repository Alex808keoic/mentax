'use client'

import { useEffect, useRef, useState } from 'react'
import { addDays } from '@/lib/dates'
import { lateNightDate, reflectionDate } from '@/lib/plan/night-day'
import type { JournalEntry, Mood, Night } from '@/lib/model'
import { riskKinds } from '@/lib/safety'
import { askNight, askNightChat, AIUnavailableError, ensurePrompts, retryNightChat } from '@/lib/ai/client'
import { dayEntries, dayPath, localPrompts, nextQuestion, pathOf, stepsFor, usedPrompts, youPath, type WritingPath } from '@/lib/plan/journal'
import { db, saveNightMood, saveNightText, shareNight } from '@/lib/store/db'
import type { AppData } from '../data'
import { longDate, paragraphs } from '../format'
import { ArrowDown, ArrowUp, Lock, Plus } from 'lucide-react'
import { HowItWent, MoodPicker, PastPages, PathSheet, PrivateTag, TomorrowCard } from '../journal'
import { AppHeader, CrisisCard, HelpHint, HelpLink, MentaxHead, Notice, type Tab } from '../ui'

export { reflectionDate } from '@/lib/plan/night-day'

/**
 * Pedir que Reflexión se abra en «la de ayer» (desde Hoy). Se consume al montar la pantalla, una vez.
 */
let lateRequest: string | null = null
export function requestLateNight(date: string): void {
  lateRequest = date
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length

/** Las preguntas con las que se escribió la entrada actual. */
const askedOf = (n: Night | undefined): string[] => [n?.prompt ?? null, ...(n?.guide ?? [])].filter((q): q is string => !!q)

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

/** Cuánto se espera a la IA para «Una pregunta para ti» antes de sacar una del banco local. */
const QUESTION_WAIT = 6_000

function MentaxReply({ night, minor, closed, busyChat, chatError, onChat, onRetryChat }: { night: Night; minor: boolean; /** Ahora es solo para la persona: se lee, pero no se sigue hablando. */ closed: boolean; busyChat: boolean; chatError: string; onChat: (text: string) => void; onRetryChat: () => void }) {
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
        {!closed && <div className="reply-input">
          <input aria-label="Responder a Mentax" placeholder={reply.pregunta && night.chat.length === 0 ? 'Contéstale…' : 'Responder…'} value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} maxLength={1500} disabled={busyChat} />
          <button type="button" onClick={send} disabled={!message.trim() || busyChat} aria-label="Enviar">
            <ArrowUp size={20} strokeWidth={2.2} aria-hidden />
          </button>
        </div>}
      </article>
    </>
  )
}

/** Una entrada anterior del mismo día: lo que escribiste y, plegado, lo que te dijo Mentax. */
function EarlierEntry({ entry, minor }: { entry: Pick<JournalEntry, 'prompt' | 'text' | 'reply' | 'chat' | 'private'>; minor: boolean }) {
  const kinds = riskKinds(entry.text, ...entry.chat.filter((l) => l.role === 'me').map((l) => l.text))
  return (
    <article className="my-night">
      {entry.private && <PrivateTag />}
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
  // Escribiendo otra entrada del mismo día: la actual pasa a «antes» al enviarla.
  const [adding, setAdding] = useState(false)
  // De qué escribe (null = página en blanco) y las preguntas que ya ha abierto, en orden: la última es la que se ve.
  const opening = dayPath(date, null, [], late || date !== data.today).steps[0]
  const [other, setOther] = useState<WritingPath | 'free' | null>(() => (hasText ? pathOf(night?.prompt) : null))
  const [asked, setAsked] = useState<string[]>(() => (hasText ? askedOf(night) : [opening]))
  const [picking, setPicking] = useState(false)
  const [searching, setSearching] = useState(false)
  // Lo que había escrito al empezar a editar: si cambia en otra pestaña o móvil mientras tanto, se avisa antes de pisarlo.
  const baseText = useRef(night?.text.trim() ?? '')
  const submitting = useRef(false)
  const paper = useRef<HTMLTextAreaElement>(null)
  const startEditing = () => {
    baseText.current = night?.text.trim() ?? ''
    setError('')
    setEditing(true)
  }
  const [text, setText] = useState(() => night?.text || readDraft(draftKey(date)))
  const currentDraft = adding ? newDraftKey(date) : draftKey(date)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [busyChat, setBusyChat] = useState(false)
  const [chatError, setChatError] = useState('')
  const minor = (me?.age ?? 18) < 18
  const kinds = riskKinds(text)

  // Si cambia de día con la pantalla abierta, empieza en blanco.
  const shownDate = useRef(date)
  useEffect(() => {
    if (shownDate.current === date) return
    shownDate.current = date
    const n = nights.find((x) => x.date === date)
    setText(n?.text || readDraft(draftKey(date)))
    setOther(n?.text.trim() ? pathOf(n.prompt) : null)
    setAsked(n?.text.trim() ? askedOf(n) : [opening])
    setEditing(!n?.text.trim())
    setAdding(false)
    setPicking(false)
    setError('')
    baseText.current = n?.text.trim() ?? ''
  }, [date, nights, opening])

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

  const submit = async (onlyMe: boolean) => {
    const clean = text.trim()
    if (!clean || sending || submitting.current) return
    submitting.current = true
    try {
      const current = (await db.nights.get(date))?.text.trim() ?? ''
      if (current && current !== baseText.current && current !== clean) {
        baseText.current = current
        setError('Esta página se ha cambiado en otra pestaña o dispositivo. Si vuelves a guardar, se quedará lo que tienes aquí.')
        return
      }
      const answered = !adding && clean === night?.text && (night?.prompt ?? null) === (asked[0] ?? null) && !!night?.reply
      await saveNightText(date, clean, 0, { prompt: asked[0] ?? null, guide: asked.slice(1), newEntry: adding, private: onlyMe })
      writeDraft(currentDraft, '')
      setEditing(false)
      setAdding(false)
      if (!onlyMe && !answered) await ask()
    } finally {
      submitting.current = false
    }
  }

  /** Otra entrada hoy: lo de antes queda guardado arriba y esta empieza en blanco. */
  const startNewEntry = () => {
    baseText.current = night?.text.trim() ?? ''
    setError('')
    setChatError('')
    setText(readDraft(newDraftKey(date)))
    setOther('free')
    setAsked([])
    setAdding(true)
    setEditing(true)
  }

  const cancelEditing = () => {
    setText(night?.text ?? '')
    setOther(pathOf(night?.prompt))
    setAsked(askedOf(night))
    setAdding(false)
    setEditing(false)
  }

  const toPaper = () => requestAnimationFrame(() => {
    const el = paper.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  })

  const pickPath = (path: WritingPath | 'free') => {
    // Contar el día sigue cambiando con el ánimo: no se fija.
    setOther(path !== 'free' && path.id === 'day' ? null : path)
    setAsked(path === 'free' ? [] : [path.steps[0]])
    setPicking(false)
    toPaper()
  }

  /** Una pregunta de la IA para esta persona; si tarda o no hay, una del banco. */
  const pickYou = async () => {
    setSearching(true)
    const local = localPrompts(date, me?.areas ?? [], usedPrompts(nights))
    const list = await Promise.race([ensurePrompts(date).catch(() => local), new Promise<string[]>((ok) => setTimeout(() => ok(local), QUESTION_WAIT))])
    const used = new Set([...(night ? [night.prompt, ...(night.entries ?? []).map((e) => e.prompt)] : []), asked[0]])
    setSearching(false)
    pickPath(youPath(list.find((q) => !used.has(q)) ?? local.find((q) => !used.has(q)) ?? local[0]))
  }

  /** La pregunta siguiente: el texto sigue en la misma página, en otro párrafo. */
  const goOn = (question: string) => {
    const next = `${text.trimEnd()}\n\n`
    setAsked((list) => [...list, question])
    setText(next)
    writeDraft(currentDraft, next)
    toPaper()
  }

  const share = async () => {
    await shareNight(date)
    await ask()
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

  const earlier = night?.entries ?? []
  const showEarlier = adding ? [...earlier, ...(night && hasText ? [{ prompt: night.prompt ?? null, text: night.text, reply: night.reply, chat: night.chat, private: night.private }] : [])] : earlier
  const mood = night?.mood ?? null
  const feelings = night?.feelings ?? []
  const day = dayPath(date, mood, feelings, late || date !== data.today)
  const steps = other === 'free' ? [] : stepsFor(other ?? day, me?.nightMinutes === 2)
  const question = asked[asked.length - 1]
  // Con señales de riesgo no se sigue preguntando: lo primero es la ayuda.
  const next = kinds.length === 0 && words(text) >= 3 ? nextQuestion(steps, asked) : null
  const written = night?.text ?? ''
  const serious = riskKinds(written).length > 0 || !!night?.reply?.ayuda
  const hour = new Date().getHours()
  const closing = !late && !serious && (hour >= 19 || hour < 7)

  return (
    <div className="screen night">
      <AppHeader />
      <div className="title-block">
        <p className="kicker">{date === data.today ? longDate(date) : late ? `${longDate(date)} · la de ayer` : `${longDate(date)} · anoche`}</p>
        <h1>{adding ? 'Otra entrada' : hasText && !editing ? (date === data.today ? 'Tu página de hoy' : 'Tu página de ayer') : late ? '¿Cómo fue ayer?' : '¿Cómo ha ido el día?'}</h1>
        {late && (
          <button type="button" className="btn-link small" onClick={() => setLate(false)}>Volver a la de hoy</button>
        )}
        {!late && lateDate && editing && !text.trim() && (
          <button type="button" className="btn-link small" onClick={() => setLate(true)}>Ayer no escribiste: aún puedes</button>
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
          <MoodPicker mood={mood} feelings={feelings} label={late ? 'Cómo fue ayer' : 'Cómo ha ido el día'} onChange={(m: Mood | null, f) => void saveNightMood(date, m, f)} />

          <div className="write-paper">
            {question && <p className="write-prompt" key={question} aria-live="polite">{question}</p>}
            <textarea
              ref={paper}
              className="night-text"
              aria-label={question ?? 'Lo que escribes'}
              rows={6}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                writeDraft(currentDraft, e.target.value)
              }}
              placeholder="Como te salga. Nadie lo va a corregir."
              maxLength={6000}
            />
            {next ? (
              <button type="button" className="write-next" onClick={() => goOn(next)}>
                <span><small>Para seguir, si quieres</small>{next}</span>
                <ArrowDown size={18} strokeWidth={2.2} aria-hidden />
              </button>
            ) : (
              <p className="write-meta">{text.trim() ? `${words(text)} ${words(text) === 1 ? 'palabra' : 'palabras'}` : 'Se guarda solo mientras escribes'}</p>
            )}
          </div>

          {kinds.length > 0 && <CrisisCard minor={minor} kinds={kinds} />}
          {error && !sending && <Notice text={error} />}
          {text.trim() && (
            <div className="write-save">
              <div className="row-actions">
                <button type="button" className="btn-ghost" onClick={() => void submit(true)} disabled={sending}><Lock size={15} strokeWidth={2.2} aria-hidden />Solo para mí</button>
                <button type="button" className="btn-primary" onClick={() => void submit(false)} disabled={sending}>{sending ? 'Mentax está leyendo…' : 'Contárselo a Mentax'}</button>
              </div>
              <p className="fine">«Solo para mí» se guarda igual, pero la IA no lo lee.</p>
            </div>
          )}

          <div className="write-links">
            <button type="button" className="btn-link small" onClick={() => setPicking(true)}>Escribir de otra cosa</button>
            {hasText && <button type="button" className="btn-link small quiet" onClick={cancelEditing}>Cancelar</button>}
          </div>

          {kinds.length === 0 && <HelpLink minor={minor} />}
        </div>
      ) : (
        night && (
          <>
            <article className="my-night">
              <div className="entry-head">
                <span className="entry-label">{earlier.length ? 'Lo último que escribiste' : 'Lo que escribiste'}</span>
                <button type="button" className="btn-link small" onClick={startEditing}>Cambiar</button>
              </div>
              <HowItWent night={night} />
              {night.prompt && <p className="entry-prompt">{night.prompt}</p>}
              {paragraphs(night.text).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
              {night.private && <PrivateTag />}
            </article>

            {sending && (
              <div className="reply" role="status">
                <MentaxHead />
                <p className="chat-line mentax typing" aria-label="Mentax está escribiendo"><i /><i /><i /></p>
              </div>
            )}

            {!sending && night.reply && <MentaxReply night={night} minor={minor} closed={!!night.private} busyChat={busyChat} chatError={chatError} onChat={(t) => void chat(t)} onRetryChat={() => void retryChat()} />}

            {!sending && !night.reply && (
              <>
                {riskKinds(night.text).length > 0 && <CrisisCard minor={minor} kinds={riskKinds(night.text)} />}
                {night.private
                  ? <Notice text="Guardado solo para ti. Mentax no lo ha leído." action="Que lo lea" onAction={() => void share()} />
                  : <Notice text={error || 'Guardado. Cuando quieras, Mentax te contesta.'} action={error ? 'Reintentar' : 'Pedir respuesta'} onAction={() => void ask()} />}
                {/* Sin respuesta de Mentax, el 024 a mano aunque la red local no haya reconocido nada. */}
                {riskKinds(night.text).length === 0 && (night.private ? <HelpLink minor={minor} /> : <HelpHint />)}
              </>
            )}

            {!sending && closing && <TomorrowCard tasks={data.tasks} today={data.today} tomorrow={addDays(date, 1)} />}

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

      <PastPages nights={nights} date={date} onOpen={openNight} />

      {picking && <PathSheet day={day} current={other === 'free' ? 'free' : other?.id ?? 'day'} busy={searching} onPick={(p) => pickPath(p)} onYou={() => void pickYou()} onFree={() => pickPath('free')} onClose={() => setPicking(false)} />}
    </div>
  )
}

/** Una noche pasada, para leerla entera (lo que escribiste, lo que contestó Mentax y la conversación). */
export function PastNight({ night, minor }: { night: Night; minor: boolean }) {
  const earlier = dayEntries(night).length > 1 ? night.entries ?? [] : []
  return (
    <div className="past-night-view">
      <p className="kicker">{longDate(night.date)}</p>
      <HowItWent night={night} />
      {earlier.map((e, i) => <EarlierEntry key={i} entry={e} minor={minor} />)}
      <article className="my-night">
        <div className="entry-head"><span className="entry-label">{earlier.length ? 'Lo último que escribiste' : 'Lo que escribiste'}</span></div>
        {night.prompt && <p className="entry-prompt">{night.prompt}</p>}
        {paragraphs(night.text).map((p, i) => <p key={i} className="entry-text">{p}</p>)}
        {night.private && <PrivateTag />}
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
        <>
          {riskKinds(night.text).length > 0 && <CrisisCard minor={minor} kinds={riskKinds(night.text)} />}
          {!night.private && <p className="fine">Ese día Mentax no llegó a contestar.</p>}
        </>
      )}
    </div>
  )
}
