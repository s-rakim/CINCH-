import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { updateSettings } from '../lib/api'
import { useSession } from '../lib/store'
import { Button } from '../components/ui'

const slides = [
  {
    title: 'Your week at a glance',
    body: 'Tap a day to jump to it. Every visit shows the time, the client and the address.',
    art: (
      <div className="art-pillbox" aria-hidden="true">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <span key={i} className={i === 3 ? 'on' : ''}>
            <b>{d}</b>
            <em>{14 + i}</em>
            <i>{i > 0 && i < 6 ? '••' : ''}</i>
          </span>
        ))}
      </div>
    ),
  },
  {
    title: 'Clock in at the door',
    body: 'Cinch checks you’re at the client’s address. No signal? Clock in anyway and pick a reason.',
    art: (
      <div className="art-card" aria-hidden="true">
        <span className="tc-label">In</span>
        <span className="stamp">
          <span className="stamp-time">8:02 AM</span>
          <span className="stamp-date">Dec 17</span>
        </span>
      </div>
    ),
  },
  {
    title: 'Log tasks as you go',
    body: 'Mark each task done or not done. If something didn’t happen, say why in a sentence.',
    art: (
      <div className="art-list" aria-hidden="true">
        <span><i className="ok"><Check size={14} strokeWidth={3} /></i>Shower with standby assist</span>
        <span><i className="ok"><Check size={14} strokeWidth={3} /></i>Prepare breakfast</span>
        <span><i className="no"><X size={14} strokeWidth={3} /></i>Walk to mailbox</span>
      </div>
    ),
  },
  {
    title: 'Pick up extra hours',
    body: 'Open shifts lists visits that need cover. Request one and the office confirms it with you.',
    art: (
      <div className="art-open" aria-hidden="true">
        <b>Sat 10:00 am – 12:00 pm</b>
        <span>Grace Lindqvist</span>
        <em>Request shift</em>
      </div>
    ),
  },
]

export function Tutorial() {
  const user = useSession()!
  const navigate = useNavigate()
  const track = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const last = i === slides.length - 1

  useEffect(() => {
    const el = track.current!
    const onScroll = () => setI(Math.round(el.scrollLeft / el.clientWidth))
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  const go = (n: number) => track.current?.scrollTo({ left: n * track.current.clientWidth, behavior: 'smooth' })
  const finish = () => {
    updateSettings(user.id, { seenTutorial: true })
    navigate(user.role === 'admin' ? '/manage' : '/shifts', { replace: true })
  }

  return (
    <main className="tutorial">
      <div className="tutorial-top">
        <Button variant="ghost" onClick={finish}>
          Skip
        </Button>
      </div>
      <div className="tutorial-track" ref={track}>
        {slides.map((s, k) => (
          <section className="tutorial-slide" key={k} aria-roledescription="slide" aria-label={`${k + 1} of ${slides.length}`} aria-hidden={k !== i}>
            <div className="tutorial-art">{s.art}</div>
            <h1>{s.title}</h1>
            <p>{s.body}</p>
          </section>
        ))}
      </div>
      <div className="tutorial-foot">
        <div className="dots" role="tablist" aria-label="Slides">
          {slides.map((_, k) => (
            <button key={k} role="tab" aria-selected={k === i} aria-label={`Slide ${k + 1}`} onClick={() => go(k)} />
          ))}
        </div>
        <Button size="lg" block onClick={() => (last ? finish() : go(i + 1))}>
          {last ? 'Get started' : 'Next'}
        </Button>
      </div>
    </main>
  )
}
