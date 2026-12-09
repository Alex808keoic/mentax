/**
 * Estudios: para quien estudia (lo dijo al empezar). De lunes a viernes, los días de clase, al abrir la app a
 * partir de las 15:00 Mentax pregunta si tienes deberes o exámenes. Lo que apuntas sale en tu rutina:
 * - Deberes y trabajos: hasta que los hagas o pase la fecha de entrega.
 * - Exámenes: cada día, «Repasar para el examen», hasta el día del examen.
 *
 * Funciones puras, para poder probarlas. Se guarda en ajustes como `study`.
 */
import { addDays, dayKey, parseDayKey } from '../dates'
import type { DayKey } from '../model'
import type { Occupation } from './profile'

export type StudyKind = 'homework' | 'exam' | 'project'

export const STUDY_KIND_LABEL: Record<StudyKind, string> = { homework: 'Deberes', exam: 'Examen', project: 'Trabajo' }

export interface StudyItem {
  id: string
  kind: StudyKind
  subject: string
  /** Qué hay que hacer o qué entra (si quiere). */
  note?: string
  /** Fecha de entrega o del examen. */
  due: DayKey
  /** Deberes y trabajos: el día en que lo hizo. */
  doneOn?: DayKey
  /** Exámenes: los días que ha repasado. */
  studied?: DayKey[]
  /** Exámenes: la nota, si la apunta después (0–10). */
  grade?: number
  createdAt: number
}

export interface StudyState {
  items: StudyItem[]
  /** El último día que respondió a la pregunta de las 15:00 (sí o no). */
  askedOn?: DayKey
  /** Si no quiere que le pregunte cada tarde. */
  noAsk?: boolean
  /** Dónde estudia, para sus festivos. */
  region?: StudyRegion
}

export type StudyRegion = 'es' | 'cat' | 'bcn'
export const STUDY_REGIONS: { id: StudyRegion; label: string }[] = [
  { id: 'es', label: 'España' },
  { id: 'cat', label: 'Cataluña' },
  { id: 'bcn', label: 'Barcelona' },
]

export const EMPTY_STUDY: StudyState = { items: [] }

/** A partir de esta hora, Mentax pregunta por los deberes. */
export const ASK_HOUR = 15

export const isStudent = (occupation: Occupation | undefined) => occupation === 'school' || occupation === 'uni' || occupation === 'both'

/** Asignaturas que se proponen al empezar (luego salen primero las que ya ha usado). */
export function defaultSubjects(occupation: Occupation | undefined): string[] {
  if (occupation === 'school') return ['Matemáticas', 'Lengua', 'Inglés', 'Historia', 'Biología', 'Física y Química', 'Filosofía', 'Tecnología']
  return []
}

/** Las asignaturas que ha usado, de la más reciente a la más antigua, y luego las de siempre. */
export function subjectsOf(state: StudyState, occupation: Occupation | undefined, max = 8): string[] {
  const used = [...state.items].sort((a, b) => b.createdAt - a.createdAt).map((i) => i.subject)
  const all = [...used, ...defaultSubjects(occupation)]
  const seen = new Set<string>()
  return all.filter((s) => {
    const k = s.trim().toLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  }).slice(0, max)
}

// ── Días de clase ───────────────────────────────────────

/** Domingo de Pascua (algoritmo de Butcher). */
export function easter(year: number): DayKey {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return dayKey(new Date(year, month - 1, day))
}

/** Festivos nacionales de España; los de otras comunidades varían (para eso está «Hoy no he tenido clase»). */
const NATIONAL = ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25']
/** Cataluña: Sant Joan, la Diada y Sant Esteve (y el Lunes de Pascua, más abajo). */
const CATALONIA = ['06-24', '09-11', '12-26']
/** Barcelona ciudad: la Mercè (y el Lunes de Pascua Granada, más abajo). */
const BARCELONA = ['09-24']

/** ¿Es festivo o vacaciones de clase? Navidad, Semana Santa y verano (aproximados). */
export function isHoliday(date: DayKey, occupation?: Occupation, region: StudyRegion = 'es'): boolean {
  const md = date.slice(5)
  if (NATIONAL.includes(md)) return true
  if (region !== 'es' && CATALONIA.includes(md)) return true
  if (region === 'bcn' && (BARCELONA.includes(md) || date === addDays(easter(Number(date.slice(0, 4))), 50))) return true
  if (md >= '12-23' || md <= '01-07') return true
  const year = Number(date.slice(0, 4))
  const sunday = easter(year)
  if (date >= addDays(sunday, -7) && date <= addDays(sunday, 1)) return true
  // Verano: en el instituto, de finales de junio a principios de septiembre; en la uni y FP, julio y agosto.
  if (occupation === 'school' ? md >= '06-21' && md <= '09-07' : md >= '07-01' && md <= '08-31') return true
  return false
}

export function isSchoolDay(date: DayKey, occupation?: Occupation, region?: StudyRegion): boolean {
  const wd = parseDayKey(date).getDay()
  return wd >= 1 && wd <= 5 && !isHoliday(date, occupation, region)
}

/** ¿Toca preguntar ahora por los deberes? */
export function shouldAsk(state: StudyState | null, occupation: Occupation | undefined, now: Date = new Date()): boolean {
  if (!isStudent(occupation) || state?.noAsk) return false
  const today = dayKey(now)
  if (state?.askedOn === today) return false
  return now.getHours() >= ASK_HOUR && isSchoolDay(today, occupation, state?.region)
}

// ── Lo que sale en la rutina ────────────────────────────

/** Lo de hoy: lo pendiente con fecha de hoy en adelante, y lo que ya ha hecho hoy. */
export function studyToday(state: StudyState | null | undefined, date: DayKey): StudyItem[] {
  return (state?.items ?? [])
    .filter((i) => (i.kind === 'exam' ? i.due >= date : i.due >= date ? !i.doneOn || i.doneOn === date : i.doneOn === date))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.createdAt - b.createdAt))
}

/** ¿Está hecho hoy? (deberes: hechos; examen: has repasado hoy). */
export function doneToday(item: StudyItem, date: DayKey): boolean {
  return item.kind === 'exam' ? !!item.studied?.includes(date) : !!item.doneOn
}

/** Lo que suma al progreso del día. */
export function studyExtra(state: StudyState | null | undefined, date: DayKey): { total: number; done: number } {
  const list = studyToday(state, date)
  return { total: list.length, done: list.filter((i) => doneToday(i, date)).length }
}

/** Marca o desmarca: los deberes como hechos; el examen, como repasado hoy. */
export function toggleStudy(state: StudyState, id: string, date: DayKey): StudyState {
  return {
    ...state,
    items: state.items.map((i) => {
      if (i.id !== id) return i
      if (i.kind === 'exam') {
        const studied = i.studied ?? []
        return { ...i, studied: studied.includes(date) ? studied.filter((d) => d !== date) : [...studied, date] }
      }
      if (i.doneOn) {
        const { doneOn: _, ...rest } = i
        return rest
      }
      return { ...i, doneOn: date }
    }),
  }
}

/** Días que faltan (0 = hoy). */
export const daysUntil = (due: DayKey, today: DayKey) => Math.round((parseDayKey(due).getTime() - parseDayKey(today).getTime()) / 86_400_000)

const WEEKDAY = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTH = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «hoy», «mañana», «el jueves», «el 18 de diciembre». */
export function whenText(due: DayKey, today: DayKey): string {
  const n = daysUntil(due, today)
  if (n === 0) return 'hoy'
  if (n === 1) return 'mañana'
  if (n === -1) return 'ayer'
  const d = parseDayKey(due)
  if (n > 1 && n < 7) return `el ${WEEKDAY[d.getDay()]}`
  return `el ${d.getDate()} de ${MONTH[d.getMonth()]}`
}

/** El nombre en la rutina: «Mates: ejercicios pág. 42», «Repasar para el examen de Historia». */
export function studyTitle(item: StudyItem, today: DayKey): string {
  if (item.kind === 'exam') return daysUntil(item.due, today) === 0 ? `Examen de ${item.subject} hoy` : `Repasar para el examen de ${item.subject}`
  const what = item.kind === 'project' ? 'Trabajo' : 'Deberes'
  return item.note ? `${item.subject}: ${item.note}` : `${what} de ${item.subject}`
}

/** Debajo del nombre: «Para mañana», «Examen el jueves · has repasado 2 días». */
export function studySub(item: StudyItem, today: DayKey): string {
  if (item.kind === 'exam') {
    const n = item.studied?.length ?? 0
    const parts = [daysUntil(item.due, today) === 0 ? '¡Mucha suerte!' : `Es ${whenText(item.due, today)}`]
    if (item.note) parts.push(item.note)
    if (n) parts.push(`has repasado ${n} ${n === 1 ? 'día' : 'días'}`)
    return parts.join(' · ')
  }
  return `${item.kind === 'project' ? 'Entrega' : 'Para'} ${whenText(item.due, today)}`
}

/** Para la pantalla de Estudios. */
export function studyGroups(state: StudyState | null | undefined, today: DayKey) {
  const items = state?.items ?? []
  const byDue = (a: StudyItem, b: StudyItem) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)
  return {
    exams: items.filter((i) => i.kind === 'exam' && i.due >= today).sort(byDue),
    tasks: items.filter((i) => i.kind !== 'exam' && !i.doneOn && i.due >= today).sort(byDue),
    /** Lo de los últimos 30 días: hecho, exámenes pasados y lo que se quedó sin hacer. */
    past: items
      .filter((i) => (i.kind === 'exam' ? i.due < today : !!i.doneOn || i.due < today) && i.due >= addDays(today, -30))
      .sort((a, b) => -byDue(a, b)),
  }
}

/** Fechas rápidas para elegir: mañana y los próximos días de clase. */
export function quickDates(today: DayKey, occupation?: Occupation, count = 5, region?: StudyRegion): DayKey[] {
  const out: DayKey[] = []
  for (let i = 1; out.length < count && i < 30; i++) {
    const d = addDays(today, i)
    if (i === 1 || isSchoolDay(d, occupation, region)) out.push(d)
  }
  return out
}

/** «Mañana», «Vie 12», para los botones de fecha. */
export function shortDate(d: DayKey, today: DayKey): string {
  const n = daysUntil(d, today)
  if (n === 1) return 'Mañana'
  const date = parseDayKey(d)
  const wd = WEEKDAY[date.getDay()]
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1, 3)} ${date.getDate()}`
}

/** Para la IA: lo pendiente, en frases cortas. */
export function studyLines(state: StudyState | null | undefined, today: DayKey): string[] {
  return studyToday(state, today).map((i) => `${i.kind === 'exam' ? `Examen de ${i.subject}` : studyTitle(i, today)} (${whenText(i.due, today)})${doneToday(i, today) ? ' [hecho hoy]' : ''}`)
}
