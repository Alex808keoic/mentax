'use client'

import { useEffect, useState } from 'react'
import { AREA_IDS, AREA_LABEL, type AreaId, type Me } from '@/lib/model'
import { clearAll, saveMe } from '@/lib/store/db'
import { deleteLegacy, downloadText, exportAll, exportLegacy, hasLegacyData } from '@/lib/store/legacy'
import { AXIS_URL } from '@/lib/ecosystem/client'
import { DEFAULT_METRICS, MENTAX_METRICS, METRIC_LABELS, type MentaxMetric } from '@/lib/ecosystem/sharing'
import { useEcosystem } from '@/components/mentax/ecosystem'
import { dayKey } from '@/lib/dates'
import { dayMonthOf } from '../format'
import { Check } from '../ui'

/** Botón que pide un segundo toque antes de hacer algo que no se puede deshacer. */
function ConfirmButton({ label, confirm, onConfirm, className = 'btn-danger', disabled }: { label: string; confirm: string; onConfirm: () => Promise<void> | void; className?: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 5000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button
      type="button"
      className={`${className} ${armed ? 'confirm' : ''}`}
      disabled={disabled}
      onClick={() => {
        if (!armed) setArmed(true)
        else {
          setArmed(false)
          void onConfirm()
        }
      }}
    >
      {armed ? confirm : label}
    </button>
  )
}

function ProfileSection({ me, notify }: { me: Me; notify: (m: string) => void }) {
  const [name, setName] = useState(me.name)
  const [age, setAge] = useState(String(me.age))
  const [wake, setWake] = useState(me.wake)
  const [sleep, setSleep] = useState(me.sleep)
  const [areas, setAreas] = useState<AreaId[]>(me.areas)
  const ageNum = Number(age)
  const valid = name.trim().length > 0 && Number.isInteger(ageNum) && ageNum >= 10 && ageNum <= 99 && areas.length > 0 && /^\d\d:\d\d$/.test(wake) && /^\d\d:\d\d$/.test(sleep)
  const changed = name.trim() !== me.name || ageNum !== me.age || wake !== me.wake || sleep !== me.sleep || areas.join() !== me.areas.join()

  const save = async () => {
    if (!valid) return
    await saveMe({ name, age: ageNum, wake, sleep, areas })
    notify('Perfil guardado')
  }

  return (
    <section className="settings-card">
      <h2>Tu perfil</h2>
      <label className="field">
        <span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Edad</span>
          <input type="number" inputMode="numeric" min={10} max={99} value={age} onChange={(e) => setAge(e.target.value)} />
        </label>
        <label className="field">
          <span>Te levantas</span>
          <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
        </label>
        <label className="field">
          <span>Te acuestas</span>
          <input type="time" value={sleep} onChange={(e) => setSleep(e.target.value)} />
        </label>
      </div>
      <div className="field">
        <span>Lo que quieres mejorar</span>
        <div className="area-chips">
          {AREA_IDS.map((a) => {
            const on = areas.includes(a)
            return (
              <button key={a} type="button" className={`chip-btn ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setAreas((list) => (on ? list.filter((x) => x !== a) : [...list, a]))}>
                {AREA_LABEL[a]}
              </button>
            )
          })}
        </div>
        {areas.length === 0 && <small className="form-error">Elige al menos una.</small>}
      </div>
      <button type="button" className="btn-primary" disabled={!valid || !changed} onClick={() => void save()}>Guardar cambios</button>
      <p className="fine">Lo directo que es Mentax contigo lo ajusta él solo según cómo te va.</p>
    </section>
  )
}

function EcosystemSection({ notify }: { notify: (m: string) => void }) {
  const eco = useEcosystem()
  const [metrics, setMetrics] = useState<MentaxMetric[]>([...(eco.sharing?.metrics ?? DEFAULT_METRICS)])
  const [goalTitles, setGoalTitles] = useState(eco.sharing?.goalTitles ?? false)
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const signedIn = eco.account.status === 'signedIn'

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const signIn = () =>
    run(async () => {
      const failure = await eco.signIn()
      if (failure) notify(`No se ha podido entrar: ${failure}`)
    })

  const share = () =>
    run(async () => {
      const ok = await eco.share({ metrics, goalTitles })
      setChoosing(false)
      notify(ok ? 'Compartiendo con AXIS' : 'Guardado. Se enviará a AXIS cuando haya conexión.')
    })

  const stop = () =>
    run(async () => {
      const ok = await eco.stopSharing()
      notify(ok ? 'Ya no compartes nada. Lo enviado se ha borrado de AXIS.' : 'No se ha podido conectar con AXIS. Inténtalo con internet.')
    })

  return (
    <section className="settings-card">
      <h2>AXIS y copia en la nube</h2>
      {eco.account.status === 'checking' && <p className="fine">Comprobando…</p>}

      {eco.account.status === 'signedOut' && (
        <>
          <p className="settings-text">Entra con tu cuenta de Google para tener una copia de Mentax en la nube (la recuperas en cualquier móvil) y, si quieres, compartir tus números con AXIS.</p>
          <button type="button" className="btn-soft" disabled={busy} onClick={() => void signIn()}>Entrar con Google</button>
        </>
      )}

      {signedIn && (
        <>
          <p className="settings-text">Has entrado{eco.account.status === 'signedIn' && eco.account.email ? ` como ${eco.account.email}` : ''}.</p>

          <div className="settings-sub">
            <b>Copia en la nube</b>
            {eco.cloud.enabled ? (
              <>
                <span className="fine">{eco.cloud.syncing ? 'Sincronizando…' : eco.cloud.failed ? 'La última vez no se pudo (sin conexión).' : eco.cloud.lastSyncAt ? `Al día · ${new Date(eco.cloud.lastSyncAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : 'Activada'}</span>
                <div className="row-actions">
                  <button type="button" className="btn-ghost" disabled={eco.cloud.syncing} onClick={() => void eco.cloud.syncNow()}>Sincronizar ahora</button>
                </div>
                <ConfirmButton
                  label="Borrar la copia de la nube"
                  confirm="¿Seguro? Toca otra vez (tus datos del móvil se quedan)"
                  onConfirm={async () => notify((await eco.cloud.removeCloudCopy()) ? 'Copia de la nube borrada' : 'No se ha podido borrar. Inténtalo con internet.')}
                />
              </>
            ) : (
              <>
                <span className="fine">Desactivada en este móvil.</span>
                <button type="button" className="btn-soft" onClick={() => void eco.cloud.enable()}>Activar la copia</button>
              </>
            )}
          </div>

          <div className="settings-sub">
            <b>Compartir con AXIS</b>
            <span className="fine">Solo números de cada semana, nunca lo que escribes ni lo que te contesta Mentax.</span>
            {eco.sharing && !choosing ? (
              <>
                <ul className="share-list">
                  {eco.sharing.metrics.map((m) => <li key={m}>{METRIC_LABELS[m]}</li>)}
                  {eco.sharing.goalTitles && <li>Nombres de tus objetivos</li>}
                </ul>
                <span className="fine">{eco.failed ? 'El último envío falló; se reintentará solo.' : eco.lastSentAt ? 'Enviado a AXIS.' : `Compartiendo desde el ${dayMonthOf(new Date(eco.sharing.since).getTime())}.`}</span>
                <div className="row-actions">
                  <button type="button" className="btn-ghost" onClick={() => setChoosing(true)}>Cambiar</button>
                  <a className="btn-ghost" href={AXIS_URL} target="_blank" rel="noreferrer">Abrir AXIS</a>
                </div>
                <ConfirmButton label="Dejar de compartir" confirm="¿Seguro? Se borra lo enviado a AXIS" disabled={busy} onConfirm={stop} />
              </>
            ) : choosing || !eco.sharing ? (
              choosing ? (
                <>
                  <div className="check-list">
                    {MENTAX_METRICS.map((m) => {
                      const on = metrics.includes(m)
                      return (
                        <button key={m} type="button" className={`check-row ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setMetrics((list) => (on ? list.filter((x) => x !== m) : [...list, m]))}>
                          <span className="box">{on && <Check />}</span>{METRIC_LABELS[m]}
                        </button>
                      )
                    })}
                    <button type="button" className={`check-row ${goalTitles ? 'on' : ''}`} aria-pressed={goalTitles} onClick={() => setGoalTitles((v) => !v)}>
                      <span className="box">{goalTitles && <Check />}</span>Nombres de tus objetivos
                    </button>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn-ghost" onClick={() => setChoosing(false)}>Cancelar</button>
                    <button type="button" className="btn-primary" disabled={busy || (metrics.length === 0 && !goalTitles)} onClick={() => void share()}>Compartir esto</button>
                  </div>
                </>
              ) : (
                <button type="button" className="btn-soft" onClick={() => setChoosing(true)}>Elegir qué compartir</button>
              )
            ) : null}
          </div>

          <button type="button" className="btn-link" onClick={() => void eco.signOut()}>Cerrar sesión</button>
        </>
      )}
    </section>
  )
}

function DataSection({ notify }: { notify: (m: string) => void }) {
  const [legacy, setLegacy] = useState<boolean | null>(null)
  const [legacySaved, setLegacySaved] = useState(false)
  useEffect(() => {
    void hasLegacyData().then(setLegacy)
  }, [])

  const download = async () => {
    downloadText(`mentax-${dayKey()}.json`, await exportAll())
    notify('Descargado')
  }
  const downloadLegacy = async () => {
    try {
      downloadText(`mentax-anterior-${dayKey()}.json`, await exportLegacy())
      setLegacySaved(true)
      notify('Copia del Mentax anterior descargada')
    } catch {
      notify('No se ha podido leer el Mentax anterior')
    }
  }
  const removeLegacy = async () => {
    await deleteLegacy()
    setLegacy(false)
    notify('Datos del Mentax anterior borrados')
  }
  const removeAll = async () => {
    await clearAll()
    try {
      Object.keys(window.localStorage).filter((k) => k.startsWith('mentax.draft.')).forEach((k) => window.localStorage.removeItem(k))
    } catch {
      // Sin almacenamiento local no hay borradores que quitar.
    }
  }

  return (
    <>
      <section className="settings-card">
        <h2>Tus datos</h2>
        <p className="settings-text">Todo se guarda en este móvil. Lo que escribes solo sale de aquí para que la IA te conteste (no se guarda en ningún servidor) o a tu copia en la nube si la activas.</p>
        <button type="button" className="btn-soft" onClick={() => void download()}>Descargar mis datos</button>
      </section>

      {legacy && (
        <section className="settings-card">
          <h2>Datos del Mentax anterior</h2>
          <p className="settings-text">En este móvil siguen los datos de la versión anterior de Mentax (tu diario, objetivos y chats). El nuevo Mentax no los usa. Descárgalos primero si quieres guardarlos.</p>
          <button type="button" className="btn-soft" onClick={() => void downloadLegacy()}>Descargar copia (JSON)</button>
          <ConfirmButton label={legacySaved ? 'Borrarlos de este móvil' : 'Borrarlos sin descargar'} confirm="¿Seguro? No se pueden recuperar. Toca otra vez" onConfirm={removeLegacy} />
        </section>
      )}

      <section className="settings-card danger-zone">
        <h2>Empezar de cero</h2>
        <p className="settings-text">Borra todo lo de Mentax de este móvil: perfil, tareas, noches, objetivos y repasos. No se puede deshacer. La copia en la nube, si la tienes, no se toca.</p>
        <ConfirmButton label="Borrar todo" confirm="¿Seguro? Toca otra vez para borrarlo todo" onConfirm={removeAll} />
      </section>
    </>
  )
}

export function SettingsScreen({ me, notify }: { me: Me; notify: (m: string) => void }) {
  return (
    <div className="settings">
      <ProfileSection me={me} notify={notify} />
      <EcosystemSection notify={notify} />
      <DataSection notify={notify} />
      <p className="fine center">Mentax · tus datos son tuyos</p>
    </div>
  )
}
