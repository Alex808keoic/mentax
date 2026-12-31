import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { dayFacts, isSport, pastMoments, signalsOf } from './day-facts'
import type { BusySlot, Task } from '../model'
import type { StudyState } from './study'

// 2027-01-13 es miércoles; 2027-01-16, sábado.
const WED = '2027-01-13'
const SAT = '2027-01-16'
const me = { occupation: 'school' as const, wake: '07:30' }
const task = (title: string, extra: Partial<Task> = {}): Task => ({ id: title, title, desc: '', moment: 'afternoon', days: [true, true, true, true, true, true, true], origin: 'mine', createdAt: 0, updatedAt: 0, ...extra })
const slot = (title: string, from: number, to: number, days = [true, true, true, true, true, false, false]): BusySlot => ({ id: title, title, from, to, days })
const study = (items: StudyState['items']): StudyState => ({ subjects: [], items }) as unknown as StudyState

describe('lo que Mentax sabe de hoy', () => {
  it('reconoce el deporte sin confundirlo con otras cosas', () => {
    for (const t of ['Entreno de baloncesto', 'Partido', 'Ir al gimnasio', 'Natación']) assert.ok(isSport(t), t)
    for (const t of ['Compartir apuntes', 'Recorrer el temario', 'Clase de inglés']) assert.ok(!isSport(t), t)
  })

  it('clase entre semana, no en fin de semana', () => {
    assert.equal(dayFacts({ date: WED, now: null, me, tasks: [] }).school, true)
    const sat = dayFacts({ date: SAT, now: null, me, tasks: [] })
    assert.deepEqual([sat.school, sat.schoolTomorrow], [false, false])
  })

  it('sabe que entrena por Axthletics, por lo que tiene cada semana o por su tarea', () => {
    assert.deepEqual(dayFacts({ date: WED, now: null, me, tasks: [], links: { weekStart: '2027-01-11', training: [{ date: WED, title: 'Pierna', done: false }], updatedAt: 0 } }).training, { title: 'Pierna', linked: true })
    assert.deepEqual(dayFacts({ date: WED, now: null, me, tasks: [], busy: [slot('Baloncesto', 1080, 1215)] }).training, { title: 'Baloncesto', linked: false })
    assert.equal(dayFacts({ date: WED, now: null, me, tasks: [task('Entrenar tiro')] }).training?.title, 'Entrenar tiro')
    assert.equal(dayFacts({ date: SAT, now: null, me, tasks: [], busy: [slot('Baloncesto', 1080, 1215)] }).training, undefined)
  })

  it('el examen de mañana y los deberes pesan: día cargado y ya tiene qué estudiar', () => {
    const f = dayFacts({ date: WED, now: null, me, tasks: [], study: study([{ id: 'e', kind: 'exam', subject: 'Historia', due: '2027-01-14', createdAt: 0 }]) })
    assert.deepEqual([f.exam?.subject, f.exam?.days, f.heavy, f.studying], ['Historia', 1, true, true])
    const quiet = dayFacts({ date: WED, now: null, me, tasks: [] })
    assert.deepEqual([quiet.exam, quiet.heavy, quiet.studying], [undefined, false, false])
  })

  it('un examen ya pasado o lejano no cuenta', () => {
    const f = dayFacts({ date: WED, now: null, me, tasks: [], study: study([{ id: 'a', kind: 'exam', subject: 'Mates', due: '2027-01-12', createdAt: 0 }, { id: 'b', kind: 'exam', subject: 'Lengua', due: '2027-01-30', createdAt: 0 }]) })
    assert.equal(f.exam, undefined)
  })

  it('por la tarde ya no caben cosas de la mañana', () => {
    assert.deepEqual(pastMoments(9 * 60), [])
    assert.deepEqual(pastMoments(17 * 60), ['morning'])
    assert.deepEqual(pastMoments(22 * 60), ['morning', 'afternoon'])
    assert.deepEqual(pastMoments(12 * 60, '11:00'), [], 'quien se levanta a las 11 aún está en su mañana')
  })

  it('si ayer estaba muy mal, el día es suave', () => {
    const night = { date: '2027-01-12', reply: { mensaje: '', pregunta: '', frase: '', animo: 1, ayuda: null, createdAt: 0 } }
    assert.equal(dayFacts({ date: WED, now: null, me, tasks: [], nights: [night as never] }).rough, true)
    assert.equal(dayFacts({ date: WED, now: null, me, tasks: [], nights: [] }).rough, false)
  })

  it('los motivos salen de los hechos, y sin hechos no hay motivos', () => {
    const f = dayFacts({ date: WED, now: null, me, tasks: [], busy: [slot('Baloncesto', 1080, 1215)], study: study([{ id: 'e', kind: 'exam', subject: 'Historia', due: '2027-01-15', createdAt: 0 }]) })
    const s = signalsOf(f, { student: true })
    assert.ok(s.some((x) => /Historia/.test(x.nota) && x.areas.includes('study')))
    assert.ok(s.some((x) => x.nota === 'Hoy entrenas'))
    assert.equal(new Set(s.map((x) => x.id)).size, s.length)
    assert.deepEqual(signalsOf(dayFacts({ date: WED, now: null, me, tasks: [] }), { student: true }), [])
  })
})
