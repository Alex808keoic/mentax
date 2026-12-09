'use client'

import { useState, type CSSProperties } from 'react'
import { BookOpen, Check as CheckIcon, Plus, X } from 'lucide-react'
import type { DayKey } from '@/lib/model'
import type { Occupation } from '@/lib/plan/profile'
import { daysUntil, nextColor, quickDates, regionOf, shortDate, STUDY_KIND_LABEL, studyGroups, SUBJECT_COLORS, subjectsOf, whenText, type StudyItem, type StudyKind, type StudyState, type StudySubject } from '@/lib/plan/study'
import { addStudyItem, addStudySubject, answerStudyAsk, deleteStudyItem, editStudySubject, removeStudySubject, updateStudyItem } from '@/lib/store/db'
import { Sheet, tick } from './ui'

const KINDS: StudyKind[] = ['homework', 'exam', 'project']

const NOTE_LABEL: Record<StudyKind, string> = { homework: '¿Qué hay que hacer?', exam: '¿Qué entra?', project: '¿De qué va?' }
const NOTE_HINT: Record<StudyKind, string> = { homework: 'Por ejemplo: ejercicios 3 a 7 de la página 42', exam: 'Por ejemplo: temas 4 y 5', project: 'Por ejemplo: presentación sobre el Imperio romano' }
const DATE_LABEL: Record<StudyKind, string> = { homework: '¿Para cuándo?', exam: '¿Cuándo es?', project: '¿Cuándo se entrega?' }

/** Añadir o cambiar una asignatura: nombre y color (un circulito de cada color, como en un estuche). */
export function SubjectEditor({ taken, first = false, initial, onSave, onCancel, onDelete }: { taken: readonly StudySubject[]; first?: boolean; initial?: StudySubject; onSave: (s: StudySubject) => void | Promise<void>; onCancel?: () => void; onDelete?: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? nextColor(taken))
  const [sure, setSure] = useState(false)
  const clean = name.trim()
  const repeated = taken.some((s) => s.name.toLowerCase() === clean.toLowerCase() && s.name !== initial?.name)
  const save = () => {
    if (clean && !repeated) void onSave({ name: clean, color })
  }
  return (
    <div className="subj-editor" style={{ '--c': color } as CSSProperties}>
      {first && <p className="subj-editor-hint">Añade tus asignaturas una vez, cada una con su color, y luego solo tendrás que tocarlas.</p>}
      <div className="subj-editor-name">
        <span className="subj-dot big" aria-hidden />
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Nombre de la asignatura" maxLength={40} aria-label="Nombre de la asignatura" autoFocus={!first} />
      </div>
      <div className="subj-colors" role="radiogroup" aria-label="Color">
        {SUBJECT_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Color ${c}`} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)}>
            {color === c && <CheckIcon size={14} strokeWidth={3} color="#fff" aria-hidden />}
          </button>
        ))}
      </div>
      {repeated && <span className="field-hint">Ya tienes una asignatura con ese nombre.</span>}
      <div className="subj-editor-actions">
        <button type="button" className="btn-secondary" onClick={save} disabled={!clean || repeated}>{initial ? 'Guardar' : 'Añadir asignatura'}</button>
        {onCancel && <button type="button" className="btn-link" onClick={onCancel}>Cancelar</button>}
        {onDelete && (
          <button type="button" className="btn-link danger" onClick={() => (sure ? onDelete() : setSure(true))}>{sure ? '¿Seguro? Toca otra vez' : 'Quitar'}</button>
        )}
      </div>
    </div>
  )
}

/** Cambiar una asignatura (desde Estudios). */
export function SubjectSheet({ subject, study, onClose, notify }: { subject?: StudySubject; study: StudyState; onClose: () => void; notify: (m: string) => void }) {
  return (
    <Sheet label={subject ? 'Asignatura' : 'Nueva asignatura'} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{subject ? subject.name : 'Nueva asignatura'}</h2>
          {subject && <p>Cambia el nombre o el color. Lo apuntado se queda.</p>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>
      <SubjectEditor
        taken={subjectsOf(study)}
        initial={subject}
        onSave={async (s) => {
          if (subject) await editStudySubject(subject.name, s)
          else await addStudySubject(s.name, s.color)
          notify(subject ? 'Asignatura cambiada.' : 'Asignatura añadida.')
          onClose()
        }}
        onDelete={
          subject
            ? async () => {
                await removeStudySubject(subject.name)
                notify('Asignatura quitada.')
                onClose()
              }
            : undefined
        }
      />
    </Sheet>
  )
}

/** Apuntar o cambiar deberes, un examen o un trabajo. */
function StudyForm({ item, study, occupation, today, onDone, notify, startKind = 'homework' }: { item?: StudyItem; study: StudyState; occupation: Occupation | undefined; today: DayKey; onDone: () => void; notify: (m: string) => void; startKind?: StudyKind }) {
  const editing = !!item
  const [kind, setKind] = useState<StudyKind>(item?.kind ?? startKind)
  const [subject, setSubject] = useState(item?.subject ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const dates = quickDates(today, occupation, 5, regionOf(study))
  const [due, setDue] = useState<DayKey>(item?.due ?? dates[0])
  const [grade, setGrade] = useState(item?.grade !== undefined ? String(item.grade) : '')
  const [sure, setSure] = useState(false)
  const [added, setAdded] = useState(0)
  const subjects = subjectsOf(study)
  const [newOpen, setNewOpen] = useState(subjects.length === 0)
  const canSave = subject.trim().length > 0 && !!due
  const past = editing && item.kind === 'exam' && daysUntil(item.due, today) <= 0

  const reset = () => {
    setSubject('')
    setNote('')
    setDue(dates[0])
  }

  const save = async (another: boolean) => {
    if (!canSave) return
    const clean = { kind, subject: subject.trim().slice(0, 40), due, ...(note.trim() ? { note: note.trim().slice(0, 120) } : {}) }
    if (editing) {
      const g = Number(grade.replace(',', '.'))
      await updateStudyItem(item.id, { ...clean, note: note.trim() ? note.trim().slice(0, 120) : undefined, grade: grade.trim() && g >= 0 && g <= 10 ? Math.round(g * 100) / 100 : undefined })
      notify('Cambios guardados.')
      onDone()
      return
    }
    tick()
    await addStudyItem(clean, today)
    if (another) {
      setAdded((n) => n + 1)
      reset()
      notify(`Apuntado. ${kind === 'exam' ? 'Te lo pongo para repasar cada día.' : 'Ya está en tu rutina.'}`)
    } else {
      notify(kind === 'exam' ? `Examen apuntado: te pondré «Repasar» cada día hasta ${whenText(due, today)}.` : 'Apuntado: ya está en tu rutina.')
      onDone()
    }
  }

  const remove = async () => {
    if (!item) return
    if (!sure) {
      setSure(true)
      return
    }
    await deleteStudyItem(item.id)
    notify('Eliminado.')
    onDone()
  }

  return (
    <>
      <div className="seg" role="radiogroup" aria-label="Qué es">
        {KINDS.map((k) => (
          <button key={k} type="button" role="radio" className={kind === k ? 'on' : ''} aria-checked={kind === k} onClick={() => setKind(k)}>{STUDY_KIND_LABEL[k]}</button>
        ))}
      </div>

      <div className="field">
        <span>Asignatura</span>
        {subjects.length > 0 && (
          <div className="chips study-subjects">
            {subjects.map((s) => {
              const on = subject.trim().toLowerCase() === s.name.toLowerCase()
              return (
                <button key={s.name} type="button" className={`subj-chip ${on ? 'on' : ''}`} style={{ '--c': s.color } as CSSProperties} aria-pressed={on} onClick={() => setSubject(s.name)}>
                  <span className="subj-dot" aria-hidden />{s.name}
                </button>
              )
            })}
            {!newOpen && (
              <button type="button" className="subj-chip add" onClick={() => setNewOpen(true)}><Plus size={15} strokeWidth={2.4} aria-hidden />Nueva</button>
            )}
          </div>
        )}
        {newOpen && (
          <SubjectEditor
            taken={subjects}
            first={subjects.length === 0}
            onSave={async (s) => {
              await addStudySubject(s.name, s.color)
              setSubject(s.name)
              setNewOpen(false)
            }}
            onCancel={subjects.length ? () => setNewOpen(false) : undefined}
          />
        )}
      </div>

      <label className="field">
        <span>{NOTE_LABEL[kind]} <em>(si quieres)</em></span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={NOTE_HINT[kind]} maxLength={120} />
      </label>

      <div className="field">
        <span>{DATE_LABEL[kind]}</span>
        <div className="chips">
          {dates.map((d) => (
            <button key={d} type="button" className={`chip ${due === d ? 'on' : ''}`} aria-pressed={due === d} onClick={() => setDue(d)}>{shortDate(d, today)}</button>
          ))}
        </div>
        <label className="study-date">
          <span>Otro día</span>
          <input type="date" value={due} min={editing ? undefined : today} onChange={(e) => e.target.value && setDue(e.target.value)} />
        </label>
      </div>

      {past && (
        <label className="field">
          <span>¿Qué nota has sacado? <em>(si quieres)</em></span>
          <input value={grade} onChange={(e) => setGrade(e.target.value)} inputMode="decimal" placeholder="Por ejemplo: 7,5" maxLength={5} />
        </label>
      )}

      <button type="button" className="btn-primary" onClick={() => void save(false)} disabled={!canSave}>{editing ? 'Guardar cambios' : 'Apuntar'}</button>
      {!editing && (
        <button type="button" className="btn-secondary" onClick={() => void save(true)} disabled={!canSave}>
          {added ? `Apuntar y añadir otra (llevas ${added})` : 'Apuntar y añadir otra'}
        </button>
      )}
      {editing && (
        <button type="button" className={`btn-danger ${sure ? 'confirm' : ''}`} onClick={() => void remove()}>
          {sure ? '¿Seguro? Toca otra vez para eliminarlo' : 'Eliminar'}
        </button>
      )}
    </>
  )
}

/** Apuntar algo nuevo o cambiar lo que ya hay (desde Estudios o desde Hoy). */
export function StudySheet({ item, study, occupation, today, onClose, notify, startKind }: { item?: StudyItem; study: StudyState; occupation: Occupation | undefined; today: DayKey; onClose: () => void; notify: (m: string) => void; startKind?: StudyKind }) {
  return (
    <Sheet label={item ? 'Cambiar' : 'Apuntar'} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{item ? `${STUDY_KIND_LABEL[item.kind]} de ${item.subject}` : 'Apuntar para clase'}</h2>
          {!item && <p>Te lo pongo en tu rutina hasta que esté hecho.</p>}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
      </div>
      <StudyForm item={item} study={study} occupation={occupation} today={today} onDone={onClose} notify={notify} startKind={startKind} />
    </Sheet>
  )
}

/** La pregunta de cada tarde: «¿Tienes deberes o exámenes?». Cerrarla también cuenta como respondida (no insiste). */
export function StudyAsk({ study, occupation, today, onClose, notify }: { study: StudyState; occupation: Occupation | undefined; today: DayKey; onClose: () => void; notify: (m: string) => void }) {
  const [adding, setAdding] = useState(false)
  const { exams, tasks } = studyGroups(study, today)
  const close = () => {
    void answerStudyAsk(today)
    onClose()
  }
  const pending = [tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'tarea' : 'tareas'}` : '', exams.length ? `${exams.length} ${exams.length === 1 ? 'examen' : 'exámenes'}` : ''].filter(Boolean).join(' y ')

  return (
    <Sheet label="Deberes y exámenes" onClose={close}>
      {adding ? (
        <>
          <div className="sheet-head">
            <div>
              <h2>Apuntar para clase</h2>
              <p>Te lo pongo en tu rutina hasta que esté hecho.</p>
            </div>
            <button type="button" className="icon-btn" onClick={close} aria-label="Cerrar"><X size={22} strokeWidth={2} /></button>
          </div>
          <StudyForm study={study} occupation={occupation} today={today} onDone={close} notify={notify} />
        </>
      ) : (
        <div className="study-ask">
          <span className="study-ask-icon" aria-hidden><BookOpen size={28} strokeWidth={2} /></span>
          <h2>¿Tienes deberes o exámenes?</h2>
          <p>Apúntalos y te los pongo en tu rutina hasta que estén hechos.{pending ? ` Ya tienes apuntado: ${pending}.` : ''}</p>
          <button type="button" className="btn-primary" onClick={() => setAdding(true)}>Sí, apuntar</button>
          <button type="button" className="btn-secondary" onClick={() => { close(); notify('¡Genial! Tarde libre.') }}>No, hoy nada</button>
          <button type="button" className="btn-link" onClick={close}>Hoy no he tenido clase</button>
        </div>
      )}
    </Sheet>
  )
}
