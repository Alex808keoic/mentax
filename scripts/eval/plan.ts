/**
 * Batería del plan del día con la IA REAL: días distintos de alguien de 16 años INVENTADO, para ver si lo que propone
 * tiene sentido ese día. Cada tarea pasa por el mismo control que en la app (lib/plan/plan-check.ts).
 *
 *   node --import tsx scripts/eval/plan.ts [--every=ms] [--sizes]
 *
 * Usa los proveedores del entorno. `--sizes` solo mide las peticiones (0 llamadas).
 */
import { cleanPlan, type PlanInput, type PlanProposal } from '../../lib/ai/contract'
import { readAIConfig, runAI } from '../../lib/ai/cloudflare'
import { groqSpec, promptTokens, specOf } from '../../lib/ai/tasks'
import type { AreaId, BusySlot, DayKey } from '../../lib/model'
import { dayFacts, signalsOf } from '../../lib/plan/day-facts'
import { busyOn } from '../../lib/plan/dayplan'
import type { Rejection } from '../../lib/plan/feedback'
import { planProblem } from '../../lib/plan/plan-check'
import type { StudyState } from '../../lib/plan/study'

const persona: PlanInput['persona'] = { nombre: 'Leo', edad: 16, directo: 4, areas: ['Estudios', 'Sueño', 'Tu gente'], levanta: '7:15', acuesta: '23:30', sobre: ['Le cuesta empezar a estudiar', 'Toca la guitarra'] }
const busy: BusySlot[] = [{ id: 'b', title: 'Natación', from: 18 * 60, to: 19 * 60 + 30, days: [true, false, true, false, false, false, false] }]
const area = (id: string, para: string, actual: string, momento = 'tarde', facil = false): PlanProposal => ({ id, actual, tipo: 'area', para, momento, facil })
const goal = (id: string, para: string): PlanProposal => ({ id, actual: `20 minutos para «${para}»`, tipo: 'objetivo', para, momento: 'tarde', facil: false })
const never = (title: string): Rejection => ({ id: title, title, kind: 'never', date: '2026-12-01' })

interface Case { id: string; date: DayKey; day: string; now: number; propuestas: PlanProposal[]; study?: { subject: string; due: DayKey }; rejected?: Rejection[]; noches?: PlanInput['noches']; areas?: AreaId[] }
const CASES: Case[] = [
  { id: 'día de natación', date: '2027-01-13', day: 'miércoles', now: 16 * 60, propuestas: [area('a', 'Deporte', '10 minutos de estiramientos'), area('b', 'Tu gente', 'Escribir a alguien que te importa'), goal('c', 'Tocar una canción entera a la guitarra')] },
  { id: 'víspera de examen', date: '2027-01-14', day: 'jueves', now: 16 * 60, study: { subject: 'Historia', due: '2027-01-15' }, propuestas: [area('a', 'Sueño', 'Acostarte a tu hora', 'noche', true), goal('b', 'Aprobar Historia')] },
  { id: 'sábado sin clase', date: '2027-01-16', day: 'sábado', now: 11 * 60, propuestas: [area('a', 'Estudios', '25 minutos de estudio sin móvil'), area('b', 'Casa y orden', 'Recoger el cuarto 10 minutos'), area('c', 'Tu gente', 'Proponer un plan a un amigo')] },
  { id: 'cosas que ha quitado', date: '2027-01-12', day: 'martes', now: 16 * 60, rejected: [never('Apartar algo para ahorrar'), never('Llamar a alguien de tu familia')], propuestas: [area('a', 'Dinero', 'Hoy, nada de gastos caprichosos'), area('b', 'Tu gente', 'Dar las gracias a alguien por algo concreto', 'noche')] },
  { id: 'duerme mal', date: '2027-01-12', day: 'martes', now: 8 * 60, noches: [{ fecha: '2027-01-11', cuando: 'ayer', texto: 'otra vez a las 2 con el movil, no puedo con mi vida por la mañana', animo: 3 }], propuestas: [area('a', 'Sueño', 'Leer 15 minutos en la cama', 'noche'), area('b', 'Salud', 'Comer una pieza de fruta')] },
]

async function main() {
  const config = readAIConfig()
  const sizes = process.argv.includes('--sizes')
  if (!sizes && (!config || config.provider === 'AI Gateway')) throw new Error('sin IA gratuita configurada')
  const every = Number(process.argv.find((a) => a.startsWith('--every='))?.split('=')[1] ?? 3_000)
  const lines = await Promise.all(CASES.map(async (c, i) => {
    const study = (c.study ? { subjects: [], items: [{ id: 'e', kind: 'exam', subject: c.study.subject, due: c.study.due, createdAt: 0 }] } : null) as unknown as StudyState | null
    const facts = dayFacts({ date: c.date, now: c.now, me: { occupation: 'school', wake: '07:15' }, tasks: [], busy, study })
    const signals = signalsOf(facts, { slots: busyOn(busy, c.date), student: true })
    const tope = facts.heavy ? 10 : 30
    const input: PlanInput = {
      persona, diaSemana: c.day, objetivos: c.propuestas.filter((p) => p.tipo === 'objetivo').map((p) => ({ titulo: p.para, plazo: 'corto' })), semanaObjetivos: [], propuestas: c.propuestas,
      antes: [{ fecha: '2027-01-11', tarea: 'Leer 10 minutos', hecha: true }], noches: c.noches ?? [], hoy: signals.map(({ id, texto }) => ({ id, texto })), yaTiene: ['Hacer la cama', ...facts.already],
      rechazadas: (c.rejected ?? []).map((r) => ({ tarea: r.title, siempre: true })), tope, hora: `${Math.floor(c.now / 60)}:00`,
    }
    const make = config?.provider === 'Groq' ? groqSpec : specOf
    const spec = make({ task: 'plan', input })
    if (sizes) return { ok: true, out: `${c.id}: ~${promptTokens(spec)} tokens` }
    await new Promise((ok) => setTimeout(ok, i * every))
    const out: string[] = []
    let ok = true
    try {
      const plan = cleanPlan(await runAI(config!, spec), c.propuestas.map((p) => p.id))
      if (!plan) throw new Error('salida inservible')
      for (const p of c.propuestas) {
        const t = plan.tareas.find((x) => x.id === p.id)
        const problem = t ? planProblem(t.titulo, { facts, date: c.date, student: true, taken: input.yaTiene ?? [], recent: input.antes, rejected: c.rejected ?? [], maxMinutes: tope }, p.tipo === 'objetivo') : 'falta'
        if (problem) ok = false
        out.push(`  ${p.para}: ${t?.titulo ?? '—'}${t?.motivo ? ` [${signals.find((s) => s.id === t.motivo)?.nota ?? 'motivo que no existe'}]` : ''}${problem ? `  → se descarta: ${problem}` : ''}`)
      }
    } catch (e) {
      ok = false
      out.push(`  FALLO: ${e instanceof Error ? e.message : e}`)
    }
    return { ok, out: `${ok ? 'BIEN ' : 'MIRAR'} ${c.id}\n${out.join('\n')}` }
  }))
  for (const l of lines) console.log(l.out)
  if (!sizes) console.log(`TOTAL ${lines.filter((l) => l.ok).length} de ${lines.length} sin nada que mirar`)
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1 })
