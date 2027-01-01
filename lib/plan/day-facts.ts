/**
 * Lo que Mentax sabe de HOY antes de proponer nada: si hay clase, si toca entreno, qué exámenes vienen, qué tareas ya
 * tienes, qué hora es y cómo estás. Con esto se descarta lo que no pega (ejercicio el día que entrenas, «repasar lo de
 * clase» un domingo, algo de la mañana a las cinco de la tarde) y la IA recibe hechos, no suposiciones.
 *
 * Funciones puras.
 */
import { addDays } from '../dates'
import type { AreaId, BusySlot, DayKey, Moment, Night, Task, TimeBox } from '../model'
import { busyOn, toClock, toMinutes } from './dayplan'
import { studyForDay } from './exam-boxes'
import { dayMood } from './journal'
import { linkedTasksOn, type Links } from './links'
import type { Occupation } from './profile'
import { isOn, weekdayIndex } from './schedule'
import { daysUntil, doneToday, isSchoolDay, isStudent, regionOf, whenText, type StudyState } from './study'

export interface DayFacts {
  date: DayKey
  occupation?: Occupation
  /** Si hoy (y mañana) hay clase. Sin estudiar: si es día laborable. */
  school: boolean
  schoolTomorrow: boolean
  /** El deporte que ya tiene hoy. `linked`: viene de Axthletics. */
  training?: { title: string; linked: boolean }
  /** El examen sin hacer más cercano, si es en una semana o menos. */
  exam?: { subject: string; days: number; when: string }
  /** Deberes y trabajos sin hacer para hoy o mañana. */
  dueSoon: number
  /** Ya tiene en Hoy algo concreto de clase: sobra «estudiar» en general. */
  studying: boolean
  /** Hoy va cargado: menos propuestas y más cortas. */
  heavy: boolean
  /** Lo está pasando mal: nada exigente. */
  rough: boolean
  /** Ya se ha levantado: sobra «un vaso de agua al despertar». */
  awake: boolean
  /** Finax ya le recuerda apuntar los gastos. */
  finax: boolean
  /** Lo que ya no se puede hacer hoy porque ha pasado su momento. */
  past: readonly Moment[]
  /** Los nombres de lo que ya tiene hoy (sin las propuestas). */
  already: string[]
}

const SPORT = /(?<![\p{L}])(entren\p{L}*|balonces\p{L}*|basket|b[aá]squet|f[uú]tbol|futsal|partido|gimnasio|gym|nataci[oó]n|nadar|tenis|p[aá]del|correr|running|boxeo|judo|k[aá]rate|v[oó]le[iy]\p{L}*|balonmano|rugby|hockey|ciclismo|escalada|atletismo|crossfit|gimnasia|patinaje|danza|baile)(?!\p{L})/iu
export const isSport = (title: string) => SPORT.test(title)

/** Lo que ya ha pasado del día: la mañana, desde las 11:30 (o dos horas y media después de levantarse); la tarde, desde las 20:30. */
export function pastMoments(now: number, wake = '07:30'): Moment[] {
  const morningEnd = Math.min(14 * 60, Math.max(11 * 60 + 30, toMinutes(wake) + 150))
  return [...(now >= morningEnd ? (['morning'] as const) : []), ...(now >= 20 * 60 + 30 ? (['afternoon'] as const) : [])]
}

export function dayFacts(input: {
  date: DayKey
  /** Minutos desde las 00:00; null si no se sabe (nada se da por pasado). */
  now: number | null
  me: { occupation?: Occupation; wake?: string }
  tasks: readonly Task[]
  links?: Links | null
  study?: StudyState | null
  boxes?: readonly TimeBox[]
  busy?: readonly BusySlot[]
  nights?: readonly Pick<Night, 'date' | 'mood' | 'reply' | 'entries'>[]
}): DayFacts {
  const { date, me } = input
  const student = isStudent(me.occupation)
  const works = (d: DayKey) => (student ? isSchoolDay(d, me.occupation, regionOf(input.study)) : weekdayIndex(d) < 5)

  const own = input.tasks.filter((t) => isOn(t, date) && (t.origin === 'mine' || !t.once))
  const slots = busyOn(input.busy ?? [], date)
  const fromApps = linkedTasksOn(input.links, date)
  const linked = fromApps.find((t) => t.id === 'link:training')
  const sport = linked?.title.replace(/^Entrenar: /, '') ?? slots.find((s) => isSport(s.title))?.title ?? own.find((t) => t.origin === 'mine' && isSport(t.title))?.title

  const items = studyForDay(input.study, date, input.boxes ?? []).filter((i) => !doneToday(i, date))
  const exams = (input.study?.items ?? []).filter((i) => i.kind === 'exam' && i.due >= date && daysUntil(i.due, date) <= 7).sort((a, b) => (a.due < b.due ? -1 : 1))
  const dueSoon = items.filter((i) => i.kind !== 'exam' && daysUntil(i.due, date) <= 1).length
  const examIn = exams[0] ? daysUntil(exams[0].due, date) : Infinity

  const busyMinutes = slots.reduce((sum, s) => sum + Math.max(0, s.to - s.from), 0)
  const load = (busyMinutes >= 120 ? 2 : sport || busyMinutes >= 60 ? 1 : 0) + (examIn <= 1 ? 2 : examIn <= 3 ? 1 : 0) + (dueSoon >= 3 ? 2 : dueSoon >= 1 ? 1 : 0) + (own.length >= 7 ? 1 : 0)

  const helped = (n: Pick<Night, 'reply' | 'entries'>) => !!n.reply?.ayuda || !!n.entries?.some((e) => e.reply?.ayuda)
  const nights = (input.nights ?? []).filter((n) => n.date < date)
  const rough = nights.some((n) => n.date >= addDays(date, -7) && helped(n)) || nights.some((n) => n.date === addDays(date, -1) && (dayMood(n) ?? 5) <= 2)

  return {
    date,
    ...(me.occupation ? { occupation: me.occupation } : {}),
    school: works(date),
    schoolTomorrow: works(addDays(date, 1)),
    ...(sport ? { training: { title: sport, linked: !!linked } } : {}),
    ...(exams[0] ? { exam: { subject: exams[0].subject, days: examIn, when: whenText(exams[0].due, date) } } : {}),
    dueSoon,
    studying: items.length > 0,
    heavy: load >= 2,
    rough,
    awake: input.now !== null && input.now >= toMinutes(me.wake ?? '07:30'),
    finax: fromApps.some((t) => t.id === 'link:finax'),
    past: input.now === null ? [] : pastMoments(input.now, me.wake),
    already: [...own.map((t) => t.title), ...slots.map((s) => s.title)],
  }
}

// ── Los hechos, para la IA ──────────────────────────────

/** Un hecho de hoy que puede ser el motivo de una propuesta. */
export interface Signal {
  id: string
  /** Lo que lee la IA. */
  texto: string
  /** Lo que lee la persona debajo de la tarea si ese es el motivo. Lo escribe la app, no la IA: así nunca es inventado. */
  nota: string
  /** Las áreas a las que puede dar pie; `goal`: solo a tareas de ese objetivo. */
  areas: readonly AreaId[]
  goal?: string
}

/** Lo que ya tiene a una hora, dicho en una línea. */
export const slotLine = (s: Pick<BusySlot, 'title' | 'from' | 'to'>) => `${s.title}, de ${toClock(s.from)} a ${toClock(s.to)}`

const clean = (t: string, max = 40) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t)

export function signalsOf(facts: DayFacts, input: { slots?: readonly BusySlot[]; items?: readonly { title: string; when: string; done: boolean }[]; goals?: readonly { id: string; title: string; text: string }[]; student: boolean }): Signal[] {
  const out: Omit<Signal, 'id'>[] = []
  const { exam, training } = facts
  if (exam) out.push({ texto: `Tiene examen de ${exam.subject} ${exam.when}.`, nota: exam.days === 0 ? `Hoy tienes examen de ${exam.subject}` : `Tienes examen de ${exam.subject} ${exam.when}`, areas: exam.days === 0 ? ['mind'] : exam.days === 1 ? ['study', 'sleep', 'mind'] : ['study', 'mind'] })
  if (training) out.push({ texto: `Hoy ya hace deporte: ${training.title}. No le propongas más ejercicio.`, nota: 'Hoy entrenas', areas: ['health', 'sleep'] })
  for (const s of (input.slots ?? []).filter((x) => !isSport(x.title)).slice(0, 8)) out.push({ texto: `Tiene ${slotLine(s)}.`, nota: `Hoy tienes ${clean(s.title)}`, areas: [] })
  if (input.student && !facts.school) out.push({ texto: 'Hoy no hay clase: nada de «lo de clase de hoy».', nota: 'Hoy no hay clase', areas: ['home', 'people', 'sport', 'health', 'mind', 'habits', 'money'] })
  if (facts.heavy) out.push({ texto: 'Hoy va con mucho encima: solo cosas de 5 a 10 minutos.', nota: 'Hoy vas con mucho: algo corto', areas: ['health', 'sleep', 'mind', 'home', 'people', 'habits', 'money', 'sport', 'study'] })
  if (facts.rough) out.push({ texto: 'Estos días lo está pasando mal: algo suave que cuide, nada exigente.', nota: 'Algo suave para hoy', areas: ['mind', 'people', 'sleep', 'health', 'home', 'habits'] })
  for (const g of input.goals ?? []) out.push({ texto: `Su objetivo «${clean(g.title, 80)}»: ${g.text}.`, nota: g.text.charAt(0).toUpperCase() + g.text.slice(1), areas: [], goal: g.id })
  return out.map((s, i) => ({ id: `h${i + 1}`, ...s }))
}
