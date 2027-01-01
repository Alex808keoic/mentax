import 'fake-indexeddb/auto'
import { beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanTitles, getRejections, forgiveRejection, rejectProposal, swapProposal, addBusy, addStudyItem, clearAll, db, discardBox, editStudySubject, extendBox, finishBox, getStudy, pauseBox, saveNightReply, startBox, deleteTask, getMe, prepareDay, saveMe, saveNightMood, saveNightText, saveObjective, shareNight, saveTask, setDirectness, stepObjective, toggleDone, placeInPlan, removeBusy, removeFromPlan, updateBusy } from './db'
import { sanitizeBusy, sanitizePlan } from './sanitize'
import { weekStats } from '../plan/week'
import { closeBox } from '../plan/timebox'
import type { ActiveBox, BoxTarget } from '../model'

const SUNDAY = '2026-12-06'
const MONDAY = '2026-12-07'
const all = [true, true, true, true, true, true, true]
const weekdays = [true, true, true, true, true, false, false]

async function me() {
  await saveMe({ name: ' Ana ', age: 16, wake: '07:30', sleep: '23:30', areas: ['health', 'home'] })
}

describe('base local del nuevo Mentax', () => {
  beforeEach(async () => {
    await clearAll()
  })

  it('guarda quién eres; la IA empieza en 4 sobre 5 y se ajusta sola entre 1 y 5', async () => {
    await me()
    assert.equal((await getMe())?.name, 'Ana')
    assert.equal((await getMe())?.directness, 4)
    await setDirectness(9)
    assert.equal((await getMe())?.directness, 5)
  })

  it('al preparar el día, Mentax propone sus tareas una sola vez', async () => {
    await me()
    await prepareDay(SUNDAY)
    const first = await db.tasks.toArray()
    assert.equal(first.length, 2)
    assert.ok(first.every((t) => t.once === SUNDAY && t.origin === 'mentax'))
    await deleteTask(first[0].id, SUNDAY)
    await prepareDay(SUNDAY)
    assert.equal(await db.tasks.count(), 1, 'lo borrado no vuelve a salir ese día')
    // 1 propuesta + la reflexión de la noche
    assert.deepEqual(await db.days.get(SUNDAY).then((d) => [d?.done, d?.total]), [0, 2])
  })

  it('marcar tareas y escribir la reflexión cambia el % del día', async () => {
    await me()
    const id = await saveTask({ title: 'Recoger el cuarto', desc: '', moment: 'afternoon', days: all }, SUNDAY)
    await toggleDone(id, SUNDAY)
    await saveNightText(SUNDAY, 'Hoy bien', 5)
    const log = await db.days.get(SUNDAY)
    assert.deepEqual([log?.done, log?.total], [2, 2])
    assert.equal(await toggleDone(id, SUNDAY), false)
    assert.equal((await db.days.get(SUNDAY))?.done, 1)
  })

  it('journaling: otra entrada guarda la anterior con su respuesta y empieza en blanco', async () => {
    await me()
    await saveNightText(SUNDAY, 'Por la mañana', 2, { prompt: '¿Qué te ronda?' })
    await saveNightReply(SUNDAY, { mensaje: 'Te leo', pregunta: '¿Y eso?', frase: 'Sigue', animo: 3, ayuda: null, createdAt: 1 })
    await saveNightText(SUNDAY, 'Por la noche', 5, { newEntry: true })
    const n = await db.nights.get(SUNDAY)
    assert.equal(n?.text, 'Por la noche')
    assert.equal(n?.prompt, undefined)
    assert.equal(n?.reply, undefined)
    assert.equal(n?.entries?.length, 1)
    assert.equal(n?.entries?.[0].text, 'Por la mañana')
    assert.equal(n?.entries?.[0].prompt, '¿Qué te ronda?')
    assert.equal(n?.entries?.[0].reply?.mensaje, 'Te leo')
    // Cambiar la entrada actual no toca las anteriores.
    await saveNightText(SUNDAY, 'Por la noche, mejor', 5)
    assert.equal((await db.nights.get(SUNDAY))?.entries?.length, 1)
  })

  it('cómo ha ido el día se guarda aparte: no borra lo escrito ni la respuesta, y no cuenta como reflexión', async () => {
    await me()
    await saveNightMood(SUNDAY, 2, ['enfado'])
    assert.deepEqual(await db.nights.get(SUNDAY).then((n) => [n?.mood, n?.feelings, n?.text]), [2, ['enfado'], ''])
    await saveNightText(SUNDAY, 'Ha sido largo', 0, { prompt: '¿Qué te ha pasado hoy?', guide: ['¿Qué te molestó?'] })
    await saveNightReply(SUNDAY, { mensaje: 'Te leo', pregunta: null, frase: 'Sigue', animo: 4, ayuda: null, createdAt: 1 })
    await saveNightMood(SUNDAY, 3)
    const n = await db.nights.get(SUNDAY)
    assert.deepEqual([n?.mood, n?.feelings, n?.text, n?.guide, n?.reply?.mensaje], [3, undefined, 'Ha sido largo', ['¿Qué te molestó?'], 'Te leo'])
    await saveNightMood(SUNDAY, null)
    assert.equal((await db.nights.get(SUNDAY))?.mood, undefined)
  })

  it('solo para mí: se guarda, pasa a las anteriores tal cual, y se comparte solo si lo pide', async () => {
    await me()
    await saveNightText(SUNDAY, 'Esto es mío', 0, { private: true })
    await saveNightText(SUNDAY, 'Y esto no', 0, { newEntry: true })
    const n = await db.nights.get(SUNDAY)
    assert.deepEqual([n?.private, n?.entries?.[0].private], [undefined, true])
    await saveNightText(MONDAY, 'Mío', 0, { private: true })
    await shareNight(MONDAY)
    const shared = await db.nights.get(MONDAY)
    assert.deepEqual([shared?.text, shared?.private], ['Mío', undefined])
  })

  it('una tarea sin nombre o sin días no se guarda', async () => {
    await assert.rejects(saveTask({ title: '  ', desc: '', moment: 'night', days: all }, SUNDAY))
    await assert.rejects(saveTask({ title: 'Leer', desc: '', moment: 'night', days: [false, false, false, false, false, false, false] }, SUNDAY))
  })

  it('una propuesta que repites pasa a ser tuya; borrar una tarea quita sus marcas', async () => {
    await me()
    await prepareDay(SUNDAY)
    const [proposal] = await db.tasks.toArray()
    await toggleDone(proposal.id, SUNDAY)
    await saveTask({ title: proposal.title, desc: 'Con limón', moment: proposal.moment, days: weekdays }, SUNDAY, proposal.id)
    const edited = (await db.tasks.get(proposal.id))!
    assert.equal(edited.origin, 'mine')
    assert.equal(edited.once, undefined)
    await deleteTask(proposal.id, SUNDAY)
    assert.equal(await db.completions.where('taskId').equals(proposal.id).count(), 0)
  })

  it('objetivos con cifra: al llegar a la meta quedan conseguidos', async () => {
    const id = await saveObjective({ title: 'Leer 2 libros', horizon: 'short', kind: 'count', target: 2 })
    await stepObjective(id, 1)
    assert.equal((await db.objectives.get(id))?.status, 'active')
    await stepObjective(id, 1)
    assert.equal((await db.objectives.get(id))?.status, 'done')
  })

  const running = async () => (await db.settings.get('activeBox'))?.value as ActiveBox
  const choice = { minutes: 25, mode: 'soft' as const, goal: ' Ejercicios 3 a 5 ' }

  it('una caja: solo una a la vez, y al terminar marca la tarea sin guardarse dos veces', async () => {
    await me()
    const id = await saveTask({ title: 'Recoger el cuarto', desc: '', moment: 'afternoon', days: all }, MONDAY)
    const target: BoxTarget = { source: 'task', refId: id, title: 'Recoger el cuarto', group: 'Recoger el cuarto' }
    assert.equal(await startBox(target, choice, MONDAY), true)
    assert.equal(await startBox(target, choice, MONDAY), false)
    await pauseBox()
    await extendBox()
    const box = await running()
    assert.deepEqual([box.runningSince, box.goal, box.extra], [null, 'Ejercicios 3 a 5', 5])
    const closed = closeBox(box, 'done', 22 * 60_000, Date.now())
    await Promise.all([finishBox(closed), finishBox(closed)])
    assert.equal(await db.boxes.count(), 1)
    assert.equal(await running(), undefined)
    assert.deepEqual([(await db.days.get(MONDAY))?.done, (await db.days.get(MONDAY))?.total], [1, 2])
  })

  it('si no la acabas, la tarea sigue sin hacer; si ya estaba marcada, no se desmarca', async () => {
    const id = await saveTask({ title: 'Leer', desc: '', moment: 'afternoon', days: all }, MONDAY)
    await startBox({ source: 'task', refId: id, title: 'Leer' }, choice, MONDAY)
    await finishBox(closeBox(await running(), 'almost', 60_000 * 25, Date.now()))
    assert.equal(await db.completions.count(), 0)
    await toggleDone(id, MONDAY)
    await startBox({ source: 'task', refId: id, title: 'Leer' }, choice, MONDAY)
    await finishBox(closeBox(await running(), 'done', 60_000 * 25, Date.now()))
    assert.equal(await db.completions.count(), 1)
  })

  it('los deberes quedan hechos; un examen, repasado hoy si le has dedicado un rato de verdad', async () => {
    await addStudyItem({ kind: 'homework', subject: 'Mates', due: '2026-12-08' }, MONDAY)
    await addStudyItem({ kind: 'exam', subject: 'Historia', due: '2026-12-11' }, MONDAY)
    const [hw, exam] = (await getStudy()).items
    const run = async (refId: string, result: 'done' | 'missing', minutes: number) => {
      await startBox({ source: 'study', refId, title: 'x', group: 'Mates' }, choice, MONDAY)
      await finishBox(closeBox(await running(), result, minutes * 60_000, Date.now()))
      return (await getStudy()).items.find((i) => i.id === refId)
    }
    assert.equal((await run(hw.id, 'missing', 25))?.doneOn, undefined)
    assert.equal((await run(hw.id, 'done', 5))?.doneOn, MONDAY)
    assert.equal((await run(exam.id, 'done', 4))?.studied, undefined)
    assert.deepEqual((await run(exam.id, 'missing', 25))?.studied, [MONDAY])
    assert.deepEqual((await run(exam.id, 'done', 25))?.studied, [MONDAY])
    await editStudySubject('Mates', { name: 'Matemáticas', color: '#0090ff' })
    assert.ok((await db.boxes.toArray()).every((b) => b.group === 'Matemáticas'))
  })

  it('descartar no guarda nada, y lo de solo hoy se limpia al pasar', async () => {
    await startBox({ source: 'task', refId: 'x', title: 'x' }, choice, MONDAY)
    await discardBox()
    assert.deepEqual([await running(), await db.boxes.count()], [undefined, 0])
    await addBusy({ title: 'Dentista', from: 1000, to: 1060, days: all, once: SUNDAY }, SUNDAY)
    await addBusy({ title: ' Baloncesto ', from: 1080, to: 1215, days: all }, MONDAY)
    assert.deepEqual(((await db.settings.get('busy'))?.value as { title: string }[]).map((b) => b.title), ['Baloncesto'])
  })

  it('el calendario: un bloque con color, moverlo solo un día y poner tareas a su hora', async () => {
    const id = await addBusy({ title: 'Estudiar', from: 1000, to: 1060, days: all, color: '#0090ff' }, MONDAY)
    const copy = await updateBusy(id, { from: 1100, to: 1160 }, MONDAY, 'day')
    assert.notEqual(copy, id)
    const slots = () => db.settings.get('busy').then((r) => sanitizeBusy(r?.value))
    assert.deepEqual((await slots()).map((s) => [s.from, s.once, s.skip, s.color]), [[1000, undefined, [MONDAY], '#0090ff'], [1100, MONDAY, undefined, '#0090ff']])
    await removeBusy(copy, MONDAY, 'day')
    assert.equal(await updateBusy(id, { title: 'Estudiar Mates' }, MONDAY, 'all'), id)
    assert.deepEqual((await slots()).map((s) => s.title), ['Estudiar Mates'])

    const item = { id: 'i', source: 'task' as const, refId: 't', minutes: 30, start: 1020 }
    await placeInPlan([item], MONDAY, 1200)
    await placeInPlan([{ ...item, start: 1050 }], MONDAY, 1200)
    const plan = async () => sanitizePlan((await db.settings.get('dayPlan'))?.value)
    assert.deepEqual((await plan())?.items.map((i) => i.start), [1050])
    await removeFromPlan('i', MONDAY)
    assert.equal(await plan(), null)
  })

  it('los datos de la semana salen de lo guardado cada día', async () => {
    await me()
    const id = await saveTask({ title: 'Hacer la cama', desc: '', moment: 'morning', days: all }, MONDAY)
    await db.tasks.update(id, { createdAt: 0 })
    for (const d of ['2026-11-30', '2026-12-01', '2026-12-02']) {
      await toggleDone(id, d)
    }
    const stats = weekStats({ weekStart: '2026-11-30', today: SUNDAY, logs: await db.days.toArray(), tasks: await db.tasks.toArray(), completions: await db.completions.toArray(), weekGoals: [{ id: 'g', text: 'Entrenar', done: true }] })
    assert.equal(stats.best?.title, 'Hacer la cama')
    assert.equal(stats.best?.done, 3)
    assert.equal(stats.goalsDone, 1)
    assert.equal(stats.days.length, 7)
  })
})

describe('decirle a Mentax que algo no te encaja', () => {
  // Domingo a las 9: aún cabe todo.
  const NINE = new Date(2026, 11, 6, 9, 0)
  const NEXT = new Date(2026, 11, 7, 9, 0)
  beforeEach(async () => {
    await clearAll()
    await me()
    await prepareDay(SUNDAY, NINE)
  })

  it('«no más» la quita, se acuerda y no vuelve; se puede recuperar', async () => {
    const [task] = await db.tasks.toArray()
    await rejectProposal(task.id, 'never', SUNDAY)
    assert.equal(await db.tasks.get(task.id), undefined)
    const [r] = await getRejections()
    assert.deepEqual([r.kind, r.title, r.templateId, r.area], ['never', task.title, task.templateId, task.area])
    await prepareDay(MONDAY, NEXT)
    assert.ok((await db.tasks.where('once').equals(MONDAY).toArray()).every((t) => t.templateId !== task.templateId))
    await forgiveRejection(r.id)
    assert.deepEqual(await getRejections(), [])
  })

  it('«dame otra» pone una distinta en su lugar', async () => {
    const before = await db.tasks.toArray()
    const title = await swapProposal(before[0].id, SUNDAY, NINE)
    const after = await db.tasks.toArray()
    assert.ok(title && title !== before[0].title)
    assert.equal(after.length, before.length)
    assert.ok(after.some((t) => t.title === title))
    assert.equal(new Set(after.map((t) => t.templateId)).size, after.length)
  })

  it('pulsar «dame otra» muchas veces acaba, sin repetir ninguna', async () => {
    const seen = new Set((await db.tasks.toArray()).map((t) => t.title))
    let [task] = await db.tasks.toArray()
    for (let i = 0; i < 60; i++) {
      const title = await swapProposal(task.id, SUNDAY, NINE)
      if (!title) break
      assert.ok(!seen.has(title), title)
      seen.add(title)
      task = (await db.tasks.toArray()).find((t) => t.title === title)!
    }
    assert.ok(seen.size < 60)
  })

  it('tus tareas no se rechazan: solo las de Mentax', async () => {
    const id = await saveTask({ title: 'Mi tarea', desc: '', moment: 'afternoon', days: all }, SUNDAY)
    await rejectProposal(id, 'never', SUNDAY)
    assert.ok(await db.tasks.get(id))
    assert.deepEqual(await getRejections(), [])
  })

  it('si el nombre lo puso la IA, el «no» es a ese nombre, no a la plantilla', async () => {
    const [task] = await db.tasks.toArray()
    await applyPlanTitles(SUNDAY, [{ id: task.id, titulo: 'Colocar la mochila de deporte', nota: 'Hoy entrenas' }])
    const changed = await db.tasks.get(task.id)
    assert.deepEqual([changed?.title, changed?.note, changed?.ai], ['Colocar la mochila de deporte', 'Hoy entrenas', true])
    await rejectProposal(task.id, 'never', SUNDAY)
    assert.equal((await getRejections())[0].templateId, undefined)
  })
})
