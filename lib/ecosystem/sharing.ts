/**
 * Qué comparte Mentax con la app AXIS del ecosistema.
 *
 * La app AXIS es otra aplicación: reúne los resúmenes semanales de Mentax, Finax y
 * Axthletics. Mentax no comparte nada hasta que el usuario lo activa, y nunca texto:
 * ni lo que escribes por la noche, ni lo que contesta Mentax, ni tus repasos, ni el
 * chat, ni lo que Mentax ve de ti, ni la marca de ayuda profesional.
 */
import { METRIC_KEYS, type MetricKey } from './contract'

export type MentaxMetric = MetricKey<'mentax'>

export const MENTAX_METRICS: readonly MentaxMetric[] = METRIC_KEYS.mentax

/** El consentimiento. Ausente = no se comparte nada. */
export interface EcosystemSharing {
  metrics: MentaxMetric[]
  /** Los títulos de los objetivos son texto escrito por la persona: solo con permiso expreso. */
  goalTitles: boolean
  /** Instante ISO en que el usuario confirmó lo que comparte. */
  since: string
  /**
   * Ya se le ofrecieron la rutina y la racha (D-029 de AXIS, 2026-12-10). Quien compartía antes de que existieran
   * las recibe activadas una vez, como acordó el nuevo Mentax («a AXIS: ánimo, % rutina, racha, objetivos»); si
   * luego las quita, no vuelven.
   */
  routineOffered?: true
}

/** Las métricas añadidas el 2026-12-10, que se activan una vez a quien ya compartía. */
export const ROUTINE_METRICS: readonly MentaxMetric[] = ['routine_pct', 'streak_days']

/** El consentimiento con la rutina ya ofrecida, o `null` si no hay que cambiar nada. */
export function withRoutineOffered(sharing: EcosystemSharing): EcosystemSharing | null {
  if (sharing.routineOffered) return null
  const metrics = [...sharing.metrics, ...ROUTINE_METRICS.filter((m) => !sharing.metrics.includes(m))]
  return { ...sharing, metrics, routineOffered: true }
}

export const METRIC_LABELS: Record<MentaxMetric, string> = {
  entries_count: 'Noches escritas',
  days_with_entry: 'Días que reflexionas',
  mood_avg: 'Ánimo medio',
  mood_min: 'Ánimo más bajo',
  writing_minutes: 'Minutos de reflexión',
  goals_active: 'Objetivos activos',
  goals_completed: 'Objetivos conseguidos',
  routine_pct: 'Rutina de la semana (%)',
  streak_days: 'Racha de días',
}

/** Las que se proponen al activar (todas son números); nada se envía hasta confirmar. */
export const DEFAULT_METRICS: readonly MentaxMetric[] = MENTAX_METRICS

function isMetric(value: unknown): value is MentaxMetric {
  return typeof value === 'string' && (MENTAX_METRICS as readonly string[]).includes(value)
}

export function isEcosystemSharing(value: unknown): value is EcosystemSharing {
  if (typeof value !== 'object' || value === null) return false
  const { metrics, goalTitles, since } = value as Record<string, unknown>
  return Array.isArray(metrics) && metrics.every(isMetric) && typeof goalTitles === 'boolean' && typeof since === 'string' && !Number.isNaN(Date.parse(since))
}
