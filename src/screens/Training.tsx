import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, CheckCircle2, ChevronRight, Clock, GraduationCap, Info } from 'lucide-react'
import { completeLesson } from '../lib/api'
import { useDb, useNow, useSession } from '../lib/store'
import { fmtDate } from '../lib/time'
import type { TrainingModule } from '../lib/types'
import { AppBar, Button, Empty, useToast } from '../components/ui'

export function Training() {
  const user = useSession()!
  const now = useNow()
  const modules = useDb((db) => db.training)
  const done = useDb((db) => new Set(db.progress[user.id] ?? []))
  const rows = modules.map((m) => {
    const n = m.lessons.filter((l) => done.has(l.id)).length
    return { m, n, complete: n === m.lessons.length }
  })
  const todo = rows.filter((r) => !r.complete).sort((a, b) => (a.m.due ?? '9').localeCompare(b.m.due ?? '9'))
  const finished = rows.filter((r) => r.complete)

  return (
    <>
      <AppBar title="Training" />
      <main className="page">
        {todo.length > 0 ? (
          <div className="section">
            <h2 className="section-title">To finish</h2>
            <div className="panel">
              {todo.map((r) => (
                <TrainingRow key={r.m.id} {...r} now={now} />
              ))}
            </div>
          </div>
        ) : (
          <Empty icon={<GraduationCap size={26} />} title="You’re all caught up">
            New courses from your agency will show up here.
          </Empty>
        )}
        {finished.length > 0 && (
          <div className="section">
            <h2 className="section-title">Completed</h2>
            <div className="panel">
              {finished.map((r) => (
                <TrainingRow key={r.m.id} {...r} now={now} />
              ))}
            </div>
          </div>
        )}
      </main>
    </>
  )
}

function TrainingRow({ m, n, complete, now }: { m: TrainingModule; n: number; complete: boolean; now: number }) {
  const minutes = m.lessons.reduce((a, l) => a + l.minutes, 0)
  const overdueSoon = m.due && new Date(m.due).getTime() - now < 7 * 86400000
  return (
    <Link className="row training-row" to={`/training/${m.id}`}>
      <span className="row-body">
        <span className="row-title">{m.title}</span>
        <span className="row-meta">{m.description}</span>
        <span className="training-meta num">
          {complete ? (
            <span className="badge tone-ok">Completed</span>
          ) : (
            <>
              <span className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={m.lessons.length} aria-valuenow={n} aria-label={`${n} of ${m.lessons.length} lessons done`}>
                <span style={{ width: `${(n / m.lessons.length) * 100}%` }} />
              </span>
              <span>
                {n}/{m.lessons.length} lessons
              </span>
              <span>
                <Clock size={14} aria-hidden="true" /> {minutes} min
              </span>
              {m.due && <span className={overdueSoon ? 'due-soon' : ''}>Due {fmtDate(m.due, { month: 'short', day: 'numeric' })}</span>}
            </>
          )}
        </span>
      </span>
      <span className="row-trail">
        <ChevronRight size={20} aria-hidden="true" />
      </span>
    </Link>
  )
}

export function TrainingModuleScreen() {
  const { id } = useParams()
  const user = useSession()!
  const mod = useDb((db) => db.training.find((m) => m.id === id))
  const done = useDb((db) => new Set(db.progress[user.id] ?? []))
  const firstOpen = mod ? Math.max(0, mod.lessons.findIndex((l) => !done.has(l.id))) : 0
  const [i, setI] = useState(firstOpen)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  if (!mod) {
    return (
      <>
        <AppBar title="Training" back />
        <Empty icon={<Info size={26} />} title="Course not found" action={<Link className="btn btn-primary" to="/training">See all training</Link>} />
      </>
    )
  }
  const lesson = mod.lessons[i]
  const isDone = done.has(lesson.id)
  const last = i === mod.lessons.length - 1

  return (
    <>
      <AppBar title={mod.title} back="/training" />
      <main className="page has-dock">
        <ol className="lesson-steps" aria-label="Lessons">
          {mod.lessons.map((l, j) => (
            <li key={l.id}>
              <button className={`lesson-step ${j === i ? 'is-current' : ''} ${done.has(l.id) ? 'is-done' : ''}`} onClick={() => setI(j)} aria-current={j === i ? 'step' : undefined}>
                <span className="lesson-dot num" aria-hidden="true">
                  {done.has(l.id) ? <Check size={14} strokeWidth={3} /> : j + 1}
                </span>
                <span className="lesson-step-title">{l.title}</span>
              </button>
            </li>
          ))}
        </ol>
        <article className="lesson">
          <p className="row-meta num">
            Lesson {i + 1} of {mod.lessons.length}, about {lesson.minutes} min
          </p>
          <h2>{lesson.title}</h2>
          {lesson.body.map((p, k) => (
            <p key={k}>{p}</p>
          ))}
          {isDone && (
            <p className="lesson-done">
              <CheckCircle2 size={18} aria-hidden="true" /> You finished this lesson
            </p>
          )}
        </article>
      </main>
      <div className="dock">
        <div className="dock-row">
          <Button variant="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
            Previous
          </Button>
          {isDone ? (
            last ? (
              <Button onClick={() => navigate('/training')}>Back to training</Button>
            ) : (
              <Button onClick={() => setI(i + 1)}>Next lesson</Button>
            )
          ) : (
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true)
                await completeLesson(user.id, lesson.id)
                setBusy(false)
                const allDone = mod.lessons.every((l) => l.id === lesson.id || done.has(l.id))
                if (allDone) toast(`“${mod.title}” completed`)
                if (!last) setI(i + 1)
              }}
            >
              {last ? 'Finish course' : 'Finish lesson'}
            </Button>
          )}
        </div>
      </div>
    </>
  )
}
