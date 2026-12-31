import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Mood, Objective } from '../model'
import { validateSnapshot } from './contract'
import { DEFAULT_METRICS, isEcosystemSharing, withRoutineOffered } from './sharing'
import { buildWeeklySnapshots, nightMinutes, type SnapshotInput, type SnapshotNight } from './snapshot'

const night = (date: string, animo?: Mood, minutes: 2 | 5 | 0 = 5, text = 'Hoy bien'): SnapshotNight => ({ date, text, minutes, ...(animo ? { reply: { animo } } : {}) })
const at = (day: string) => new Date(`${day}T12:00:00`).getTime()
const objective = (over: Partial<Objective>): Objective => ({ id: 'g', title: 'Leer 4 libros', horizon: 'short', kind: 'count', target: 4, current: 2, status: 'active', createdAt: at('2026-10-01'), updatedAt: 0, ...over })

function input(over: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
    nights: [],
    objectives: [],
    sharing: { metrics: DEFAULT_METRICS, goalTitles: false },
    today: '2026-10-30', // viernes
    generatedAt: '2026-10-30T18:00:00Z',
    appVersion: 'test',
    ...over,
  }
}

describe('resúmenes semanales de Mentax para AXIS', () => {
  it('la semana actual lleva el ánimo noche a noche; las pasadas no', () => {
    const snaps = buildWeeklySnapshots(input({ nights: [night('2026-10-20', 5), night('2026-10-27', 2), night('2026-10-29', 3), night('2026-10-28')] }))
    assert.equal(snaps[0].moodDays, undefined)
    assert.deepEqual(snaps.at(-1)!.moodDays, [{ date: '2026-10-27', mood: 2 }, { date: '2026-10-29', mood: 3 }])
    const noMood = buildWeeklySnapshots(input({ nights: [night('2026-10-27', 4)], sharing: { metrics: ['entries_count'], goalTitles: false } }))
    assert.equal(noMood.at(-1)!.moodDays, undefined)
  })

  it('sin noches hay un solo snapshot, el de la semana actual, y el ánimo es «sin datos»', () => {
    const [week, ...rest] = buildWeeklySnapshots(input())
    assert.equal(rest.length, 0)
    assert.equal(week.weekStart, '2026-10-26')
    assert.deepEqual(week.metrics.entries_count, { value: 0 })
    assert.deepEqual(week.metrics.mood_avg, { value: null, n: 0 })
    assert.deepEqual(week.metrics.mood_min, { value: null })
  })

  it('cuenta noches, minutos y ánimo; una noche vacía no cuenta', () => {
    const nights = [night('2026-10-26', 4, 2), night('2026-10-27', 2, 5), night('2026-10-28', undefined, 0, 'palabra '.repeat(45)), night('2026-10-29', 5, 5, '   ')]
    const [week] = buildWeeklySnapshots(input({ nights }))
    assert.deepEqual(week.metrics.entries_count, { value: 3 })
    assert.deepEqual(week.metrics.days_with_entry, { value: 3 })
    assert.deepEqual(week.metrics.writing_minutes, { value: 10 })
    assert.deepEqual(week.metrics.mood_avg, { value: 3, n: 2 })
    assert.deepEqual(week.metrics.mood_min, { value: 2 })
  })

  it('manda el ánimo que dice la persona, y cuenta aunque ese día no escriba', () => {
    const nights = [{ ...night('2026-10-26', 5), mood: 2 as const }, { ...night('2026-10-27', undefined, 0, ''), mood: 4 as const }]
    const [week] = buildWeeklySnapshots(input({ nights }))
    assert.deepEqual(week.metrics.mood_avg, { value: 3, n: 2 })
    assert.deepEqual(week.metrics.entries_count, { value: 1 })
    assert.deepEqual(week.moodDays, [{ date: '2026-10-26', mood: 2 }, { date: '2026-10-27', mood: 4 }])
  })

  it('«sin prisa» se estima por lo escrito', () => {
    assert.equal(nightMinutes(night('2026-10-26', undefined, 0, 'hola')), 1)
    assert.equal(nightMinutes(night('2026-10-26', undefined, 0, 'a '.repeat(150))), 10)
    assert.equal(nightMinutes(night('2026-10-26', undefined, 2, 'a '.repeat(150))), 2)
  })

  it('un snapshot por semana desde la primera noche, también las semanas vacías', () => {
    const weeks = buildWeeklySnapshots(input({ nights: [night('2026-10-14', 3)] }))
    assert.deepEqual(weeks.map((w) => [w.weekStart, w.complete]), [['2026-10-12', true], ['2026-10-19', true], ['2026-10-26', false]])
    assert.deepEqual(weeks[1].metrics.entries_count, { value: 0 })
  })

  it('los objetivos activos y conseguidos se cuentan semana a semana', () => {
    const objectives = [objective({ id: 'a' }), objective({ id: 'b', status: 'done', doneAt: at('2026-10-21') }), objective({ id: 'c', createdAt: at('2026-10-27') })]
    const weeks = buildWeeklySnapshots(input({ nights: [night('2026-10-13')], objectives }))
    assert.deepEqual(weeks.map((w) => w.metrics.goals_active?.value), [2, 1, 2])
    assert.deepEqual(weeks.map((w) => w.metrics.goals_completed?.value), [0, 1, 0])
  })

  it('sin permiso, ningún título de objetivo sale de Mentax, y nunca lo escrito', () => {
    const snapshots = buildWeeklySnapshots(input({ objectives: [objective({})], nights: [night('2026-10-27', 3, 5, 'Algo muy privado')] }))
    assert.deepEqual(snapshots.flatMap((s) => s.goals), [])
    assert.doesNotMatch(JSON.stringify(snapshots), /Leer 4 libros|privado/)
  })

  it('con permiso, los títulos van solo en la semana actual, con su avance', () => {
    const [week] = buildWeeklySnapshots(input({ objectives: [objective({})], sharing: { metrics: [], goalTitles: true } }))
    assert.deepEqual(week.goals, [{ id: 'g', title: 'Leer 4 libros', progress: 0.5, status: 'active' }])
    assert.deepEqual(week.metrics, {})
  })

  it('todo cumple el contrato', () => {
    const nights = [night('2026-09-30', 1), night('2026-10-15', 5), night('2026-10-28')]
    for (const s of buildWeeklySnapshots(input({ nights, objectives: [objective({}), objective({ id: 'd', kind: 'date', status: 'done', doneAt: at('2026-10-29') })], sharing: { metrics: DEFAULT_METRICS, goalTitles: true } }))) {
      assert.equal(validateSnapshot(s).ok, true, s.weekStart)
    }
  })

  it('el consentimiento exige decir si van los títulos', () => {
    assert.equal(isEcosystemSharing({ metrics: ['mood_avg'], goalTitles: false, since: '2026-10-30T18:00:00Z' }), true)
    assert.equal(isEcosystemSharing({ metrics: ['mood_avg'], since: '2026-10-30T18:00:00Z' }), false)
    assert.equal(isEcosystemSharing({ metrics: ['income_cents'], goalTitles: false, since: '2026-10-30T18:00:00Z' }), false)
  })
})

describe('rutina y racha para AXIS (D-029 de AXIS)', () => {
  const log = (date: string, done: number, total: number) => ({ date, done, total })
  // Semana del 19 oct completa; la del 26, en curso hasta el viernes 30.
  const logs = [log('2026-10-19', 4, 4), log('2026-10-20', 2, 4), log('2026-10-21', 0, 0), log('2026-10-22', 4, 4), log('2026-10-26', 3, 4), log('2026-10-27', 4, 4)]

  it('el % de la semana, la racha al cerrarla y el % de cada día', () => {
    const [past, current] = buildWeeklySnapshots(input({ logs }))
    assert.equal(past.weekStart, '2026-10-19')
    assert.deepEqual(past.metrics.routine_pct, { value: 83, n: 3 })
    // El jueves 22 cierra la racha de la semana: el viernes 23 no se abrió Mentax.
    assert.deepEqual(past.metrics.streak_days, { value: 0 })
    assert.deepEqual(past.routineDays, [{ date: '2026-10-19', pct: 100 }, { date: '2026-10-20', pct: 50 }, { date: '2026-10-22', pct: 100 }])
    assert.deepEqual(current.metrics.routine_pct, { value: 88, n: 2 })
    assert.deepEqual(current.routineDays, [{ date: '2026-10-26', pct: 75 }, { date: '2026-10-27', pct: 100 }])
  })

  it('sin plan no hay rutina: sin datos, nunca 0 %', () => {
    const [week] = buildWeeklySnapshots(input({ nights: [night('2026-10-27', 4)] }))
    assert.deepEqual(week.metrics.routine_pct, { value: null, n: 0 })
    assert.deepEqual(week.metrics.streak_days, { value: null })
    assert.deepEqual(week.routineDays, [])
  })

  it('sin compartir la rutina no viaja nada de ella', () => {
    const [week] = buildWeeklySnapshots(input({ logs, sharing: { metrics: ['mood_avg'], goalTitles: false } }))
    assert.equal(week.weekStart, '2026-10-26')
    assert.equal(week.routineDays, undefined)
    assert.equal(week.metrics.routine_pct, undefined)
  })

  it('quien ya compartía recibe la rutina y la racha una sola vez', () => {
    const before = { metrics: ['mood_avg' as const], goalTitles: false, since: '2026-10-30T18:00:00Z' }
    const after = withRoutineOffered(before)!
    assert.deepEqual(after.metrics, ['mood_avg', 'routine_pct', 'streak_days'])
    assert.equal(withRoutineOffered({ ...after, metrics: ['mood_avg'] }), null)
  })
})
