/**
 * Time boxing: una «caja» es un rato con límite para una sola cosa. Eliges qué quieres dejar hecho y cuántos minutos
 * le das; al acabar, dices cómo ha quedado. Con eso, Mentax aprende cuánto tardas de verdad («Tu ritmo»).
 *
 * - El reloj sale de la hora a la que empezó, no de contar segundos: con el móvil bloqueado sigue bien.
 * - Las cajas no cuentan en el % del día: lo que cuenta es dejar la tarea hecha, no sumar minutos.
 *
 * Funciones puras. Se guardan en la tabla `boxes`; la que está en marcha, en ajustes, solo en este dispositivo.
 */
import { addDays } from '../dates'
import type { ActiveBox, BoxResult, BoxTarget, DayKey, Task, TimeBox, WeekBoxes } from '../model'
import { colorOf, studyTitle, type StudyItem, type StudyState } from './study'

const MIN = 60_000

/** Los minutos que se eligen de un toque. */
export const BOX_MINUTES: readonly number[] = [10, 20, 30, 45, 60]
export const MAX_BOX = 120
const STEP = 5
/** Pasado este rato de más, lo normal es que se quedara abierta: se pregunta cuánto fue de verdad. */
export const STALE_MINUTES = 10
/** Los minutos que añade «5 minutos más». */
export const EXTRA_MINUTES = 5

const clampBox = (n: number) => Math.max(1, Math.min(MAX_BOX, Math.round(n)))
const to5 = (n: number) => Math.round(n / STEP) * STEP

/** De 5 en 5, sin bajar de 5 (salvo que ya empezara más abajo, como «3 minutos»). */
export function stepMinutes(value: number, dir: 1 | -1): number {
  if (dir > 0) return Math.min(MAX_BOX, Math.floor(value / STEP) * STEP + STEP)
  return Math.max(Math.min(value, STEP), Math.ceil(value / STEP) * STEP - STEP)
}

// ── El reloj ────────────────────────────────────────────

/** Lo que lleva en marcha, sin contar las pausas. */
export function rawElapsed(box: Pick<ActiveBox, 'elapsed' | 'runningSince'>, now: number): number {
  return box.elapsed + (box.runningSince === null ? 0 : Math.max(0, now - box.runningSince))
}

export interface BoxClock {
  /** Lo que cuenta como dedicado: en «parar del todo», nunca más que el límite. */
  elapsed: number
  left: number
  /** Lo que se ha pasado del límite (solo con aviso suave). */
  over: number
  ended: boolean
  paused: boolean
  /** Se ha pasado tanto que seguramente se quedó abierta. */
  stale: boolean
  /** 0–100, lo que ha pasado del tiempo elegido. */
  pct: number
}

export function boxClock(box: ActiveBox, now: number): BoxClock {
  const raw = rawElapsed(box, now)
  const limit = (box.minutes + box.extra) * MIN
  const over = box.mode === 'hard' ? 0 : Math.max(0, raw - limit)
  return {
    elapsed: box.mode === 'hard' ? Math.min(raw, limit) : raw,
    left: Math.max(0, limit - raw),
    over,
    ended: raw >= limit,
    paused: box.runningSince === null,
    stale: over > STALE_MINUTES * MIN,
    pct: Math.min(100, (raw / limit) * 100),
  }
}

export function pause(box: ActiveBox, now: number): ActiveBox {
  return box.runningSince === null ? box : { ...box, elapsed: rawElapsed(box, now), runningSince: null }
}

export function resume(box: ActiveBox, now: number): ActiveBox {
  return box.runningSince === null ? { ...box, runningSince: now } : box
}

/** «5 minutos más», contados desde ahora: si ya se había pasado 2, el límite nuevo queda a 5 de aquí. */
export function extend(box: ActiveBox, now: number, minutes: number = EXTRA_MINUTES): ActiveBox {
  const used = Math.max((box.minutes + box.extra) * MIN, rawElapsed(box, now))
  return { ...box, extra: used / MIN + minutes - box.minutes }
}

/** La caja terminada, lista para guardar. `spentMs`: lo que se ha dedicado de verdad. */
export function closeBox(box: ActiveBox, result: BoxResult, spentMs: number, now: number): TimeBox {
  return {
    id: box.id,
    date: box.date,
    source: box.source,
    refId: box.refId,
    title: box.title,
    ...(box.group ? { group: box.group } : {}),
    ...(box.planId ? { planId: box.planId } : {}),
    goal: box.goal,
    minutes: box.minutes,
    mode: box.mode,
    spent: Math.max(1, Math.round(spentMs / MIN)),
    result,
    startedAt: box.startedAt,
    endedAt: now,
  }
}

/** Un repaso cuenta si se le ha dedicado al menos la mitad de lo previsto. */
export const boxCounts = (box: Pick<TimeBox, 'spent' | 'minutes'>) => box.spent * 2 >= box.minutes

/** «24:05»; con más de una hora, «75:20». */
export function clockText(ms: number, round: 'up' | 'down' = 'up'): string {
  const s = round === 'up' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** «25 min», «1 h», «1 h 15 min». */
export function minutesText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

// ── Qué se puede meter en una caja ──────────────────────

/** Las propuestas de Mentax que son «ponerse a algo un rato». Beber agua, dormir, los amigos o descansar no llevan reloj. */
const BOXABLE = new Set([
  'health-walk', 'sport-stretch', 'sport-walk', 'sport-core', 'sport-practice',
  'study-focus', 'study-plan', 'study-review', 'study-desk', 'study-start', 'study-exam',
  'home-room', 'home-dishes', 'home-clothes', 'home-help', 'money-earn', 'habits-now',
])

/** Los minutos que ya dice el nombre («25 minutos de estudio sin móvil»), o null. */
export function minutesInTitle(title: string): number | null {
  const n = title.match(/(\d{1,3})\s*min(?:uto)?s?\b/i)
  if (n) return Number(n[1]) > 0 ? clampBox(Number(n[1])) : null
  if (/\bmedia hora\b/i.test(title)) return 30
  if (/\buna hora\b/i.test(title)) return 60
  return null
}

/** Una tarea del día, lista para una caja; null si no es de las que llevan reloj. */
export function taskTarget(task: Pick<Task, 'id' | 'title' | 'templateId' | 'origin'>): BoxTarget | null {
  if (task.templateId && !task.templateId.startsWith('goal-') && !BOXABLE.has(task.templateId)) return null
  const minutes = minutesInTitle(task.title)
  return {
    source: 'task',
    refId: task.id,
    title: task.title,
    ...(minutes ? { minutes } : {}),
    // Con los minutos en el nombre siempre tarda eso, y un paso hacia un objetivo es distinto cada día: no se comparan.
    ...(!minutes && task.origin !== 'goal' ? { group: task.title } : {}),
  }
}

/** Deberes, trabajo o repaso, listo para una caja. El día del examen ya no se reparte: null. */
export function studyTarget(item: StudyItem, today: DayKey, state: StudyState | null | undefined): BoxTarget | null {
  if (item.kind === 'exam' && item.due <= today) return null
  return {
    source: 'study',
    refId: item.id,
    title: studyTitle(item, today),
    color: colorOf(state, item.subject),
    ...(item.kind === 'exam' && item.boxes ? { minutes: clampBox(item.boxes.minutes) } : {}),
    // Repasar o un trabajo largo ocupan lo que les des: solo los deberes dicen cuánto tardas.
    ...(item.kind === 'homework' ? { group: item.subject } : {}),
  }
}

// ── Tu ritmo ────────────────────────────────────────────

/** Algo que se terminó: lo que calculaste la primera vez y lo que llevó en total, aunque fueran varias cajas. */
interface Unit {
  name: string
  planned: number
  spent: number
  at: number
}

const unitKey = (b: Pick<TimeBox, 'source' | 'refId' | 'date'>) => (b.source === 'task' ? `task|${b.refId}|${b.date}` : `study|${b.refId}`)
const norm = (s: string) => s.trim().toLowerCase()
const byStart = (a: TimeBox, b: TimeBox) => a.startedAt - b.startedAt

function finishedUnits(boxes: readonly TimeBox[]): Unit[] {
  const open = new Map<string, { planned: number; spent: number }>()
  const out: Unit[] = []
  for (const b of [...boxes].sort(byStart)) {
    const key = unitKey(b)
    const u = open.get(key) ?? { planned: b.minutes, spent: 0 }
    u.spent += b.spent
    if (b.result === 'done') {
      open.delete(key)
      if (b.group) out.push({ name: b.group, ...u, at: b.endedAt })
    } else open.set(key, u)
  }
  return out
}

/** Lo que calculaste y lo que ha llevado eso que acabas de cerrar, sumando sus cajas anteriores. */
export function unitOf(boxes: readonly TimeBox[], box: TimeBox): { planned: number; spent: number; boxes: number } {
  const before = boxes.filter((b) => b.id !== box.id && unitKey(b) === unitKey(box) && b.startedAt < box.startedAt).sort(byStart)
  const lastDone = before.findLastIndex((b) => b.result === 'done')
  const all = [...before.slice(lastDone + 1), box]
  return { planned: all[0].minutes, spent: all.reduce((sum, b) => sum + b.spent, 0), boxes: all.length }
}

export interface Rhythm {
  name: string
  /** Cuántas veces se ha terminado. */
  times: number
  /** Minutos de más (o de menos, en negativo) sobre lo calculado. */
  diff: number
  /** Lo que suele llevar. */
  usual: number
}

const median = (list: readonly number[]): number => {
  const s = [...list].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Con menos veces, es casualidad y no se dice nada. */
export const RHYTHM_MIN = 3
/** Solo lo último: el ritmo cambia con el curso. */
const RHYTHM_LAST = 10

/** Tu ritmo en cada cosa, de la que más has hecho a la que menos. La mediana, para que un día raro no lo cambie. */
export function rhythms(boxes: readonly TimeBox[]): Rhythm[] {
  const groups = new Map<string, Unit[]>()
  for (const u of finishedUnits(boxes)) {
    const key = norm(u.name)
    groups.set(key, [...(groups.get(key) ?? []), u])
  }
  return [...groups.values()]
    .filter((units) => units.length >= RHYTHM_MIN)
    .map((units) => {
      const last = units.sort((a, b) => a.at - b.at).slice(-RHYTHM_LAST)
      return { name: last[last.length - 1].name, times: units.length, diff: Math.round(median(last.map((u) => u.spent - u.planned))), usual: Math.round(median(last.map((u) => u.spent))) }
    })
    .sort((a, b) => b.times - a.times)
}

export function rhythmOf(boxes: readonly TimeBox[], name: string | undefined): Rhythm | undefined {
  return name ? rhythms(boxes).find((r) => norm(r.name) === norm(name)) : undefined
}

/** Debajo del nombre: «Unos 15 min más de lo que calculas · sueles tardar 40 min». */
export function rhythmText(r: Pick<Rhythm, 'diff' | 'usual'>): string {
  const off = to5(Math.abs(r.diff))
  const usual = `sueles tardar ${minutesText(r.usual)}`
  if (Math.abs(r.diff) < STEP) return `Lo calculas bien · ${usual}`
  return `Unos ${off} min ${r.diff > 0 ? 'más' : 'menos'} de lo que calculas · ${usual}`
}

/** Los minutos que propone para empezar: los que ya tiene, los que sueles tardar o un rato normal. */
export function suggestMinutes(target: BoxTarget, boxes: readonly TimeBox[]): number {
  if (target.minutes) return target.minutes
  const r = rhythmOf(boxes, target.group)
  if (r) return Math.max(10, Math.min(60, to5(r.usual)))
  return target.source === 'study' ? 30 : 20
}

/** Lo de una semana para el repaso del domingo; sin ninguna caja, nada. */
export function weekBoxes(boxes: readonly TimeBox[], weekStart: DayKey): WeekBoxes | undefined {
  const end = addDays(weekStart, 6)
  const week = boxes.filter((b) => b.date >= weekStart && b.date <= end)
  if (!week.length) return undefined
  // Varias cajas para lo mismo son una sola cosa: cuenta si acabó hecha.
  const things = new Map<string, boolean>()
  for (const b of week) things.set(unitKey(b), (things.get(unitKey(b)) ?? false) || b.result === 'done')
  const names = new Set(week.map((b) => b.group && norm(b.group)).filter(Boolean))
  return {
    done: [...things.values()].filter(Boolean).length,
    total: things.size,
    rhythm: rhythms(boxes.filter((b) => b.date <= end)).filter((r) => names.has(norm(r.name))).slice(0, 3).map((r) => ({ name: r.name, text: rhythmText(r) })),
  }
}
