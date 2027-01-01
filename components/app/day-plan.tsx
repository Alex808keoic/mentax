'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { Plus, Sparkles } from 'lucide-react'
import { addDays, parseDayKey } from '@/lib/dates'
import type { BoxTarget } from '@/lib/model'
import { dayBlocks, nextFree, peek, type GridBlock } from '@/lib/plan/day-grid'
import { busyOn, defaultWindow, endOf, lateBy, layout, nowMinutes, PLAN_PICKED, planCandidates, planRows, replan, takenBy, toClock, unplaced, type Candidate } from '@/lib/plan/dayplan'
import { DAY_NAME, weekdayIndex } from '@/lib/plan/schedule'
import { isStudent } from '@/lib/plan/study'
import { minutesText } from '@/lib/plan/timebox'
import { newId, placeInPlan, saveDayPlan, updateBusy } from '@/lib/store/db'
import { useBackLayer } from '@/lib/navigation/use-back'
import type { AppData } from './data'
import { NewBlockSheet, PlanItemSheet, SlotSheet } from './block-sheet'
import { PlayButton } from './box-sheet'
import { useNow } from './box-alarm'
import { DayGrid, DayPeek, type Range } from './day-grid'
import { Chevron, Layer, Section } from './ui'

const Dot = ({ color }: { color?: string }) => (color ? <span className="subj-dot" style={{ '--c': color } as CSSProperties} aria-hidden /> : null)

/** Si ya no cabe nada antes de dormir: lo que toca es mirar mañana. */
const tooLate = (data: AppData, now: number) => !defaultWindow(now, data.me?.sleep ?? '23:30')

const blocksOf = (data: AppData, date: string): GridBlock[] => dayBlocks(date === data.today && data.plan ? planRows(data.plan, data) : [], data.busy, date)

/** En Hoy, si el día aún no tiene nada con hora: la entrada al calendario. De noche, para mañana. */
export function PlanEntry({ data, onOpen }: { data: AppData; onOpen: () => void }) {
  const now = nowMinutes(new Date(useNow(true, 60_000)))
  const late = tooLate(data, now)
  if (blocksOf(data, data.today).some((b) => b.to > now || (b.kind === 'plan' && !late))) return null
  return (
    <div className="list">
      <button type="button" className="row accent" onClick={onOpen}>
        <span className="row-main">
          <span className="row-title">{late ? 'Organizar mañana' : 'Organizar tu día'}</span>
          <span className="row-sub">Pon cada cosa a su hora, como en un calendario</span>
        </span>
        <Chevron />
      </button>
    </div>
  )
}

/** El calendario en Hoy: lo que viene ahora, a cuadros, y a qué hora acabas. */
export function PlanSection({ data, onStart, onEdit, notify }: { data: AppData; onStart: (target: BoxTarget) => void; onEdit: () => void; notify: (m: string) => void }) {
  const now = nowMinutes(new Date(useNow(true, 30_000)))
  const { plan, today } = data
  const rows = plan ? planRows(plan, data) : []
  const blocks = blocksOf(data, today)
  const view = peek(blocks, now)
  const left = rows.filter((r) => !r.done)
  const late = data.activeBox ? 0 : lateBy(rows, now)
  if (!view && !late) return null
  const end = endOf(left)
  const next = left[0]

  const move = async () => {
    if (!plan) return
    const result = replan(plan, rows, now, busyOn(data.busy, today))
    if (result.out.length === left.length) {
      notify('Hoy ya no cabe nada más antes de tu hora. Cámbialo en el calendario o déjalo para mañana.')
      return
    }
    await saveDayPlan(result.plan)
    notify(result.out.length ? `Recolocado. No cabe «${result.out[0].target.title}»${result.out.length > 1 ? ` y ${result.out.length - 1} más` : ''}: le quito la hora.` : 'Recolocado desde ahora.')
  }

  const foot = [
    view?.later ? `Y ${view.later} ${view.later === 1 ? 'cosa' : 'cosas'} más a partir de las ${toClock(view.to)}.` : '',
    rows.length && !left.length ? 'Lo que tenías que hacer, hecho.' : end !== null && end > now ? `Acabas lo tuyo a las ${toClock(end)}.` : '',
  ].filter(Boolean).join(' ')

  return (
    <Section title="Tu horario" meta={<button type="button" className="btn-link small plan-edit" onClick={onEdit}>Organizar</button>} label="Tu horario de hoy" foot={foot || undefined}>
      <div className="list cal-card">
        {late > 0 && (
          <div className="row plan-late">
            <span className="row-main"><span className="row-title">Vas {minutesText(late)} tarde</span></span>
            <button type="button" className="study-studied" onClick={() => void move()}>Recolocar</button>
          </div>
        )}
        {next && (
          <div className="row plan-row">
            <span className="row-main">
              <span className="row-title"><Dot color={next.target.color} />{next.target.title}</span>
              <span className="row-sub">{next.start <= now ? 'Ahora' : `A las ${toClock(next.start)}`} · {minutesText(next.minutes)}</span>
            </span>
            {data.activeBox?.refId !== next.refId && <PlayButton title={next.target.title} onClick={() => onStart(next.target)} />}
          </div>
        )}
        {view && <DayPeek blocks={blocks} from={view.from} to={view.to} now={now} onOpen={onEdit} />}
      </div>
    </Section>
  )
}

/** Hoy y los 6 días que vienen. Un punto, si ya hay algo puesto. */
function DayStrip({ data, date, onPick }: { data: AppData; date: string; onPick: (date: string) => void }) {
  return (
    <div className="cal-days" role="radiogroup" aria-label="Qué día organizar">
      {Array.from({ length: 7 }, (_, i) => addDays(data.today, i)).map((d, i) => {
        const day = weekdayIndex(d)
        const name = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DAY_NAME[day]
        const has = blocksOf(data, d).length > 0
        return (
          <button key={d} type="button" role="radio" aria-checked={d === date} aria-label={`${name}, día ${parseDayKey(d).getDate()}${has ? ', con cosas puestas' : ''}`} className={d === date ? 'on' : ''} onClick={() => onPick(d)}>
            <span>{i === 0 ? 'Hoy' : DAY_NAME[day].slice(0, 3)}</span>
            <b>{parseDayKey(d).getDate()}</b>
            <i className={has ? 'has' : ''} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}

type Open = { kind: 'new'; range: Range } | { kind: 'block'; key: string } | null

/** Organizar el día, a cuadros: tocas una hora y pones algo, lo arrastras, lo estiras, o lo coloca Mentax. */
export function DayCalendar({ data, onClose, onStart, notify }: { data: AppData; onClose: () => void; onStart: (target: BoxTarget) => void; notify: (m: string) => void }) {
  const { today, me } = data
  useBackLayer(true, onClose)
  const now = nowMinutes(new Date(useNow(true, 30_000)))
  const [date, setDate] = useState(() => (tooLate(data, now) && !blocksOf(data, today).some((b) => b.to > now) ? addDays(today, 1) : today))
  const [open, setOpen] = useState<Open>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const isToday = date === today
  const rows = useMemo(() => (data.plan ? planRows(data.plan, data) : []), [data])
  const blocks = useMemo(() => blocksOf(data, date), [data, date])
  const pending = useMemo(() => (isToday ? unplaced(planCandidates(data), rows) : []), [data, rows, isToday])
  const free = defaultWindow(now, me?.sleep ?? '23:30')
  /** La hora de acabar de un plan nuevo; si pones algo más tarde, se alarga. */
  const until = free?.to ?? 0
  const taken = takenBy(rows, busyOn(data.busy, today))

  const put = async (list: readonly (Candidate & { start: number })[]) => {
    const items = list.map((c) => ({ id: newId(), source: c.target.source, refId: c.target.refId, minutes: c.minutes, start: c.start }))
    await placeInPlan(items, today, until)
    setSelected(`plan:${items[0].id}`)
  }
  /** Tocar algo pendiente: al primer hueco desde ahora. */
  const placeOne = async (c: Candidate) => {
    const { placed } = layout([c], now, 23 * 60 + 55, taken)
    if (!placed.length) return notify('Hoy ya no cabe. Dale menos tiempo o déjalo para mañana.')
    await put(placed)
    const many = rows.filter((r) => !r.done).length >= PLAN_PICKED
    notify(`A las ${toClock(placed[0].start)}.${many ? ' Con más de 3 cosas es fácil que no salga todo.' : ' Arrástralo si quieres otra hora.'}`)
  }
  /** Que lo coloque Mentax: lo más urgente, con descansos y acabando a una hora razonable. */
  const urgent = pending.filter((c) => c.rank < 10).slice(0, PLAN_PICKED)
  const placeAll = async () => {
    const { placed, out } = free ? layout(urgent, free.from, free.to, taken) : { placed: [], out: urgent }
    if (!placed.length) return notify(free ? 'No queda hueco hasta tu hora de acabar. Mueve algo y prueba otra vez.' : 'Por hoy ya es tarde. Mejor mañana.')
    await put(placed)
    notify(out.length ? `Colocado. No cabe «${out[0].target.title}»${out.length > 1 ? ` y ${out.length - 1} más` : ''}.` : `Colocado, con descansos. Acabas a las ${toClock(endOf(placed)!)}.`)
  }

  const change = async (block: GridBlock, range: Range) => {
    if (block.kind === 'plan') {
      const row = rows.find((r) => r.id === block.id)
      if (row) await placeInPlan([{ id: row.id, source: row.source, refId: row.refId, minutes: range.to - range.from, start: range.from }], today, until)
      return
    }
    const id = await updateBusy(block.id, range, date, 'day')
    setSelected(`slot:${id}`)
    if (block.repeats) notify('Cambiado solo este día. Para cambiarlo siempre, tócalo.')
  }

  const close = () => setOpen(null)
  const saved = (key: string) => {
    setSelected(key)
    close()
  }
  const block = open?.kind === 'block' ? blocks.find((b) => b.key === open.key) : undefined
  const row = block?.kind === 'plan' ? rows.find((r) => r.id === block.id) : undefined
  const slot = block?.kind === 'slot' ? data.busy.find((s) => s.id === block.id) : undefined

  return (
    <Layer
      title="Organizar tu día"
      onClose={open ? close : onClose}
      className="cal-layer"
      right={<button type="button" className="icon-btn brand" onClick={() => setOpen({ kind: 'new', range: nextFree(isToday ? now : null, blocks) })} aria-label="Añadir algo"><Plus size={24} strokeWidth={2.2} aria-hidden /></button>}
    >
      <div className="cal-main">
        <DayStrip data={data} date={date} onPick={(d) => { setDate(d); setSelected(null) }} />
        <DayGrid
          date={date}
          blocks={blocks}
          now={isToday ? now : null}
          selected={selected}
          draft={open?.kind === 'new' ? open.range : null}
          onSelect={setSelected}
          onOpen={(b) => setOpen({ kind: 'block', key: b.key })}
          onCreate={(range) => setOpen({ kind: 'new', range })}
          onChange={change}
        />
      </div>

      <aside className="cal-tray" aria-label="Lo que aún no tiene hora">
        {pending.length > 0 && (
          <>
            <div className="cal-tray-head">
              <h3>Sin hora</h3>
              {urgent.length > 1 && <button type="button" className="btn-link small" onClick={() => void placeAll()}><Sparkles size={15} strokeWidth={2.2} aria-hidden />Que lo coloque Mentax</button>}
            </div>
            <div className="cal-todos">
              {pending.map((c) => (
                <button key={c.key} type="button" className="cal-todo" style={{ '--c': c.target.color ?? 'var(--brand)' } as CSSProperties} onClick={() => void placeOne(c)} aria-label={`Poner «${c.target.title}» en el calendario`}>
                  <b>{c.target.title}</b>
                  <span>{c.why} · {minutesText(c.minutes)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {(blocks.length < 2 || !pending.length) && (
          <p className="cal-hint">
            <span className="on-touch">Toca una hora para poner algo. Mantén pulsado un bloque para moverlo.</span>
            <span className="on-mouse">Pulsa una hora, o arrastra, para poner algo. Los bloques se mueven arrastrando y se alargan por abajo.</span>
          </p>
        )}
      </aside>

      {open?.kind === 'new' && <NewBlockSheet range={open.range} date={date} today={today} pending={pending} study={data.study} student={isStudent(me?.occupation)} until={until} onClose={close} onSaved={saved} notify={notify} />}
      {block && row && <PlanItemSheet key={block.key} row={row} block={block} date={date} onClose={close} onStart={onStart} notify={notify} />}
      {block && slot && <SlotSheet key={block.key} slot={slot} date={date} today={today} onClose={close} onSaved={setSelected} notify={notify} />}
    </Layer>
  )
}
