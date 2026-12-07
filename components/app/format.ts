import { addDays, parseDayKey } from '@/lib/dates'
import type { DayKey } from '@/lib/model'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** «Domingo, 6 de diciembre» */
export function longDate(date: DayKey): string {
  return cap(new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDayKey(date)))
}

/** «Viernes, 4 dic» */
export function shortDate(date: DayKey): string {
  const d = parseDayKey(date)
  const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'long' }).format(d)
  const month = new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(d).replace('.', '')
  return `${cap(weekday)}, ${d.getDate()} ${month}`
}

/** «15 de febrero» */
export function dayMonth(date: DayKey): string {
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' }).format(parseDayKey(date))
}

/** «20 de noviembre» a partir de un instante. */
export function dayMonthOf(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' }).format(new Date(ms))
}

/** «30 nov – 6 dic» */
export function weekRange(start: DayKey): string {
  const fmt = (d: DayKey) => {
    const date = parseDayKey(d)
    return `${date.getDate()} ${new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(date).replace('.', '')}`
  }
  return `${fmt(start)} – ${fmt(addDays(start, 6))}`
}

/** «Semana del 30 nov al 6 dic» / «Semana del 23 al 29 nov» */
export function weekTitle(start: DayKey): string {
  const a = parseDayKey(start)
  const b = parseDayKey(addDays(start, 6))
  const month = (d: Date) => new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(d).replace('.', '')
  return a.getMonth() === b.getMonth() ? `Semana del ${a.getDate()} al ${b.getDate()} ${month(b)}` : `Semana del ${a.getDate()} ${month(a)} al ${b.getDate()} ${month(b)}`
}

/** «23:05» */
export function clock(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' }).format(date)
}

/** Párrafos de un texto (separados por líneas en blanco o saltos). */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}
