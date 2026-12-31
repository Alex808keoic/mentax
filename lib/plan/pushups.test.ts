import 'fake-indexeddb/auto'
import { beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addDays } from '../dates'
import { clearAll, db, enablePushups, prepareDay, saveMe, toggleDone } from '../store/db'
import { sanitizeTask } from '../store/sanitize'
import { hasPushups, PUSHUPS_COVERS, PUSHUPS_START, PUSHUPS_TEMPLATE, pushupsOn, pushupsTask, pushupsTotal } from './pushups'

const challenge = async () => (await db.tasks.toArray()).filter((t) => t.templateId === PUSHUPS_TEMPLATE)

describe('el reto de las flexiones', () => {
  it('una más cada día: del 1 de enero (1) al 31 de diciembre (365), sin saltos por el cambio de hora', () => {
    for (let i = 0; i < 365; i++) assert.equal(pushupsOn(addDays(PUSHUPS_START, i)), i + 1)
    assert.equal(pushupsOn('2027-12-31'), 365)
    assert.equal(pushupsOn('2026-12-31'), null)
    assert.equal(pushupsOn('2028-01-01'), null)
  })

  it('el nombre de la tarea, en singular el primer día', () => {
    assert.equal(pushupsTask('2027-01-01')?.title, 'Hacer 1 flexión')
    assert.equal(pushupsTask('2027-01-02')?.title, 'Hacer 2 flexiones')
    assert.equal(pushupsTask('2026-12-31'), null)
  })

  it('solo en la cuenta de Alex', () => {
    assert.ok(hasPushups(' AlexGisbertSalminen@gmail.com '))
    assert.equal(hasPushups('otra@gmail.com'), false)
    assert.equal(hasPushups(null), false)
  })

  it('la tarea pasa entera por el validador de la nube', () => {
    assert.deepEqual(sanitizeTask(pushupsTask('2027-03-01')), pushupsTask('2027-03-01'))
  })
})

describe('el reto en el plan del día', () => {
  beforeEach(async () => {
    await clearAll()
    await saveMe({ name: 'Ana', age: 16, wake: '07:30', sleep: '23:30', areas: ['sport'] })
  })

  it('en las demás cuentas no aparece nunca', async () => {
    await prepareDay('2027-01-05')
    assert.equal((await challenge()).length, 0)
  })

  it('antes del 1 de enero no sale nada', async () => {
    await enablePushups()
    await prepareDay('2026-12-31')
    assert.equal((await challenge()).length, 0)
  })

  it('sale una vez al día, cuenta en el % y deja marcar la de ayer aunque no se abriera Mentax', async () => {
    await enablePushups()
    await prepareDay('2027-01-01')
    await prepareDay('2027-01-01')
    assert.deepEqual((await challenge()).map((t) => t.once), ['2027-01-01'])
    const before = await db.days.get('2027-01-01')
    await toggleDone(`${PUSHUPS_TEMPLATE}:2027-01-01`, '2027-01-01')
    const after = await db.days.get('2027-01-01')
    assert.deepEqual([after?.done, after?.total], [(before?.done ?? 0) + 1, before?.total])

    // Se salta el día 2: el 3 sigue siendo el 3 y el 2 se puede marcar desde «Ayer».
    await prepareDay('2027-01-03')
    assert.deepEqual((await challenge()).map((t) => t.title).sort(), ['Hacer 1 flexión', 'Hacer 2 flexiones', 'Hacer 3 flexiones'])
    await toggleDone(`${PUSHUPS_TEMPLATE}:2027-01-03`, '2027-01-03')
    assert.equal(pushupsTotal(await db.completions.toArray()), 4)
  })

  it('con el reto, Mentax no propone además sus series de flexiones', async () => {
    await enablePushups()
    for (let i = 0; i < 20; i++) await prepareDay(addDays(PUSHUPS_START, i))
    const tasks = await db.tasks.toArray()
    assert.ok(tasks.some((t) => t.area === 'sport'))
    assert.ok(!tasks.some((t) => t.templateId === PUSHUPS_COVERS))
  })
})
