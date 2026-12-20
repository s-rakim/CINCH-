import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { updateSettings } from '../lib/api'
import { useSession } from '../lib/store'
import { Button } from '../components/ui'

// Crops of the real screens, captured from the demo data by scripts/tutorial-shots.mjs.
const slides = [
  {
    key: 'week',
    title: 'Your week in one list',
    body: 'Tap a day to jump to it. The visit that needs you next opens up with its button, so clocking in is one tap.',
    alt: 'The schedule: a strip of days, then today’s next visit with a Clock in button',
  },
  {
    key: 'clock',
    title: 'Clock in at the door',
    body: 'The app checks that you’re at the client’s address and stamps the time. No signal? Clock in anyway and pick a reason.',
    alt: 'A visit’s time record with a clock-in time stamped and clock-out not yet done',
  },
  {
    key: 'tasks',
    title: 'Log tasks as you go',
    body: 'Mark each task done or not done. If something didn’t happen, say why in a sentence.',
    alt: 'A task list with three tasks done, one not done with a reason, and one left',
  },
  {
    key: 'open',
    title: 'Pick up extra hours',
    body: 'Open shifts lists visits that need cover. Ask for one and the office confirms it with you.',
    alt: 'An open shift on Saturday with a Request shift button',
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

  const go = (n: number) => {
    const el = track.current
    if (!el) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: n * el.clientWidth, behavior: smooth ? 'smooth' : 'instant' })
  }
  const finish = () => {
    updateSettings(user.id, { seenTutorial: true })
    navigate(user.role === 'admin' ? '/manage' : '/shifts', { replace: true })
  }

  return (
    <main className="tutorial">
      <div className="tutorial-top">
        <Button variant="text" size="sm" onClick={finish}>
          Skip
        </Button>
      </div>
      <div className="tutorial-track" ref={track}>
        {slides.map((s, k) => (
          <section className="tutorial-slide" key={s.key} aria-roledescription="slide" aria-label={`${k + 1} of ${slides.length}`} aria-hidden={k !== i} inert={k !== i}>
            <figure className="shot">
              <img className="only-light" src={`./tutorial/${s.key}-light.webp`} alt={s.alt} width={390} height={380} />
              <img className="only-dark" src={`./tutorial/${s.key}-dark.webp`} alt={s.alt} width={390} height={380} />
            </figure>
            <h1>{s.title}</h1>
            <p>{s.body}</p>
          </section>
        ))}
      </div>
      <div className="tutorial-foot">
        <div className="pager" role="tablist" aria-label="Steps">
          {slides.map((s, k) => (
            <button key={s.key} role="tab" aria-selected={k === i} aria-label={`Step ${k + 1}: ${s.title}`} onClick={() => go(k)} />
          ))}
        </div>
        <Button size="lg" block onClick={() => (last ? finish() : go(i + 1))}>
          {last ? 'Go to my schedule' : 'Next'}
        </Button>
      </div>
    </main>
  )
}
