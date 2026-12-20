'use client'

import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_REGION, isStudent, regionOf, STUDY_REGIONS, type StudyState } from '@/lib/plan/study'
import { db, setStudyRegion } from '@/lib/store/db'
import { Chips, Choice } from '../choices'
import { AREA_QUESTIONS, keepAreas, MAX_AREAS, type AreaAnswers } from '@/lib/plan/area-questions'
import { BARRIERS, DAILY_MINUTES, ENERGIES, hasAbout, MOTIVATORS, OCCUPATIONS, STRENGTHS, STRUGGLES } from '@/lib/plan/profile'
import { useEffect, useRef, useState } from 'react'
import { Cloud, Download, History, Sparkles, Trash2, Upload, UserRound } from 'lucide-react'
import { AREA_IDS, AREA_LABEL, type AreaId, type Me } from '@/lib/model'
import { clearAll, saveMe } from '@/lib/store/db'
import { deleteLegacy, downloadText, exportAll, exportLegacy, hasLegacyData, restoreBackup } from '@/lib/store/legacy'
import { parseBackup, type ParsedBackup } from '@/lib/store/backup'
import { AXIS_URL } from '@/lib/ecosystem/client'
import { DEFAULT_METRICS, MENTAX_METRICS, METRIC_LABELS, type MentaxMetric } from '@/lib/ecosystem/sharing'
import { useEcosystem } from '@/components/mentax/ecosystem'
import { useBackLayer } from '@/lib/navigation/use-back'
import { dayKey } from '@/lib/dates'
import { DEFAULT_THEME, readTheme, setTheme, THEME_LABEL, THEMES, type Theme } from '@/lib/theme'
import { dayMonthOf } from '../format'
import { Check, Chevron, HelpLink, Layer, Section } from '../ui'
import { LegalLinks } from '@/components/legal/legal-page'

export type SettingsView = 'root' | 'profile' | 'about' | 'cloud' | 'legacy'
type View = SettingsView
const VIEW_TITLE: Record<View, string> = { root: 'Ajustes', profile: 'Perfil', about: 'Sobre ti', cloud: 'AXIS y copia en la nube', legacy: 'Mentax anterior' }
const ICON = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const

/** Pide un segundo toque antes de algo que no se puede deshacer. Se desarma solo a los 5 s. */
function useConfirm() {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 5000)
    return () => clearTimeout(t)
  }, [armed])
  return { armed, press: (run: () => void) => (armed ? (setArmed(false), run()) : setArmed(true)) }
}

/** Fila roja de una lista que pide confirmación. */
function DangerRow({ label, confirm, onConfirm, disabled }: { label: string; confirm: string; onConfirm: () => Promise<unknown> | void; disabled?: boolean }) {
  const { armed, press } = useConfirm()
  return (
    <button type="button" className={`row danger ${armed ? 'confirm' : ''}`} disabled={disabled} onClick={() => press(() => void onConfirm())}>
      <span className="row-main"><span className="row-title">{armed ? confirm : label}</span></span>
    </button>
  )
}

function ProfileView({ me, notify, done }: { me: Me; notify: (m: string) => void; done: () => void }) {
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
    await saveMe({ name, age: ageNum, wake, sleep, areas, areaAnswers: keepAreas(me.areaAnswers, areas) })
    notify('Perfil guardado')
    done()
  }

  return (
    <>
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
        <div className="chips">
          {AREA_IDS.map((a) => {
            const on = areas.includes(a)
            return (
              <button key={a} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={!on && areas.length >= MAX_AREAS} onClick={() => setAreas((list) => (on ? list.filter((x) => x !== a) : [...list, a]))}>
                {AREA_LABEL[a]}
              </button>
            )
          })}
        </div>
        {areas.length === 0 ? <small className="form-error">Elige al menos una.</small> : <small className="field-hint">Hasta {MAX_AREAS}, las más importantes. Lo de cada una lo cuentas en «Sobre ti».</small>}
      </div>
      {changed && <button type="button" className="btn-primary" disabled={!valid} onClick={() => void save()}>Guardar cambios</button>}
    </>
  )
}

/** Las respuestas de las preguntas iniciales, para cambiarlas (o contestarlas, si empezaste antes de que existieran). */
function AboutView({ me, notify, done }: { me: Me; notify: (m: string) => void; done: () => void }) {
  const [occupation, setOccupation] = useState(me.occupation)
  const [energy, setEnergy] = useState(me.energy)
  const [dailyMinutes, setDailyMinutes] = useState(me.dailyMinutes)
  const [struggles, setStruggles] = useState<string[]>(me.struggles ?? [])
  const [barriers, setBarriers] = useState<string[]>(me.barriers ?? [])
  const [motivators, setMotivators] = useState<string[]>(me.motivators ?? [])
  const [strengths, setStrengths] = useState<string[]>(me.strengths ?? [])
  const [about, setAbout] = useState(me.about ?? '')
  const [areaAnswers, setAreaAnswers] = useState<AreaAnswers>(me.areaAnswers ?? {})
  const answerOf = (a: AreaId, q: string) => areaAnswers[a]?.[q] ?? []
  const setAnswer = (a: AreaId, q: string, v: string[]) => setAreaAnswers((all) => ({ ...all, [a]: { ...all[a], [q]: v } }))
  const draft = { occupation, energy, dailyMinutes, struggles, barriers, motivators, strengths, about: about.trim(), areaAnswers: keepAreas(areaAnswers, me.areas) }
  const before = { occupation: me.occupation, energy: me.energy, dailyMinutes: me.dailyMinutes, struggles: me.struggles ?? [], barriers: me.barriers ?? [], motivators: me.motivators ?? [], strengths: me.strengths ?? [], about: me.about ?? '', areaAnswers: keepAreas(me.areaAnswers, me.areas) }
  const changed = JSON.stringify(draft) !== JSON.stringify(before)

  const save = async () => {
    await saveMe({ ...me, ...draft })
    notify('Guardado. Mentax lo tendrá en cuenta.')
    done()
  }

  return (
    <div className="about-view">
      <p className="lead">Lo que Mentax sabe de ti para prepararte el plan y hablarte como te ayuda. Cámbialo cuando quieras.</p>
      <h3>¿A qué te dedicas?</h3>
      <Choice options={OCCUPATIONS} value={occupation} onPick={setOccupation} />
      <h3>¿Cuándo tienes más energía?</h3>
      <Choice options={ENERGIES} value={energy} onPick={setEnergy} />
      <h3>¿Cuánto tiempo al día para tu rutina?</h3>
      <Choice options={DAILY_MINUTES} value={dailyMinutes} onPick={setDailyMinutes} />
      <h3>¿Qué te está costando más ahora?</h3>
      <Chips options={STRUGGLES} value={struggles} onChange={setStruggles} max={3} />
      <h3>¿Qué te ha hecho dejar rutinas otras veces?</h3>
      <Chips options={BARRIERS} value={barriers} onChange={setBarriers} max={3} />
      <h3>¿Qué te mueve a seguir?</h3>
      <Chips options={MOTIVATORS} value={motivators} onChange={setMotivators} max={3} />
      <h3>¿En qué eres bueno?</h3>
      <Chips options={STRENGTHS} value={strengths} onChange={setStrengths} max={4} />
      {me.areas.map((a) => (
        <div key={a} className="about-area">
          <p className="kicker">{AREA_LABEL[a]}</p>
          {AREA_QUESTIONS[a].questions.map((q) => (
            <div key={q.id} className="onb-area-q">
              <h3>{q.title}</h3>
                {q.sub && <p className="onb-q-sub">{q.sub}</p>}
              {q.kind === 'single' ? (
                <Choice options={q.options} value={answerOf(a, q.id)[0]} onPick={(v) => setAnswer(a, q.id, [v])} />
              ) : (
                <Chips options={q.options} value={answerOf(a, q.id)} onChange={(v) => setAnswer(a, q.id, v)} max={q.max ?? 3} />
              )}
            </div>
          ))}
        </div>
      ))}
      <h3>Algo más sobre ti</h3>
      <textarea className="onb-input onb-textarea" aria-label="Algo más sobre ti" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Algo que te importe, algo que estés pasando…" maxLength={600} rows={4} />
      {changed && (
        <div className="layer-foot">
          <button type="button" className="btn-primary" onClick={() => void save()}>Guardar</button>
        </div>
      )}
    </div>
  )
}

function CloudView({ notify }: { notify: (m: string) => void }) {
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

  if (eco.account.status === 'checking') return <p className="fine center">Comprobando…</p>

  if (!signedIn) {
    return (
      <Section foot="Con tu cuenta de Google tienes una copia de Mentax en la nube (la recuperas en cualquier móvil) y, si quieres, compartes tus números con AXIS. Con la misma cuenta en Axthletics y Finax, tu entreno del día y apuntar tus gastos salen en Hoy y se marcan solos.">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void signIn()}>Entrar con Google</button>
      </Section>
    )
  }

  const cloudState = eco.cloud.syncing ? 'Sincronizando…' : eco.cloud.failed ? 'Sin conexión la última vez' : eco.cloud.lastSyncAt ? `Al día · ${new Date(eco.cloud.lastSyncAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : 'Activada'

  return (
    <>
      <Section title="Cuenta">
        <div className="list">
          <div className="row"><span className="row-main"><span className="row-title">{eco.account.status === 'signedIn' && eco.account.email ? eco.account.email : 'Has entrado'}</span></span></div>
          <button type="button" className="row" onClick={() => void eco.signOut()}><span className="row-main"><span className="row-title" style={{ color: 'var(--brand-strong)' }}>Cerrar sesión</span></span></button>
        </div>
      </Section>

      <Section title="Copia en la nube" foot={eco.cloud.enabled ? 'Si borras la copia, tus datos del móvil se quedan.' : 'Desactivada en este móvil.'}>
        <div className="list">
          {eco.cloud.enabled ? (
            <>
              <button type="button" className="row" disabled={eco.cloud.syncing} onClick={() => void eco.cloud.syncNow()}>
                <span className="row-main"><span className="row-title">Sincronizar ahora</span></span>
                <span className="row-trail">{cloudState}</span>
              </button>
              <DangerRow label="Borrar la copia de la nube" confirm="Toca otra vez para borrarla" onConfirm={async () => notify((await eco.cloud.removeCloudCopy()) ? 'Copia de la nube borrada' : 'No se ha podido borrar. Inténtalo con internet.')} />
            </>
          ) : (
            <button type="button" className="row accent" onClick={() => void eco.cloud.enable()}><span className="row-main"><span className="row-title">Activar la copia</span></span></button>
          )}
        </div>
      </Section>

      <Section title="Compartir con AXIS" foot="Solo números de cada semana, nunca lo que escribes ni lo que te contesta Mentax.">
        {choosing ? (
          <>
            <div className="list with-lead">
              {MENTAX_METRICS.map((m) => {
                const on = metrics.includes(m)
                return (
                  <button key={m} type="button" className="row" aria-pressed={on} onClick={() => setMetrics((list) => (on ? list.filter((x) => x !== m) : [...list, m]))}>
                    <span className={`box ${on ? 'on' : ''}`}>{on && <Check />}</span>
                    <span className="row-main"><span className="row-title">{METRIC_LABELS[m]}</span></span>
                  </button>
                )
              })}
              <button type="button" className="row" aria-pressed={goalTitles} onClick={() => setGoalTitles((v) => !v)}>
                <span className={`box ${goalTitles ? 'on' : ''}`}>{goalTitles && <Check />}</span>
                <span className="row-main"><span className="row-title">Nombres de tus objetivos</span></span>
              </button>
            </div>
            <div className="row-actions">
              <button type="button" className="btn-secondary" onClick={() => setChoosing(false)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={busy || (metrics.length === 0 && !goalTitles)} onClick={() => void share()}>Compartir</button>
            </div>
          </>
        ) : eco.sharing ? (
          <div className="list">
            {eco.sharing.metrics.map((m) => <div key={m} className="row"><span className="row-main"><span className="row-title">{METRIC_LABELS[m]}</span></span></div>)}
            {eco.sharing.goalTitles && <div className="row"><span className="row-main"><span className="row-title">Nombres de tus objetivos</span></span></div>}
            <div className="row"><span className="row-main"><span className="row-sub">{eco.failed ? 'El último envío falló; se reintentará solo.' : eco.lastSentAt ? 'Enviado a AXIS.' : `Compartiendo desde el ${dayMonthOf(new Date(eco.sharing.since).getTime())}.`}</span></span></div>
            <button type="button" className="row" onClick={() => setChoosing(true)}><span className="row-main"><span className="row-title">Cambiar lo que compartes</span></span><Chevron /></button>
            <a className="row" href={AXIS_URL} target="_blank" rel="noreferrer"><span className="row-main"><span className="row-title">Abrir AXIS</span></span><Chevron /></a>
            <DangerRow label="Dejar de compartir" confirm="Toca otra vez: se borra lo enviado" disabled={busy} onConfirm={stop} />
          </div>
        ) : (
          <div className="list">
            <button type="button" className="row accent" onClick={() => setChoosing(true)}><span className="row-main"><span className="row-title">Elegir qué compartir</span></span><Chevron /></button>
          </div>
        )}
      </Section>
    </>
  )
}

function LegacyView({ notify, gone }: { notify: (m: string) => void; gone: () => void }) {
  const [saved, setSaved] = useState(false)
  const download = async () => {
    try {
      downloadText(`mentax-anterior-${dayKey()}.json`, await exportLegacy())
      setSaved(true)
      notify('Copia del Mentax anterior descargada')
    } catch {
      notify('No se ha podido leer el Mentax anterior')
    }
  }
  return (
    <Section foot="En este móvil siguen los datos de la versión anterior de Mentax (tu diario, objetivos y chats). El nuevo Mentax no los usa: descárgalos si quieres guardarlos.">
      <div className="list">
        <button type="button" className="row" onClick={() => void download()}><span className="row-main"><span className="row-title">Descargar copia (JSON)</span></span></button>
        <DangerRow
          label={saved ? 'Borrarlos de este móvil' : 'Borrarlos sin descargar'}
          confirm="Toca otra vez: no se pueden recuperar"
          onConfirm={async () => {
            await deleteLegacy()
            notify('Datos del Mentax anterior borrados')
            gone()
          }}
        />
      </div>
    </Section>
  )
}

/** Los festivos de los días de clase (para la pregunta de los deberes). Por defecto, Barcelona. */
function StudyRegionSection() {
  const region = useLiveQuery(async () => regionOf((await db.settings.get('study'))?.value as StudyState | undefined), [], DEFAULT_REGION)
  return (
    <Section title="Estudios" foot="Los festivos de tus días de clase: esos días Mentax no te pregunta por los deberes.">
      <div className="seg" role="radiogroup" aria-label="Festivos de">
        {STUDY_REGIONS.map((r) => (
          <button key={r.id} type="button" role="radio" className={region === r.id ? 'on' : ''} aria-checked={region === r.id} onClick={() => void setStudyRegion(r.id)}>{r.label}</button>
        ))}
      </div>
    </Section>
  )
}

export function SettingsScreen({ me, notify, onClose, initialView = 'root' }: { me: Me; notify: (m: string) => void; onClose: () => void; initialView?: SettingsView }) {
  const [view, setView] = useState<View>(initialView)
  const [legacy, setLegacy] = useState(false)
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME)
  const eco = useEcosystem()
  useEffect(() => {
    void hasLegacyData().then(setLegacy)
    setThemeState(readTheme())
  }, [])
  const pickTheme = (t: Theme) => {
    setThemeState(t)
    setTheme(t)
  }
  const toRoot = () => setView('root')
  useBackLayer(view !== 'root', toRoot)
  // Que diga la verdad: con la copia en la nube, lo que escribes también se guarda en tu cuenta.
  const inCloud = eco.account.status === 'signedIn' && eco.cloud.enabled
  const dataFoot = `${inCloud ? 'Se guarda en este móvil y en tu copia en la nube (tu cuenta de Google, servidor en la UE).' : 'Se guarda solo en este móvil.'} Para contestarte, lo que escribes se envía al servicio de IA; a AXIS solo van números, nunca tus textos.`

  const download = async () => {
    downloadText(`mentax-${dayKey()}.json`, await exportAll())
    notify('Descargado')
  }
  const removeAll = async () => {
    // Se cierra la sesión: si no, la copia de la nube volvía a bajar sola y te sacaba de las preguntas iniciales.
    // La copia se queda en tu cuenta; se recupera con «¿Ya usas Mentax? Entrar con Google».
    if (eco.account.status === 'signedIn') await eco.signOut().catch(() => {})
    await clearAll()
    try {
      Object.keys(window.localStorage).filter((k) => k.startsWith('mentax.draft.')).forEach((k) => window.localStorage.removeItem(k))
    } catch {
      // Sin almacenamiento local no hay borradores que quitar.
    }
  }

  const accountValue = eco.account.status === 'signedIn' ? (eco.sharing ? 'Compartiendo' : 'Conectado') : 'Sin entrar'

  return (
    <Layer title={VIEW_TITLE[view]} onClose={view === 'root' ? onClose : toRoot}>
      <div className="settings" key={view}>
        {view === 'root' && (
          <>
            <Section title="Tú">
              <div className="list with-lead">
                <button type="button" className="row" onClick={() => setView('profile')}>
                  <span className="row-lead"><UserRound {...ICON} /></span>
                  <span className="row-main"><span className="row-title">Perfil</span><span className="row-sub">{me.name} · {me.age} años · {me.wake}–{me.sleep}</span></span>
                  <Chevron />
                </button>
                <button type="button" className="row" onClick={() => setView('about')}>
                  <span className="row-lead"><Sparkles {...ICON} /></span>
                  <span className="row-main"><span className="row-title">Sobre ti</span><span className="row-sub">{hasAbout(me) ? 'Lo que te cuesta y lo que te mueve' : 'Cuéntale más a Mentax · 1 minuto'}</span></span>
                  <Chevron />
                </button>
                <button type="button" className="row" onClick={() => setView('cloud')}>
                  <span className="row-lead"><Cloud {...ICON} /></span>
                  <span className="row-main"><span className="row-title">AXIS y copia en la nube</span></span>
                  <span className="row-trail">{accountValue}</span>
                  <Chevron />
                </button>
              </div>
            </Section>

            {isStudent(me.occupation) && <StudyRegionSection />}

            <Section title="Ayuda">
              <HelpLink minor={me.age < 18} />
            </Section>

            <Section title="Apariencia" foot={theme === 'auto' ? 'Clara u oscura según tengas el móvil.' : theme === 'light' ? 'Siempre en blanco.' : 'Siempre en oscuro.'}>
              <div className="seg" role="radiogroup" aria-label="Apariencia">
                {THEMES.map((t) => (
                  <button key={t} type="button" role="radio" className={theme === t ? 'on' : ''} aria-checked={theme === t} onClick={() => pickTheme(t)}>{THEME_LABEL[t]}</button>
                ))}
              </div>
            </Section>

            <Section title="Tus datos" foot={dataFoot}>
              <div className="list with-lead">
                <button type="button" className="row" onClick={() => void download()}>
                  <span className="row-lead"><Download {...ICON} /></span>
                  <span className="row-main"><span className="row-title">Descargar mis datos</span></span>
                </button>
                <RestoreRows notify={notify} inCloud={inCloud} />
                {legacy && (
                  <button type="button" className="row" onClick={() => setView('legacy')}>
                    <span className="row-lead"><History {...ICON} /></span>
                    <span className="row-main"><span className="row-title">Datos del Mentax anterior</span></span>
                    <Chevron />
                  </button>
                )}
              </div>
            </Section>

            <Section foot="Borra perfil, tareas, noches, objetivos y repasos de este móvil. No se puede deshacer. Si has entrado con Google, se cierra la sesión; tu copia en la nube no se toca y la puedes recuperar al empezar con «¿Ya usas Mentax?».">
              <div className="list with-lead">
                <DeleteAllRow onConfirm={removeAll} />
              </div>
            </Section>

            <LegalLinks />
          </>
        )}
        {view === 'profile' && <ProfileView me={me} notify={notify} done={toRoot} />}
        {view === 'about' && <AboutView me={me} notify={notify} done={initialView === 'about' ? onClose : toRoot} />}
        {view === 'cloud' && <CloudView notify={notify} />}
        {view === 'legacy' && <LegacyView notify={notify} gone={() => { setLegacy(false); toRoot() }} />}
      </div>
    </Layer>
  )
}

/** Recuperar una copia descargada antes (auditoría 2026-12, U-1). Se lee y valida; reemplaza solo tras confirmar. */
function RestoreRows({ notify, inCloud }: { notify: (m: string) => void; inCloud: boolean }) {
  const [parsed, setParsed] = useState<ParsedBackup | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pick = async (file: File | undefined) => {
    if (!file) return
    const result = parseBackup(await file.text().catch(() => ''))
    if (input.current) input.current.value = ''
    if ('error' in result) {
      setParsed(null)
      notify(result.error)
    } else setParsed(result)
  }
  return (
    <>
      <button type="button" className="row" onClick={() => input.current?.click()}>
        <span className="row-lead"><Upload {...ICON} /></span>
        <span className="row-main"><span className="row-title">Recuperar desde una copia</span><span className="row-sub">{parsed ? `${parsed.nights} noches y ${parsed.objectives} objetivos${parsed.skipped ? ` (${parsed.skipped} registros dañados se quedan fuera)` : ''}` : 'Un archivo de «Descargar mis datos»'}</span></span>
      </button>
      <input ref={input} type="file" accept="application/json,.json" hidden aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {parsed && (
        <DangerRow
          label={`Reemplazar lo de este móvil por la copia${inCloud ? ' (también en la nube)' : ''}`}
          confirm="Toca otra vez: se reemplaza lo de este móvil"
          onConfirm={async () => {
            try {
              await restoreBackup(parsed)
              setParsed(null)
              notify('Copia recuperada')
            } catch {
              notify('No se ha podido recuperar. No se ha cambiado nada.')
            }
          }}
        />
      )}
    </>
  )
}

function DeleteAllRow({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const { armed, press } = useConfirm()
  return (
    <button type="button" className={`row danger ${armed ? 'confirm' : ''}`} onClick={() => press(() => void onConfirm())}>
      <span className="row-lead" style={{ color: 'var(--danger)' }}><Trash2 {...ICON} /></span>
      <span className="row-main"><span className="row-title">{armed ? 'Toca otra vez para borrarlo todo' : 'Borrar todo'}</span></span>
    </button>
  )
}
