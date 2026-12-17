import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addSubject, askTimeOf, isAskTime, colorOf, editSubject, removeSubject, subjectsOf, easter, isSchoolDay, quickDates, shortDate, shouldAsk, studyExtra, studyGroups, studyTitle, studyToday, toggleStudy, whenText, type StudyItem, type StudyState } from './study'

const item = (p: Partial<StudyItem>): StudyItem => ({ id: 'x', kind: 'homework', subject: 'Mates', due: '2026-12-10', createdAt: 1, ...p })

describe('estudios', () => {
  it('sabe cuándo es Pascua', () => {
    assert.equal(easter(2026), '2026-04-05')
    assert.equal(easter(2027), '2027-03-28')
  })

  it('días de clase: entre semana, sin festivos ni vacaciones', () => {
    assert.equal(isSchoolDay('2026-12-09', 'school'), true) // miércoles
    assert.equal(isSchoolDay('2026-12-12', 'school'), false) // sábado
    assert.equal(isSchoolDay('2026-12-08', 'school'), false) // Inmaculada
    assert.equal(isSchoolDay('2026-12-28', 'school'), false) // Navidad
    assert.equal(isSchoolDay('2026-04-01', 'school'), false) // Semana Santa
    assert.equal(isSchoolDay('2026-07-15', 'school'), false) // verano
    assert.equal(isSchoolDay('2026-06-25', 'uni', 'es'), true) // la uni aún no ha acabado
    assert.equal(isSchoolDay('2026-09-11', 'uni', 'es'), true) // en el resto de España, la Diada no es festivo
    assert.equal(isSchoolDay('2026-09-24', 'uni'), false) // por defecto, Barcelona
    assert.equal(isSchoolDay('2026-09-11', 'uni', 'cat'), false) // en Cataluña sí
    assert.equal(isSchoolDay('2026-09-24', 'uni', 'cat'), true)
    assert.equal(isSchoolDay('2026-09-24', 'uni', 'bcn'), false) // la Mercè
    assert.equal(isSchoolDay('2026-05-25', 'uni', 'bcn'), false) // Lunes de Pascua Granada
  })

  it('pregunta a partir de las 15:00, una vez al día y solo si estudias', () => {
    const at = (h: number) => new Date(2026, 11, 9, h, 5)
    assert.equal(shouldAsk(null, 'school', at(14)), false)
    assert.equal(shouldAsk(null, 'school', at(15)), true)
    assert.equal(shouldAsk({ items: [], askedOn: '2026-12-09' }, 'school', at(17)), false)
    assert.equal(shouldAsk({ items: [], noAsk: true }, 'school', at(17)), false)
    assert.equal(shouldAsk(null, 'work', at(17)), false)
    assert.equal(shouldAsk(null, 'uni', new Date(2026, 11, 12, 17)), false)
  })

  it('la hora de la pregunta se puede cambiar', () => {
    const s: StudyState = { items: [], askTime: '17:30' }
    assert.equal(askTimeOf(null), '15:00')
    assert.equal(askTimeOf({ items: [], askTime: 'mal' }), '15:00')
    assert.equal(shouldAsk(s, 'school', new Date(2026, 11, 9, 17, 29)), false)
    assert.equal(shouldAsk(s, 'school', new Date(2026, 11, 9, 17, 30)), true)
    assert.equal(isAskTime({ items: [], askTime: '13:00' }, new Date(2026, 11, 9, 13, 5)), true)
  })

  it('los deberes salen hasta que los haces o pasa la fecha; los exámenes, cada día hasta el examen', () => {
    const s: StudyState = { items: [item({ id: 'a', due: '2026-12-10' }), item({ id: 'b', kind: 'exam', subject: 'Historia', due: '2026-12-14' }), item({ id: 'c', due: '2026-12-08' })] }
    assert.deepEqual(studyToday(s, '2026-12-09').map((i) => i.id), ['a', 'b'])
    const done = toggleStudy(s, 'a', '2026-12-09')
    assert.deepEqual(studyToday(done, '2026-12-09').map((i) => i.id), ['a', 'b']) // hecho hoy: sigue, tachado
    assert.deepEqual(studyToday(done, '2026-12-10').map((i) => i.id), ['b']) // al día siguiente ya no
    assert.deepEqual(studyExtra(done, '2026-12-09'), { total: 2, done: 1 })
    const studied = toggleStudy(done, 'b', '2026-12-09')
    assert.deepEqual(studyExtra(studied, '2026-12-09'), { total: 2, done: 2 })
    assert.deepEqual(studyExtra(studied, '2026-12-11'), { total: 1, done: 0 }) // el repaso es de cada día
    assert.deepEqual(studyToday(s, '2026-12-15').map((i) => i.id), [])
  })

  it('agrupa para la pantalla de Estudios', () => {
    const s: StudyState = { items: [item({ id: 'a' }), item({ id: 'b', kind: 'exam', due: '2026-12-14' }), item({ id: 'c', due: '2026-12-08' }), item({ id: 'd', due: '2026-12-09', doneOn: '2026-12-08' })] }
    const g = studyGroups(s, '2026-12-09')
    assert.deepEqual(g.exams.map((i) => i.id), ['b'])
    assert.deepEqual(g.tasks.map((i) => i.id), ['a'])
    assert.deepEqual(g.past.map((i) => i.id).sort(), ['c', 'd'])
  })

  it('asignaturas: las añades tú, cada una con su color', () => {
    let s: StudyState = { items: [] }
    s = addSubject(s, 'Mates')
    s = addSubject(s, 'Inglés')
    s = addSubject(s, 'mates ')
    assert.deepEqual(subjectsOf(s).map((x) => x.name), ['Mates', 'Inglés'])
    assert.notEqual(colorOf(s, 'Mates'), colorOf(s, 'Inglés'))
    s = { ...s, items: [item({ subject: 'Mates' })] }
    s = editSubject(s, 'Mates', { name: 'Matemáticas', color: '#30a46c' })
    assert.equal(s.items[0].subject, 'Matemáticas')
    assert.equal(colorOf(s, 'matemáticas'), '#30a46c')
    s = removeSubject(s, 'Inglés')
    assert.deepEqual(subjectsOf(s).map((x) => x.name), ['Matemáticas'])
  })

  it('lo apuntado antes de los colores recibe un color por asignatura', () => {
    const s: StudyState = { items: [item({ id: 'a', subject: 'Historia', createdAt: 1 }), item({ id: 'b', subject: 'Lengua', createdAt: 2 }), item({ id: 'c', subject: 'historia', createdAt: 3 })] }
    assert.deepEqual(subjectsOf(s).map((x) => x.name), ['Historia', 'Lengua'])
  })

  it('textos', () => {
    assert.equal(whenText('2026-12-10', '2026-12-09'), 'mañana')
    assert.equal(whenText('2026-12-11', '2026-12-09'), 'el viernes')
    assert.equal(whenText('2026-12-21', '2026-12-09'), 'el 21 de diciembre')
    assert.equal(studyTitle(item({ note: 'ej. 3 a 7' }), '2026-12-09'), 'Mates: ej. 3 a 7')
    assert.equal(studyTitle(item({ kind: 'exam', due: '2026-12-09' }), '2026-12-09'), 'Examen de Mates hoy')
    assert.deepEqual(quickDates('2026-12-10', 'school', 3), ['2026-12-11', '2026-12-14', '2026-12-15'])
    assert.equal(shortDate('2026-12-11', '2026-12-09'), 'Vie 11')
  })
})
