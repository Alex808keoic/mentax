/**
 * Lo que propone la IA pasa por aquí antes de verse: si repite algo que ya tienes, algo que quitaste, ejercicio el día
 * que entrenas o una frase vaga, no se usa y se queda la propuesta de siempre, que ya encaja con el día.
 * Función pura.
 */
import type { DayKey } from '../model'
import { isSport, type DayFacts } from './day-facts'
import { daysBetween, ideaOf, sameIdea, type Rejection } from './feedback'
import { minutesInTitle } from './timebox'

const VAGUE = /^(avanzar|cuidar|cuidarte|mejorar|trabajar en|seguir|continuar|pensar en|reflexionar|intentar|dedicar tiempo|ser |estar |mantener|aprovechar|un paso)/i
const FOOD_RISK = /(calor[ií]a|ayun[oa]\b|ayunar|adelgaz|b[aá]scula|pesarte|pesarse|perder peso|saltar(te|se)? (la|el) (cena|comida|desayuno))/i
const MORNING = /(al despertar|al levantar|nada m[aá]s levantar|desayun|esta mañana)/i
const CLASS = /(?<!\p{L})(clase|deberes|instituto|insti|colegio)(?!\p{L})/iu
export const MAX_WORDS = 11

export interface PlanCheck {
  facts: DayFacts
  date: DayKey
  student: boolean
  /** Lo que ya hay hoy, sea suyo, de clase o de otra propuesta. */
  taken: readonly string[]
  /** Lo propuesto estos días. */
  recent: readonly { tarea: string; fecha: DayKey }[]
  rejected: readonly Rejection[]
  maxMinutes: number
}

/** Por qué no vale este nombre para hoy, o null si vale. `forGoal`: es para un objetivo suyo (manda el objetivo). */
export function planProblem(title: string, c: PlanCheck, forGoal = false): string | null {
  const t = title.trim()
  if (t.split(/\s+/).length > MAX_WORDS) return 'larga'
  if (VAGUE.test(t)) return 'vaga'
  if (FOOD_RISK.test(t)) return 'comida'
  if ((minutesInTitle(t) ?? 0) > c.maxMinutes) return 'demasiado tiempo'
  if (c.facts.past.includes('morning') && MORNING.test(t)) return 'ya ha pasado'
  if (c.student && !c.facts.school && CLASS.test(t)) return 'no hay clase'
  if (!forGoal && c.facts.training && isSport(t)) return 'ya entrena'
  if (!forGoal && c.facts.studying && ideaOf(t).has('estud')) return 'ya tiene qué estudiar'
  if (c.taken.some((x) => sameIdea(x, t))) return 'repetida'
  if (c.rejected.some((r) => sameIdea(r.title, t) && (r.kind === 'never' || daysBetween(r.date, c.date) < 5))) return 'rechazada'
  if (c.recent.some((r) => daysBetween(r.fecha, c.date) <= 2 && sameIdea(r.tarea, t))) return 'reciente'
  return null
}
