/**
 * Lo que Mentax sabe de ti desde las preguntas iniciales, más allá del nombre, la edad y el horario. Son las
 * preguntas que haría alguien especializado en hábitos y reflexión: en qué punto estás, qué te frena, qué te mueve,
 * en qué eres bueno y cómo te ayuda que te hablen. La IA lo recibe en cada respuesta (`profileLines`) y el plan del
 * día lo usa para no pasarse (`areaProposalsFor`).
 */
import type { Me, NightMinutes } from '../model'
import { areaLines, type AreaAnswers } from './area-questions'

export interface Option<T extends string = string> {
  id: T
  label: string
  /** Una línea debajo, cuando la opción necesita explicarse. */
  sub?: string
}

export type Occupation = 'school' | 'uni' | 'work' | 'both' | 'other'
export const OCCUPATIONS: readonly Option<Occupation>[] = [
  { id: 'school', label: 'Estudio en el instituto', sub: 'ESO o Bachillerato' },
  { id: 'uni', label: 'Estudio FP o en la universidad' },
  { id: 'work', label: 'Trabajo' },
  { id: 'both', label: 'Estudio y trabajo' },
  { id: 'other', label: 'Otra cosa', sub: 'Buscando, en pausa, cuidando de alguien…' },
]

export type Energy = 'morning' | 'afternoon' | 'night' | 'varies'
export const ENERGIES: readonly Option<Energy>[] = [
  { id: 'morning', label: 'Por la mañana' },
  { id: 'afternoon', label: 'Por la tarde' },
  { id: 'night', label: 'Por la noche' },
  { id: 'varies', label: 'Depende del día' },
]

export type DailyMinutes = '10' | '25' | '45' | '60'
export const DAILY_MINUTES: readonly Option<DailyMinutes>[] = [
  { id: '10', label: 'Unos 10 minutos', sub: 'Empezar poco a poco' },
  { id: '25', label: 'Entre 20 y 30 minutos' },
  { id: '45', label: 'Unos 45 minutos' },
  { id: '60', label: 'Una hora o más' },
]

/** Cómo te sientes últimamente, de 1 (mal) a 5 (genial). */
export const MOOD_OPTIONS: readonly { value: 1 | 2 | 3 | 4 | 5; label: string; face: string }[] = [
  { value: 1, label: 'Mal', face: '😞' },
  { value: 2, label: 'Regular', face: '😕' },
  { value: 3, label: 'Normal', face: '😐' },
  { value: 4, label: 'Bien', face: '🙂' },
  { value: 5, label: 'Muy bien', face: '😄' },
]

export const STRUGGLES: readonly Option[] = [
  { id: 'organize', label: 'Organizarme' },
  { id: 'consistency', label: 'Ser constante' },
  { id: 'motivation', label: 'La motivación' },
  { id: 'sleep', label: 'Dormir bien' },
  { id: 'stress', label: 'El estrés o el agobio' },
  { id: 'phone', label: 'El móvil y las redes' },
  { id: 'confidence', label: 'Confiar en mí' },
  { id: 'people', label: 'La relación con alguien' },
  { id: 'focus', label: 'Concentrarme' },
  { id: 'energy', label: 'Tener energía' },
]

export const BARRIERS: readonly Option[] = [
  { id: 'bored', label: 'Me aburro y lo dejo' },
  { id: 'too-big', label: 'Me pongo metas demasiado grandes' },
  { id: 'forget', label: 'Se me olvida' },
  { id: 'one-fail', label: 'Si fallo un día, lo dejo todo' },
  { id: 'time', label: 'No me da la vida' },
  { id: 'alone', label: 'Me cuesta hacerlo solo' },
  { id: 'never', label: 'Nunca lo he intentado en serio' },
]

export const MOTIVATORS: readonly Option[] = [
  { id: 'progress', label: 'Ver mi progreso' },
  { id: 'streak', label: 'No romper la racha' },
  { id: 'feel', label: 'Sentirme mejor' },
  { id: 'prove', label: 'Demostrarme que puedo' },
  { id: 'people', label: 'La gente que me importa' },
  { id: 'future', label: 'La persona que quiero ser' },
]

export const STRENGTHS: readonly Option[] = [
  { id: 'constant', label: 'Constante' },
  { id: 'hardworking', label: 'Trabajador' },
  { id: 'friend', label: 'Buen amigo' },
  { id: 'empathic', label: 'Empático' },
  { id: 'creative', label: 'Creativo' },
  { id: 'funny', label: 'Gracioso' },
  { id: 'organized', label: 'Organizado' },
  { id: 'brave', label: 'Valiente' },
  { id: 'curious', label: 'Curioso' },
  { id: 'calm', label: 'Tranquilo' },
  { id: 'sporty', label: 'Deportista' },
  { id: 'responsible', label: 'Responsable' },
]

export type Support = 'soft' | 'mix' | 'clear'
export const SUPPORTS: readonly Option<Support>[] = [
  { id: 'soft', label: 'Que me animen', sub: 'Con cariño, sin presión' },
  { id: 'mix', label: 'Un poco de las dos', sub: 'Ánimo, pero sin darme siempre la razón' },
  { id: 'clear', label: 'Que me lo digan claro', sub: 'Sin rodeos, aunque escueza' },
]

/** De dónde parte lo directa que es Mentax (luego lo ajusta solo). */
export const DIRECTNESS_FOR: Record<Support, number> = { soft: 3, mix: 4, clear: 5 }

export const NIGHT_OPTIONS: readonly { value: NightMinutes; label: string; sub: string }[] = [
  { value: 2, label: '2 minutos', sub: 'Lo justo para contar el día' },
  { value: 5, label: '5 minutos', sub: 'Con algo más de calma' },
  { value: 0, label: 'Sin prisa', sub: 'El tiempo que me haga falta' },
]

/** Lo que se pregunta al principio (todo opcional para quien ya usaba Mentax antes de estas preguntas). */
export interface Profile {
  occupation?: Occupation
  energy?: Energy
  dailyMinutes?: DailyMinutes
  mood?: 1 | 2 | 3 | 4 | 5
  struggles?: string[]
  barriers?: string[]
  motivators?: string[]
  strengths?: string[]
  support?: Support
  nightMinutes?: NightMinutes
  /** «¿Algo más que quieras que sepa?», con sus palabras. */
  about?: string
  /** «¿Qué vida quieres tener en el futuro?», con sus palabras (lib/plan/vision.ts). La IA la recibe aparte, como brújula. */
  vision?: string
  /** Lo que contestó de cada área que quiere mejorar (lib/plan/area-questions.ts). */
  areaAnswers?: AreaAnswers
}

const labelsOf = (options: readonly Option[], ids: readonly string[] | undefined) =>
  (ids ?? []).map((id) => options.find((o) => o.id === id)?.label).filter((l): l is string => !!l)

const labelOf = (options: readonly Option[], id: string | undefined) => options.find((o) => o.id === id)?.label

/** Lo que sabe Mentax de la persona por sus respuestas, en líneas para la IA. Vacío si no respondió nada. */
export function profileLines(me: Profile): string[] {
  const lines: string[] = []
  const occupation = labelOf(OCCUPATIONS, me.occupation)
  if (occupation) lines.push(`A qué se dedica: ${occupation.toLowerCase()}.`)
  const energy = labelOf(ENERGIES, me.energy)
  if (energy) lines.push(`Cuando más energía tiene: ${energy.toLowerCase()}.`)
  const minutes = labelOf(DAILY_MINUTES, me.dailyMinutes)
  if (minutes) lines.push(`Tiempo al día para su rutina: ${minutes.toLowerCase()}.`)
  const mood = MOOD_OPTIONS.find((m) => m.value === me.mood)
  if (mood) lines.push(`Cuando empezó con Mentax se sentía: ${mood.label.toLowerCase()}.`)
  const struggles = labelsOf(STRUGGLES, me.struggles)
  if (struggles.length) lines.push(`Lo que más le cuesta ahora: ${struggles.join(', ').toLowerCase()}.`)
  const barriers = labelsOf(BARRIERS, me.barriers)
  if (barriers.length) lines.push(`Por qué ha dejado rutinas otras veces: ${barriers.join('; ').toLowerCase()}.`)
  const motivators = labelsOf(MOTIVATORS, me.motivators)
  if (motivators.length) lines.push(`Lo que le motiva: ${motivators.join(', ').toLowerCase()}.`)
  const strengths = labelsOf(STRENGTHS, me.strengths)
  if (strengths.length) lines.push(`Dice que es: ${strengths.join(', ').toLowerCase()} (su punto de vista; contrástalo con lo que veas).`)
  const support = labelOf(SUPPORTS, me.support)
  if (support) lines.push(`Cuando no cumple, le ayuda: ${support.toLowerCase()}.`)
  const about = me.about?.trim()
  if (about) lines.push(`Lo que quiso contarte de sí: «${about.slice(0, 400)}».`)
  lines.push(...areaLines(me.areaAnswers))
  return lines
}

/** Cuántas tareas fijas de cada día (una por área) se preparan al empezar, según el tiempo que dijo tener. */
export function firstTasksFor(me: Pick<Profile, 'dailyMinutes'>, max = 4): number {
  const limit = me.dailyMinutes === '10' ? 1 : me.dailyMinutes === '25' ? 2 : me.dailyMinutes === '45' ? 3 : max
  return Math.min(limit, max)
}

/** Cuántas propuestas de área caben en su día, según el tiempo que dijo tener. */
export function areaProposalsFor(me: Pick<Me, 'dailyMinutes'>, max = 3): number {
  const limit = me.dailyMinutes === '10' ? 1 : me.dailyMinutes === '25' ? 2 : max
  return Math.min(limit, max)
}

/** Ha contestado las preguntas de «Sobre ti» (quien empezó antes de que existieran, no). */
export function hasAbout(me: Profile): boolean {
  return !!(me.occupation || me.energy || me.dailyMinutes || me.struggles?.length)
}
