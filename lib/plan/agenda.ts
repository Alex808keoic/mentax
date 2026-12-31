/**
 * Lo que Mentax ya sabe de los próximos días (exámenes, entregas, lo que tienes cada semana) y cómo te ha ido con lo que
 * te propusiste otras semanas. Sirve para decirte si lo que quieres para la semana que viene cabe de verdad.
 * Funciones puras.
 */
import { addDays, weekDays } from '../dates'
import type { BusySlot, Completion, DayKey, Task, WeekReview } from '../model'
import { slotLine } from './day-facts'
import { completionId, DAY_NAME, isOn, weekdayIndex } from './schedule'
import type { StudyState } from './study'

/** La semana que empieza en `start`: exámenes, entregas y lo que se repite. */
export function weekAgenda(start: DayKey, study: StudyState | null | undefined, busy: readonly BusySlot[]): string[] {
  const days = weekDays(start)
  const KIND = { exam: 'Examen', homework: 'Deberes', project: 'Trabajo' } as const
  const items = (study?.items ?? [])
    .filter((i) => i.due >= days[0] && i.due <= days[6] && !i.doneOn)
    .sort((a, b) => (a.due < b.due ? -1 : 1))
    .slice(0, 10)
    .map((i) => `${KIND[i.kind]} de ${i.subject}, el ${DAY_NAME[weekdayIndex(i.due)]}`)
  const slots = busy
    .map((s) => ({ s, on: days.filter((d) => (s.once ? s.once === d : s.days[weekdayIndex(d)])) }))
    .filter((x) => x.on.length)
    .slice(0, 8)
    .map(({ s, on }) => `${slotLine(s)}: ${on.map((d) => DAY_NAME[weekdayIndex(d)]).join(', ')}`)
  return [...items, ...slots]
}

/** De los objetivos de las últimas 4 semanas ya cerradas, cuántos cumplió y cuáles no. */
export function pastPromises(reviews: readonly WeekReview[], before: DayKey): { hechos: number; de: number; sinHacer: string[] } {
  const goals = [...reviews].filter((r) => r.committedAt && r.weekStart < before).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)).slice(0, 4).flatMap((r) => r.nextGoals)
  return { hechos: goals.filter((g) => g.done).length, de: goals.length, sinHacer: [...new Set(goals.filter((g) => !g.done).map((g) => g.text.slice(0, 90)))].slice(0, 5) }
}

/** Lo que se repite en su rutina y cuánto lo cumple (últimas 4 semanas, con 3 veces o más). */
export function habitRates(tasks: readonly Task[], completions: readonly Completion[], today: DayKey): { tarea: string; hechas: number; de: number }[] {
  const done = new Set(completions.map((c) => c.id))
  const window = Array.from({ length: 28 }, (_, i) => addDays(today, -i))
  return tasks
    .filter((t) => !t.once)
    .map((t) => {
      const on = window.filter((d) => isOn(t, d) && t.createdAt <= new Date(`${d}T23:59:59`).getTime())
      return { tarea: t.title.slice(0, 80), hechas: on.filter((d) => done.has(completionId(t.id, d))).length, de: on.length }
    })
    .filter((s) => s.de >= 3)
    .slice(0, 15)
}
