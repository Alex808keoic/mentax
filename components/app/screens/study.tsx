'use client'

import { useState } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import { parseDayKey } from '@/lib/dates'
import { ASK_HOUR, daysUntil, doneToday, isSchoolDay, STUDY_KIND_LABEL, STUDY_REGIONS, studyGroups, whenText, type StudyItem, type StudyKind } from '@/lib/plan/study'
import { setStudyAsk, setStudyRegion, toggleStudyItem } from '@/lib/store/db'
import { StudyAsk } from '../study-sheet'
import type { AppData } from '../data'
import { StudySheet } from '../study-sheet'
import { AppHeader, AvatarButton, Check, Section, tick, type Tab } from '../ui'

const WD = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']

/** La fecha como en un calendario: «JUE 18». En rojo si es ya (hoy o mañana). */
function DateBadge({ due, today, muted = false }: { due: string; today: string; muted?: boolean }) {
  const d = parseDayKey(due)
  const n = daysUntil(due, today)
  return (
    <span className={`study-date-badge ${!muted && n <= 1 && n >= 0 ? 'soon' : ''} ${muted || n < 0 ? 'past' : ''}`} aria-hidden>
      <small>{WD[d.getDay()]}</small>
      <b>{d.getDate()}</b>
    </span>
  )
}

function countdown(due: string, today: string): string {
  const n = daysUntil(due, today)
  if (n === 0) return 'Es hoy'
  if (n === 1) return 'Es mañana'
  return `En ${n} días`
}

export function StudyScreen({ data, notify, go }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void }) {
  const { me, today } = data
  const study = data.study ?? { items: [] }
  const [sheet, setSheet] = useState<{ item?: StudyItem; kind?: StudyKind } | null>(null)
  const [asking, setAsking] = useState(false)
  /** Hoy Mentax no preguntará (fin de semana, festivo o vacaciones), pero puede que sí tengas clase. */
  const noClass = !isSchoolDay(today, me?.occupation, study.region)
  const { exams, tasks, past } = studyGroups(study, today)
  const next = exams[0]
  const empty = !exams.length && !tasks.length && !past.length

  const toggle = (item: StudyItem) => {
    if (!doneToday(item, today)) tick()
    void toggleStudyItem(item.id, today)
  }

  return (
    <div className="screen study">
      <AppHeader right={<AvatarButton name={me?.name ?? ''} onClick={() => go('me')} />} />
      <div className="title-row">
        <h1 className="page-title">Estudios</h1>
        <button type="button" className="round-btn brand" onClick={() => setSheet({})} aria-label="Apuntar deberes o un examen">
          <Plus size={22} strokeWidth={2.4} aria-hidden />
        </button>
      </div>

      {empty ? (
        <div className="empty study-empty">
          <span className="study-ask-icon" aria-hidden><BookOpen size={26} strokeWidth={2} /></span>
          <b>Todo lo de clase, en un sitio</b>
          <p>Apunta deberes, exámenes y trabajos. Te los pongo en tu rutina hasta que estén hechos, y los exámenes, para repasar cada día.</p>
          <div className="study-empty-actions">
            <button type="button" className="btn-secondary" onClick={() => setSheet({ kind: 'homework' })}>Deberes</button>
            <button type="button" className="btn-secondary" onClick={() => setSheet({ kind: 'exam' })}>Examen</button>
            <button type="button" className="btn-secondary" onClick={() => setSheet({ kind: 'project' })}>Trabajo</button>
          </div>
        </div>
      ) : (
        <div className="today-stats study-stats">
          <div className="today-stat">
            <div>
              <b>{tasks.length}</b>
              <span>{tasks.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}</span>
            </div>
          </div>
          <div className="today-stat">
            <div>
              <b>{next ? countdown(next.due, today) : 'Ninguno'}</b>
              <span>{next ? `examen de ${next.subject}` : 'examen a la vista'}</span>
            </div>
          </div>
        </div>
      )}

      {(noClass || study.noAsk || new Date().getHours() < ASK_HOUR) && study.askedOn !== today && (
        <div className="list">
          <button type="button" className="row accent" onClick={() => setAsking(true)}>
            <span className="row-main">
              <span className="row-title">Hoy tengo clase</span>
              <span className="row-sub">{noClass ? 'Para Mentax hoy no hay clase. Si sí la has tenido, apunta los deberes aquí.' : 'Apunta ya los deberes de hoy, sin esperar a las 15:00.'}</span>
            </span>
          </button>
        </div>
      )}

      {exams.length > 0 && (
        <Section title="Exámenes" meta={`${exams.length}`}>
          <div className="list">
            {exams.map((e) => {
              const studied = doneToday(e, today)
              const n = e.studied?.length ?? 0
              return (
                <div key={e.id} className="row study-row">
                  <DateBadge due={e.due} today={today} />
                  <button type="button" className="task-body" onClick={() => setSheet({ item: e })}>
                    <span className="row-main">
                      <span className="row-title">{e.subject}</span>
                      <span className="row-sub">{[countdown(e.due, today), e.note, n ? `repasado ${n} ${n === 1 ? 'día' : 'días'}` : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                  <button type="button" className={`study-studied ${studied ? 'on' : ''}`} aria-pressed={studied} onClick={() => toggle(e)}>
                    {studied ? <><Check size={12} color="currentColor" /> Repasado</> : 'Repasé hoy'}
                  </button>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {tasks.length > 0 && (
        <Section title="Deberes y trabajos" meta={`${tasks.length}`}>
          <div className="list with-lead">
            {tasks.map((t) => (
              <div key={t.id} className="row task">
                <button type="button" className="task-check" aria-label={`Marcar «${t.subject}» como hecho`} onClick={() => toggle(t)}>
                  <span className="box" />
                </button>
                <button type="button" className="task-body" onClick={() => setSheet({ item: t })}>
                  <span className="row-main">
                    <span className="row-title">{t.subject}{t.kind === 'project' ? ' · trabajo' : ''}</span>
                    <span className={`row-sub ${daysUntil(t.due, today) <= 1 ? 'accent' : ''}`}>{[t.note, `${t.kind === 'project' ? 'Entrega' : 'Para'} ${whenText(t.due, today)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}

      {past.length > 0 && (
        <Section title="Últimos 30 días">
          <div className="list">
            {past.map((p) => {
              const missed = p.kind !== 'exam' && !p.doneOn
              const sub =
                p.kind === 'exam'
                  ? p.grade !== undefined
                    ? `Examen · nota: ${String(p.grade).replace('.', ',')}`
                    : 'Examen · toca para apuntar la nota'
                  : missed
                    ? `${STUDY_KIND_LABEL[p.kind]} · se pasó la fecha`
                    : `${STUDY_KIND_LABEL[p.kind]} · hecho`
              return (
                <button key={p.id} type="button" className={`row study-row past ${missed ? 'missed' : ''}`} onClick={() => setSheet({ item: p })}>
                  <DateBadge due={p.due} today={today} muted />
                  <span className="row-main">
                    <span className="row-title">{p.subject}{p.note ? `: ${p.note}` : ''}</span>
                    <span className="row-sub">{sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </Section>
      )}

      <Section foot="Pregunta entre semana, los días de clase. Si Mentax se equivoca con un festivo, en la pregunta toca «Hoy no he tenido clase», o aquí arriba «Hoy tengo clase».">
        <div className="list">
          <button type="button" className="row" role="switch" aria-checked={!study.noAsk} onClick={() => void setStudyAsk(!!study.noAsk)}>
            <span className="row-main">
              <span className="row-title">Preguntarme a las 15:00</span>
              <span className="row-sub">«¿Tienes deberes o exámenes?»</span>
            </span>
            <span className={`switch ${study.noAsk ? '' : 'on'}`} aria-hidden><span /></span>
          </button>
          <div className="row study-region">
            <span className="row-main">
              <span className="row-title">Festivos de</span>
            </span>
            <div className="seg" role="radiogroup" aria-label="Festivos de">
              {STUDY_REGIONS.map((r) => (
                <button key={r.id} type="button" role="radio" className={(study.region ?? 'es') === r.id ? 'on' : ''} aria-checked={(study.region ?? 'es') === r.id} onClick={() => void setStudyRegion(r.id)}>{r.label}</button>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {asking && <StudyAsk study={study} occupation={me?.occupation} today={today} onClose={() => setAsking(false)} notify={notify} />}
      {sheet && <StudySheet key={sheet.item?.id ?? sheet.kind ?? 'new'} item={sheet.item} startKind={sheet.kind} study={study} occupation={me?.occupation} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
