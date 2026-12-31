/**
 * Un examen en cajas: «4 cajas de 30 minutos», repartidas entre hoy y el día de antes. Varios días cortos se quedan
 * más que una paliza el último.
 *
 * Se guarda lo que elegiste (`StudyItem.boxes`) y el resto se calcula cada día: si un día no pudiste, esa caja pasa
 * sola a otro de los que quedan; si vas adelantado, te quita la más próxima. Funciones puras.
 */
import { addDays } from '../dates'
import type { DayKey, TimeBox } from '../model'
import { doneToday, studyToday, whenText, type StudyItem, type StudyState } from './study'
import { boxCounts } from './timebox'

export const MAX_EXAM_BOXES = 12
export const EXAM_MINUTES: readonly number[] = [20, 30, 45, 60]
/** Más allá de un mes no se reparte. */
const MAX_DAYS = 30

/** Los días para repasar: de hoy al día de antes del examen. */
export function examDays(today: DayKey, due: DayKey): DayKey[] {
  const out: DayKey[] = []
  for (let d = today; d < due && out.length < MAX_DAYS; d = addDays(d, 1)) out.push(d)
  return out
}

/** Las que propone de entrada: una por día, hasta 4; con un solo día, 2. */
export const suggestedBoxes = (days: number) => (days <= 1 ? 2 : Math.min(4, days))

/**
 * Reparte `count` cajas entre los días, separadas por igual y siempre con una el día de antes. Si un día está muy
 * ocupado (`busy`), la pasa al de al lado si está libre.
 */
export function spreadBoxes(days: readonly DayKey[], count: number, busy: (d: DayKey) => boolean = () => false): DayKey[] {
  const n = days.length
  if (n === 0 || count <= 0) return []
  const out: DayKey[] = []
  for (let i = 0; i < Math.floor(count / n); i++) out.push(...days)
  const rest = count % n
  if (rest > 0) {
    const step = rest > 1 ? (n - 1) / (rest - 1) : 0
    const picks = rest > 1 ? Array.from({ length: rest }, (_, k) => Math.round(k * step)) : [n - 1]
    const used = new Set(picks)
    for (const i of picks) {
      const free = busy(days[i]) ? [i - 1, i + 1].find((j) => j >= 0 && j < n && !used.has(j) && !busy(days[j])) : undefined
      if (free !== undefined) {
        used.delete(i)
        used.add(free)
      }
    }
    out.push(...[...used].map((i) => days[i]))
  }
  return out.sort()
}

/**
 * Los días en que has repasado, una vez por rato. Marcar «Repasé hoy» sin usar el reloj vale como un rato.
 */
export function examDoneDays(item: StudyItem, boxes: readonly TimeBox[]): DayKey[] {
  const timed = boxes.filter((b) => b.source === 'study' && b.refId === item.id && boxCounts(b)).map((b) => b.date)
  return [...timed, ...(item.studied ?? []).filter((d) => !timed.includes(d))].sort()
}

export interface ExamNow {
  minutes: number
  total: number
  done: number
  /** Las que tocan hoy y aún no has hecho. */
  today: number
  /** El día de cada una de las que quedan, por orden. */
  left: DayKey[]
}

/** Cómo va el reparto hoy, ya recolocado. Null si el examen no está repartido o ya no quedan días. */
export function examNow(item: StudyItem, boxes: readonly TimeBox[], today: DayKey): ExamNow | null {
  if (item.kind !== 'exam' || !item.boxes?.days.length || item.due <= today) return null
  const mine = examDoneDays(item, boxes).filter((d) => d <= today)
  const total = item.boxes.days.length
  const doneToday = mine.filter((d) => d === today).length
  const days = examDays(today, item.due)
  let ahead = item.boxes.days.filter((d) => days.includes(d)).sort()
  const pending = Math.max(0, total - (mine.length - doneToday))
  while (ahead.length < pending) {
    const load = (d: DayKey) => ahead.filter((x) => x === d).length
    ahead = [...ahead, days.reduce((best, d) => (load(d) < load(best) ? d : best), days[0])].sort()
  }
  const left = ahead.slice(ahead.length - pending).slice(doneToday)
  return { minutes: item.boxes.minutes, total, done: Math.min(total, mine.length), today: left.filter((d) => d === today).length, left }
}

/** «2 de 4 ratos · hoy, 30 min», «2 de 4 ratos · el próximo, mañana». */
export function examNowText(now: ExamNow, today: DayKey): string {
  const head = `${now.done} de ${now.total} ratos`
  if (now.left.length === 0) return `${head} · repaso completo`
  if (now.today > 0) return `${head} · hoy, ${now.today > 1 ? `${now.today} de ` : ''}${now.minutes} min`
  return `${head} · el próximo, ${whenText(now.left[0], today)}`
}

/** Lo de clase para hoy: como `studyToday`, sin los exámenes repartidos que hoy descansan. */
export function studyForDay(state: StudyState | null | undefined, date: DayKey, boxes: readonly TimeBox[]): StudyItem[] {
  return studyToday(state, date).filter((i) => {
    const now = examNow(i, boxes, date)
    return !now || now.today > 0 || doneToday(i, date)
  })
}
