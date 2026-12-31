'use client'

import { useState, type CSSProperties } from 'react'
import { BookOpen, Plus } from 'lucide-react'
import { parseDayKey } from '@/lib/dates'
import { askTimeOf, colorOf, isAskTime, daysUntil, doneToday, isSchoolDay, regionOf, STUDY_KIND_LABEL, studyGroups, subjectsOf, whenText, type StudyItem, type StudyKind, type StudySubject } from '@/lib/plan/study'
import { setStudyAsk, setStudyAskTime, toggleStudyItem } from '@/lib/store/db'
import { StudyAsk, SubjectSheet } from '../study-sheet'
import type { AppData } from '../data'
import { StudySheet } from '../study-sheet'
import { ExamSheet } from '../exam-sheet'
import { PlayButton } from '../box-sheet'
import { examNow, examNowText } from '@/lib/plan/exam-boxes'
import { studyTarget } from '@/lib/plan/timebox'
import type { BoxTarget } from '@/lib/model'
import { AppHeader, Check, Section, tick, type Tab } from '../ui'

const WD = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']

/** La fecha como en un calendario: «JUE 18». En rojo si es ya (hoy o mañana). */
function DateBadge({ due, today, color, muted = false }: { due: string; today: string; color: string; muted?: boolean }) {
  const d = parseDayKey(due)
  const n = daysUntil(due, today)
  return (
    <span className={`study-date-badge ${!muted && n <= 1 && n >= 0 ? 'soon' : ''} ${muted || n < 0 ? 'past' : ''}`} style={{ '--c': color } as CSSProperties} aria-hidden>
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

export function StudyScreen({ data, notify, openBox }: { data: AppData; notify: (m: string) => void; go: (tab: Tab) => void; openBox: (target: BoxTarget) => void }) {
  const { me, today } = data
  const study = data.study ?? { items: [] }
  const [sheet, setSheet] = useState<{ item?: StudyItem; kind?: StudyKind } | null>(null)
  const [asking, setAsking] = useState(false)
  const [spreading, setSpreading] = useState<string | null>(null)
  const toSpread = spreading ? study.items.find((i) => i.id === spreading) : undefined
  const play = (item: StudyItem) => {
    const target = studyTarget(item, today, study)
    return target && data.activeBox?.refId !== item.id ? <PlayButton title={target.title} onClick={() => openBox(target)} /> : null
  }
  const [subjectSheet, setSubjectSheet] = useState<{ subject?: StudySubject } | null>(null)
  const subjects = subjectsOf(study)
  const dot = (subject: string) => <span className="subj-dot" style={{ '--c': colorOf(study, subject) } as CSSProperties} aria-hidden />
  /** Hoy Mentax no preguntará (fin de semana, festivo o vacaciones), pero puede que sí tengas clase. */
  const noClass = !isSchoolDay(today, me?.occupation, regionOf(study))
  const { exams, tasks, past } = studyGroups(study, today)
  const next = exams[0]
  const askTime = askTimeOf(study)
  const empty = !exams.length && !tasks.length && !past.length

  const toggle = (item: StudyItem) => {
    if (!doneToday(item, today)) tick()
    void toggleStudyItem(item.id, today)
  }

  return (
    <div className="screen study">
      <AppHeader />
      <div className="title-row">
        <h1 className="page-title">Estudios</h1>
        <button type="button" className="round-btn brand" onClick={() => setSheet({})} aria-label="Apuntar deberes o un examen">
          <Plus size={22} strokeWidth={2.4} aria-hidden />
        </button>
      </div>

      <div className="desk-group desk-col">
      {empty ? (
        <div className="empty study-empty">
          <span className="study-ask-icon" aria-hidden><BookOpen size={26} strokeWidth={2} /></span>
          <b>Todo lo de clase, en un sitio</b>
          <p>Apunta deberes, exámenes y trabajos. Te los pongo en Hoy hasta que estén hechos, y los exámenes, para repasar cada día. No cuentan en el % de tu rutina.</p>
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

      {(noClass || study.noAsk || !isAskTime(study)) && study.askedOn !== today && (
        <div className="list">
          <button type="button" className="row accent" onClick={() => setAsking(true)}>
            <span className="row-main">
              <span className="row-title">Hoy tengo clase</span>
              <span className="row-sub">{noClass ? 'Para Mentax hoy no hay clase. Si sí la has tenido, apunta los deberes aquí.' : `Apunta ya los deberes de hoy, sin esperar a las ${askTime}.`}</span>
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
              const spread = examNow(e, data.boxes, today)
              return (
                <div key={e.id} className="exam-block">
                <div className="row study-row">
                  <DateBadge due={e.due} today={today} color={colorOf(study, e.subject)} />
                  <button type="button" className="task-body" onClick={() => setSheet({ item: e })}>
                    <span className="row-main">
                      <span className="row-title">{dot(e.subject)}{e.subject}</span>
                      <span className="row-sub">{[countdown(e.due, today), e.note, n ? `repasado ${n} ${n === 1 ? 'día' : 'días'}` : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                  <button type="button" className={`study-studied ${studied ? 'on' : ''}`} aria-pressed={studied} onClick={() => toggle(e)}>
                    {studied ? <><Check size={12} color="currentColor" /> Repasado</> : 'Repasé hoy'}
                  </button>
                </div>
                {e.due > today && (
                  <div className="exam-spread">
                    <button type="button" className="btn-link small" onClick={() => setSpreading(e.id)}>{spread ? examNowText(spread, today) : 'Repartir el repaso en varios días'}</button>
                    {play(e)}
                  </div>
                )}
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
                    <span className="row-title">{dot(t.subject)}{t.subject}{t.kind === 'project' ? ' · trabajo' : ''}</span>
                    <span className={`row-sub ${daysUntil(t.due, today) <= 1 ? 'accent' : ''}`}>{[t.note, `${t.kind === 'project' ? 'Entrega' : 'Para'} ${whenText(t.due, today)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
                {play(t)}
              </div>
            ))}
          </div>
        </Section>
      )}

      </div>

      <div className="desk-group desk-col">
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
                  <DateBadge due={p.due} today={today} color={colorOf(study, p.subject)} muted />
                  <span className="row-main">
                    <span className="row-title">{dot(p.subject)}{p.subject}{p.note ? `: ${p.note}` : ''}</span>
                    <span className="row-sub">{sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </Section>
      )}

      <Section title="Tus asignaturas" foot={subjects.length ? 'Toca una para cambiarle el nombre o el color.' : 'Añádelas una vez y luego solo tendrás que tocarlas al apuntar.'}>
        <div className="chips study-subjects">
          {subjects.map((s) => (
            <button key={s.name} type="button" className="subj-chip" style={{ '--c': s.color } as CSSProperties} onClick={() => setSubjectSheet({ subject: s })}>
              <span className="subj-dot" aria-hidden />{s.name}
            </button>
          ))}
          <button type="button" className="subj-chip add" onClick={() => setSubjectSheet({})}><Plus size={15} strokeWidth={2.4} aria-hidden />Añadir</button>
        </div>
      </Section>

      <Section foot="Pregunta entre semana, los días de clase. Los festivos se cambian en Ajustes. Si Mentax se equivoca con uno, toca «Hoy no he tenido clase» en la pregunta, o «Hoy tengo clase» aquí arriba.">
        <div className="list">
          <button type="button" className="row" role="switch" aria-checked={!study.noAsk} onClick={() => void setStudyAsk(!!study.noAsk)}>
            <span className="row-main">
              <span className="row-title">Preguntarme por los deberes</span>
              <span className="row-sub">«¿Tienes deberes o exámenes?»</span>
            </span>
            <span className={`switch ${study.noAsk ? '' : 'on'}`} aria-hidden><span /></span>
          </button>
          {!study.noAsk && (
            <label className="row">
              <span className="row-main">
                <span className="row-title">Hora de la pregunta</span>
                <span className="row-sub">A partir de esta hora, los días de clase</span>
              </span>
              <input type="time" className="row-time" value={askTime} onChange={(e) => e.target.value && void setStudyAskTime(e.target.value)} aria-label="Hora de la pregunta de los deberes" />
            </label>
          )}
        </div>
      </Section>

      </div>

      {toSpread && <ExamSheet key={toSpread.id} item={toSpread} boxes={data.boxes} busy={data.busy} today={today} onClose={() => setSpreading(null)} notify={notify} />}
      {subjectSheet && <SubjectSheet key={subjectSheet.subject?.name ?? 'new'} subject={subjectSheet.subject} study={study} onClose={() => setSubjectSheet(null)} notify={notify} />}
      {asking && <StudyAsk study={study} occupation={me?.occupation} today={today} onClose={() => setAsking(false)} notify={notify} />}
      {sheet && <StudySheet key={sheet.item?.id ?? sheet.kind ?? 'new'} item={sheet.item} startKind={sheet.kind} study={study} occupation={me?.occupation} today={today} onClose={() => setSheet(null)} notify={notify} />}
    </div>
  )
}
