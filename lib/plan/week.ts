/**
 * Los datos de una semana para el repaso del domingo y lo que se ve en «Tú». Funciones puras.
 */
import { addDays, parseDayKey, weekDays } from '../dates'
import type { Completion, DayKey, DayLog, Task, TaskStat, TimeBox, WeekGoal, WeekStats } from '../model'
import { isOn, streak } from './schedule'
import { weekBoxes } from './timebox'

const endOfDay = (date: DayKey) => parseDayKey(addDays(date, 1)).getTime() - 1

/** Lo hecho de cada tarea que se repite (al menos 3 veces esa semana), para «lo que más / menos». */
function taskStats(tasks: readonly Task[], completions: readonly Completion[], days: readonly DayKey[]): TaskStat[] {
  const done = new Set(completions.map((c) => c.id))
  return tasks
    .filter((t) => !t.once)
    .map((t) => {
      const on = days.filter((d) => isOn(t, d) && t.createdAt <= endOfDay(d))
      return { title: t.title, of: on.length, done: on.filter((d) => done.has(`${t.id}|${d}`)).length }
    })
    .filter((s) => s.of >= 3)
}

export function weekStats(input: { weekStart: DayKey; today: DayKey; logs: readonly DayLog[]; tasks: readonly Task[]; completions: readonly Completion[]; weekGoals: readonly WeekGoal[]; boxes?: readonly TimeBox[] }): WeekStats {
  const days = weekDays(input.weekStart).filter((d) => d <= input.today)
  const byDate = new Map(input.logs.map((l) => [l.date, l]))
  const perDay = weekDays(input.weekStart).map((date) => {
    const log = byDate.get(date)
    return { date, pct: log && log.total > 0 && date <= input.today ? Math.round((log.done / log.total) * 100) : null }
  })
  let total = 0
  let done = 0
  for (const d of days) {
    const log = byDate.get(d)
    if (log) {
      total += log.total
      done += log.done
    }
  }
  const stats = taskStats(input.tasks, input.completions, days)
  const ratio = (s: TaskStat) => s.done / s.of
  const best = [...stats].sort((a, b) => ratio(b) - ratio(a) || b.of - a.of)[0]
  const worst = [...stats].sort((a, b) => ratio(a) - ratio(b) || b.of - a.of).find((s) => s !== best && ratio(s) < 1)
  const last = days[days.length - 1] ?? input.weekStart
  const boxes = weekBoxes(input.boxes ?? [], input.weekStart)
  return {
    pct: total > 0 ? Math.round((done / total) * 100) : null,
    streak: streak(input.logs, last),
    days: perDay,
    goalsDone: input.weekGoals.filter((g) => g.done).length,
    goalsTotal: input.weekGoals.length,
    ...(best ? { best } : {}),
    ...(worst ? { worst } : {}),
    ...(boxes ? { boxes } : {}),
  }
}

/** Media del % de rutina por día de la semana (lunes…domingo), con los días que tienen plan. Para los patrones. */
export function weekdayAverages(logs: readonly DayLog[]): (number | null)[] {
  const sums = Array.from({ length: 7 }, () => ({ pct: 0, n: 0 }))
  for (const log of logs) {
    if (log.total <= 0) continue
    const i = (parseDayKey(log.date).getDay() + 6) % 7
    sums[i].pct += (log.done / log.total) * 100
    sums[i].n += 1
  }
  return sums.map((s) => (s.n > 0 ? Math.round(s.pct / s.n) : null))
}
