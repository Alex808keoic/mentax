import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addDays } from '../dates'
import type { Completion, DayLog, Mood, Task } from '../model'
import { compare, findPatterns, MAX_PATTERNS, type PatternInput } from './patterns'
import { ALL_DAYS, completionId } from './schedule'

const TODAY = '2027-03-01'
const back = (n: number) => addDays(TODAY, -n)
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, desc: '', moment: 'afternoon', days: [...ALL_DAYS], origin: 'mine', createdAt: 0, updatedAt: 0, ...extra })
const night = (n: number, animo: number, ayuda: string | null = null) => ({ date: back(n), reply: { mensaje: '', pregunta: null, frase: '', animo: animo as Mood, ayuda, createdAt: 0 } })

/** `days` días: qué se hizo cada uno (por tarea) y el ánimo. */
function build(days: number, tasks: Task[], did: (id: string, n: number) => boolean, mood?: (n: number) => number): PatternInput {
  const completions: Completion[] = []
  const logs: DayLog[] = []
  for (let n = 1; n <= days; n++) {
    let done = 0
    for (const t of tasks) if (did(t.id, n)) {
      completions.push({ id: completionId(t.id, back(n)), taskId: t.id, date: back(n), at: 0 })
      done += 1
    }
    // La reflexión cuenta siempre: el día se vivió.
    logs.push({ date: back(n), total: tasks.length + 1, done: done + 1, proposed: true, updatedAt: 0 })
  }
  return { today: TODAY, tasks, completions, logs, nights: mood ? Array.from({ length: days }, (_, i) => night(i + 1, mood(i + 1))) : [] }
}

/** Azar repetible. */
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

describe('patrones calculados', () => {
  it('sin días suficientes no dice nada', () => {
    assert.deepEqual(findPatterns(build(10, [task('Leer')], (_, n) => n % 2 === 0, (n) => (n % 2 === 0 ? 5 : 2))), { patterns: [], lifts: [], moment: null })
    assert.equal(compare([5, 5, 5], [1, 1, 1]), null)
  })

  it('ve lo que va con sus días buenos, y ese área se propone antes', () => {
    const r = findPatterns(build(40, [task('Salir a correr', { area: 'sport' })], (_, n) => n % 2 === 0, (n) => (n % 2 === 0 ? 4 : 3) + (n % 5 === 0 ? 1 : 0)))
    assert.match(r.patterns.map((p) => p.text).join(' '), /Los días que haces «Salir a correr» suelen ser mejores/)
    assert.deepEqual(r.lifts, ['sport'])
    // No lo repite con el área.
    assert.equal(r.patterns.filter((p) => p.kind === 'mood').length, 1)
  })

  it('el azar casi nunca pasa por patrón', () => {
    let wrong = 0
    for (let s = 1; s <= 200; s++) {
      const r = random(s * 7919)
      const dice = new Map<string, boolean>()
      const did = (id: string, n: number) => {
        const key = id + n
        if (!dice.has(key)) dice.set(key, r() < 0.6)
        return dice.get(key)!
      }
      const tasks = ['a', 'b', 'c', 'd', 'e'].map((id, i) => task(id, { moment: (['morning', 'afternoon', 'night'] as const)[i % 3] }))
      if (findPatterns(build(60, tasks, did, () => 2 + Math.floor(r() * 4))).patterns.length) wrong += 1
    }
    assert.ok(wrong <= 20, `${wrong} de 200 días inventados al azar dieron un «patrón»`)
  })

  it('avisa del hábito que se está cayendo, y no del que nunca hizo', () => {
    const r = findPatterns(build(50, [task('Leer 15 minutos'), task('Estirar')], (id, n) => (id === 'Leer 15 minutos' ? n > 14 || n === 3 : n % 4 === 0)))
    const slip = r.patterns.filter((p) => p.kind === 'slipping')
    assert.equal(slip.length, 1)
    assert.match(slip[0].text, /«Leer 15 minutos» se te está cayendo.*1 de 14/)
  })

  it('dice lo que ya sale solo', () => {
    assert.match(findPatterns(build(45, [task('Hacer la cama')], () => true)).patterns[0].text, /ya te sale solo/)
  })

  it('el momento del día en que le salen las cosas', () => {
    const r = findPatterns(build(30, [task('m', { moment: 'morning' }), task('n', { moment: 'night' })], (id, n) => (id === 'm' ? n % 10 !== 0 : n % 3 === 0)))
    assert.equal(r.moment, 'morning')
    assert.match(r.patterns.find((p) => p.kind === 'moment')!.text, /por la mañana te sale mucho más \(90 %\) que lo de la noche \(33 %\)/)
  })

  it('el móvil y los días malos', () => {
    const base = build(40, [task('a')], () => true, (n) => (n % 2 === 0 ? 2 : 4))
    const phone = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [back(i + 1), (i + 1) % 2 === 0 ? 5 : 2.5]))
    assert.match(findPatterns({ ...base, phone }).patterns.find((p) => p.kind === 'phone')!.text, /pasas de 5 h de móvil suelen ser peores/)
    const after = findPatterns({ ...base, logs: base.logs.map((l, i) => ({ ...l, total: 10, done: (i + 1) % 2 === 0 ? 9 : 4 })) })
    // El día siguiente a uno malo (n par) es n-1, impar: 4 de 10.
    assert.ok(after.patterns.some((p) => p.kind === 'after-bad'))
  })

  it('si hace poco se le recomendó ayuda, no habla de rendimiento', () => {
    const base = build(45, [task('Hacer la cama')], () => true, () => 4)
    assert.deepEqual(findPatterns({ ...base, nights: [night(3, 1, 'Llama al 024'), ...base.nights.slice(3)] }).patterns, [])
  })

  it('pocos, sin causas y sin marcar género', () => {
    const r = findPatterns(build(60, ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => task(id, { area: 'mind' })), (id, n) => (id < 'c' ? true : n % 2 === 0), (n) => (n % 2 === 0 ? 5 : 3)))
    assert.ok(r.patterns.length > 0 && r.patterns.length <= MAX_PATTERNS)
    for (const p of r.patterns) assert.doesNotMatch(p.text, /porque|gracias a|por culpa|cansad[oa]|content[oa]/)
  })
})
