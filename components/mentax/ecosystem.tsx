'use client'

/**
 * Estado de la conexión con la app AXIS del ecosistema y envío automático.
 *
 * Funciona aunque nunca se conecte: sin sesión guardada no carga la librería ni hace
 * ninguna petición. Con sesión y consentimiento, envía los resúmenes al abrir la app, al
 * volver a ella, al salir y, a la vista, en cuanto cambian (se mira cada minuto). Si
 * falla, no molesta: se vuelve a intentar en la siguiente ocasión. Mentax nunca espera a
 * AXIS.
 *
 * Con sesión, además, la copia en la nube (`cloud`): tus datos en cualquier
 * dispositivo donde entres con la misma cuenta.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Session } from '@supabase/supabase-js'
import { db } from '@/lib/store/db'
import { dayKey } from '@/lib/dates'
import { buildWeeklySnapshots } from '@/lib/ecosystem/snapshot'
import { isEcosystemSharing, withRoutineOffered, type EcosystemSharing } from '@/lib/ecosystem/sharing'
import { pullLinks } from '@/lib/ecosystem/links-pull'
import { deleteSharedData, ecosystemClient, hasEcosystemSignal, pushSnapshots, signInWithGoogle, signOutOfEcosystem, watchEcosystemSession } from '@/lib/ecosystem/client'
import { forgetAccess } from '@/lib/access/use-access'
import { mentaxSyncAdapter } from '@/lib/ecosystem/mentax-sync'
import { isRestorePending, markRestorePending, useCloudSync, type CloudSyncApi } from '@/lib/ecosystem/use-cloud-sync'

/** Dónde se guarda el consentimiento. No viaja en la copia de seguridad: al restaurar hay que volver a activarlo. */
const SHARING_KEY = 'ecosystem'

export type EcosystemAccount = { status: 'checking' } | { status: 'signedOut' } | { status: 'signedIn'; email: string | null; userId: string }

export interface EcosystemApi {
  account: EcosystemAccount
  /** Lo que se comparte, o `null` si no se comparte nada. */
  sharing: EcosystemSharing | null
  /** Último envío correcto en esta sesión de la app, o `null`. */
  lastSentAt: string | null
  /** El último envío falló (sin red o AXIS no responde). */
  failed: boolean
  signIn(): Promise<string | null>
  /**
   * Entrar con Google desde la pantalla de acceso (obligatorio, D-036 de AXIS). Si este dispositivo aún no tiene
   * tu perfil, al volver se recupera tu copia de la nube; si ya lo tiene, no se toca nada.
   */
  enter(): Promise<string | null>
  /** «¿Ya usas la app?»: entra con Google y, al volver, recupera los datos de la nube. */
  restoreWithGoogle(): Promise<string | null>
  /** Confirma qué se comparte y envía la historia completa. */
  share(choice: Pick<EcosystemSharing, 'metrics' | 'goalTitles'>): Promise<boolean>
  /** Deja de compartir y borra en AXIS todo lo recibido de Mentax. */
  stopSharing(): Promise<boolean>
  signOut(): Promise<void>
  /** Copia en la nube de tus datos (independiente de lo que se comparte con AXIS). */
  cloud: CloudSyncApi
}

const APP_VERSION = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev'

const EcosystemContext = createContext<EcosystemApi | null>(null)

async function readSharing(): Promise<EcosystemSharing | null> {
  const entry = await db.settings.get(SHARING_KEY)
  return isEcosystemSharing(entry?.value) ? entry.value : null
}

async function writeSharing(sharing: EcosystemSharing | null): Promise<void> {
  if (sharing) await db.settings.put({ key: SHARING_KEY, value: sharing })
  else await db.settings.delete(SHARING_KEY)
}

async function snapshotsFor(sharing: Pick<EcosystemSharing, 'metrics' | 'goalTitles'>) {
  const [nights, objectives, logs] = await Promise.all([db.nights.toArray(), db.objectives.toArray(), db.days.toArray()])
  return buildWeeklySnapshots({ nights, objectives, logs, sharing, today: dayKey(), generatedAt: new Date().toISOString(), appVersion: APP_VERSION })
}

/** Quien ya compartía antes de que existieran la rutina y la racha las recibe activadas, una sola vez (D-029 de AXIS). */
async function offerRoutine(): Promise<void> {
  const current = await readSharing()
  const next = current && withRoutineOffered(current)
  if (next) await writeSharing(next)
}

/** Con la app a la vista, cada cuánto se mira si hay algo nuevo para AXIS. */
const PUSH_CHECK_MS = 60_000

export function EcosystemProvider({ children }: { children: ReactNode }) {
  const sharing = useLiveQuery(readSharing, [], null)
  const [session, setSession] = useState<Session | null>(null)
  const [account, setAccount] = useState<EcosystemAccount>({ status: 'checking' })
  const [lastSentAt, setLastSentAt] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // Mientras se hacen las preguntas iniciales no se baja la copia de la nube: si no, al volver a la app tu perfil
  // de la nube aparecía a mitad y te sacaba de las preguntas. Solo se baja si pediste recuperarla
  // («¿Ya usas Mentax? Entrar con Google») o cuando ya has terminado.
  const hasMe = useLiveQuery(async () => !!(await db.settings.get('me')), [], false)
  const cloud = useCloudSync({ adapter: mentaxSyncAdapter, session: hasMe || isRestorePending('mentax') ? session : null, getClient: ecosystemClient })

  useEffect(() => {
    void offerRoutine().catch(() => {})
  }, [])

  useEffect(() => {
    if (!hasEcosystemSignal()) {
      setAccount({ status: 'signedOut' })
      return
    }
    let active = true
    let stop: (() => void) | undefined
    void watchEcosystemSession((next) => {
      setSession(next)
      setAccount(next ? { status: 'signedIn', email: next.user.email ?? null, userId: next.user.id } : { status: 'signedOut' })
    })
      .then((unsubscribe) => {
        if (active) stop = unsubscribe
        else unsubscribe()
      })
      .catch(() => setAccount({ status: 'signedOut' }))
    return () => {
      active = false
      stop?.()
    }
  }, [])

  const push = useCallback(async (choice: Pick<EcosystemSharing, 'metrics' | 'goalTitles'>, force: boolean) => {
    const result = await pushSnapshots(await snapshotsFor(choice), { force })
    if (result === 'sent') {
      setLastSentAt(new Date().toISOString())
      setFailed(false)
    } else if (result === 'failed') {
      setFailed(true)
    }
    return result !== 'failed'
  }, [])

  // Envío automático con sesión y consentimiento: al abrir, al volver, al salir y cada
  // minuto a la vista. `pushSnapshots` no hace la petición si nada cambió.
  const auto = session ? sharing : null
  const autoKey = auto ? `${auto.metrics.join(',')}|${auto.goalTitles}` : null
  useEffect(() => {
    if (!auto) return
    const send = () => void push(auto, false).catch(() => setFailed(true))
    send()
    document.addEventListener('visibilitychange', send)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') send()
    }, PUSH_CHECK_MS)
    return () => {
      document.removeEventListener('visibilitychange', send)
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey, push])

  // Con la sesión de AXIS, lo que comparten Axthletics y Finax (el entreno del día, los gastos) entra en el plan
  // de hoy: al abrir, al volver a la app y cada minuto a la vista (D-028 de AXIS). No depende de lo que comparte Mentax.
  const signedIn = !!session
  useEffect(() => {
    if (!signedIn) return
    const pull = () => {
      if (document.visibilityState === 'visible') void pullLinks().catch(() => {})
    }
    pull()
    document.addEventListener('visibilitychange', pull)
    const timer = window.setInterval(pull, PUSH_CHECK_MS)
    return () => {
      document.removeEventListener('visibilitychange', pull)
      window.clearInterval(timer)
    }
  }, [signedIn])

  // Navega a Google; la sesión se recoge al volver (`hasEcosystemSignal` ve el `?code=`).
  const signIn = useCallback(() => signInWithGoogle(), [])

  const restoreWithGoogle = useCallback(async () => {
    markRestorePending('mentax')
    const failure = await signInWithGoogle()
    if (failure) cloud.endRestore()
    return failure
  }, [cloud])

  const enter = useCallback(async () => {
    if (hasMe) return signInWithGoogle({ returnToProfile: false })
    markRestorePending('mentax')
    const failure = await signInWithGoogle({ returnToProfile: false })
    if (failure) cloud.endRestore()
    return failure
  }, [hasMe, cloud])

  // Si se esperaba recuperar pero al final no hay sesión (se canceló en Google), se sigue.
  const { restoring, endRestore } = cloud
  useEffect(() => {
    if (restoring && account.status === 'signedOut') endRestore()
  }, [restoring, account.status, endRestore])

  const share = useCallback(
    async (choice: Pick<EcosystemSharing, 'metrics' | 'goalTitles'>) => {
      await writeSharing({ ...choice, since: new Date().toISOString(), routineOffered: true })
      return push(choice, true).catch(() => {
        setFailed(true)
        return false
      })
    },
    [push],
  )

  const stopSharing = useCallback(async () => {
    const deleted = await deleteSharedData().catch(() => false)
    if (!deleted) return false
    await writeSharing(null)
    setLastSentAt(null)
    return true
  }, [])

  // Al cerrar sesión se olvida también el acceso (el pase del servidor y el último acceso bueno del dispositivo).
  const signOut = useCallback(async () => {
    await forgetAccess()
    await signOutOfEcosystem()
  }, [])

  const value = useMemo<EcosystemApi>(
    () => ({ account, sharing, lastSentAt, failed, signIn, enter, restoreWithGoogle, share, stopSharing, signOut, cloud }),
    [account, sharing, lastSentAt, failed, signIn, enter, restoreWithGoogle, share, stopSharing, signOut, cloud],
  )
  return <EcosystemContext.Provider value={value}>{children}</EcosystemContext.Provider>
}

export function useEcosystem(): EcosystemApi {
  const api = useContext(EcosystemContext)
  if (!api) throw new Error('useEcosystem fuera de EcosystemProvider')
  return api
}
