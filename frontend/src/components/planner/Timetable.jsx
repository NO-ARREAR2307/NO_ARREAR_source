import { CalendarClock, Check, ChevronLeft, ChevronRight, Circle, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui'
import { addDays, clampDate, daysBetween, formatDate, minutesOf, startOfWeek, today } from '../../utils/studyPlanner.js'

function SessionItem({ session, actions, pendingId, compact }) {
  const done = session.status === 'completed'
  const busy = pendingId === session._id
  return (
    <li className={`session session--${session.sessionType.toLowerCase()} ${done ? 'is-done' : ''}`} aria-busy={busy}>
      <p className="session__time">{session.startTime} to {session.endTime}</p>
      <p className="session__subject">{session.subject.name}</p>
      <div className="session__tags">
        <span className="session__type">{session.sessionType}</span>
        {session.status && (
          <span className={`session__status ${done ? 'is-done' : ''}`}>
            {done ? <Check size={12} aria-hidden="true" /> : <Circle size={10} aria-hidden="true" />}
            {done ? 'Completed' : 'Pending'}
          </span>
        )}
      </div>
      {!compact && session.resources?.length > 0 && (
        <p className="session__resources">
          Revise with <Link to="/saved-questions">{session.resources.map((r) => r.title).join(', ')}</Link>
        </p>
      )}
      {actions && (
        <div className="session__actions">
          <Button size="sm" variant={done ? 'ghost' : 'secondary'} loading={busy} disabled={Boolean(pendingId)} onClick={() => actions.toggle(session)}>
            {done ? 'Mark pending' : 'Mark completed'}
          </Button>
          <button type="button" className="icon-btn" title="Edit" aria-label={`Edit ${session.subject.name}, ${session.startTime}`} onClick={() => actions.edit(session)}><Pencil size={16} /></button>
          <button type="button" className="icon-btn" title="Reschedule" aria-label={`Reschedule ${session.subject.name}, ${session.startTime}`} onClick={() => actions.reschedule(session)}><CalendarClock size={16} /></button>
          <button type="button" className="icon-btn" title="Delete" aria-label={`Delete ${session.subject.name}, ${session.startTime}`} onClick={() => actions.remove(session)}><Trash2 size={16} /></button>
        </div>
      )}
    </li>
  )
}

/** The date to open on: the next session still ahead, else today, else (plan over) the first session. */
const firstActiveDate = (sessions, from, to) => {
  const now = today()
  const dates = sessions.map((s) => s.date).filter((d) => d >= from && d <= to).sort()
  const next = dates.find((d) => d >= now)
  if (next) return next
  return now <= to ? clampDate(now, from, to) : dates[0] ?? from
}

/**
 * Daily and weekly views of sessions between `from` and `to`. Without `actions` it is a read-only preview.
 * Only plan dates are shown, and past days without sessions are tucked away.
 * The parent gives it a `key` per plan so the selected date resets when the plan changes.
 */
function Timetable({ sessions, from, to, actions, pendingId, onAdd }) {
  const [view, setView] = useState('week')
  const [date, setDate] = useState(() => firstActiveDate(sessions, from, to))
  const [showEarlier, setShowEarlier] = useState(false)

  const weekStart = startOfWeek(date)
  const onDay = (day) => sessions.filter((s) => s.date === day)
  const planDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => d >= from && d <= to)
  const earlier = planDays.filter((d) => d < today() && !onDay(d).length)
  const weekDays = showEarlier ? planDays : planDays.filter((d) => !earlier.includes(d))
  const weekNumber = (daysBetween(startOfWeek(from), weekStart) - 1) / 7 + 1
  const weekCount = (daysBetween(startOfWeek(from), startOfWeek(to)) - 1) / 7 + 1
  const canBack = view === 'week' ? weekNumber > 1 : date > from
  const canForward = view === 'week' ? weekNumber < weekCount : date < to
  const move = (direction) =>
    setDate(clampDate(view === 'week' ? addDays(weekStart, direction * 7) : addDays(date, direction), from, to))
  const daily = onDay(date)

  return (
    <div className="timetable">
      <div className="timetable__bar">
        <div className="timetable__switch" role="group" aria-label="Timetable view">
          {['day', 'week'].map((option) => (
            <button type="button" key={option} aria-pressed={view === option} onClick={() => setView(option)}>
              {option === 'day' ? 'Daily' : 'Weekly'}
            </button>
          ))}
        </div>
        <div className="timetable__nav">
          <button type="button" className="icon-btn" aria-label={`Previous ${view}`} disabled={!canBack} onClick={() => move(-1)}><ChevronLeft size={18} /></button>
          <input className="field__input" type="date" aria-label="Go to date" value={date} min={from} max={to} onChange={(e) => e.target.value && setDate(clampDate(e.target.value, from, to))} />
          <button type="button" className="icon-btn" aria-label={`Next ${view}`} disabled={!canForward} onClick={() => move(1)}><ChevronRight size={18} /></button>
        </div>
      </div>

      <h3 className="timetable__heading">
        {view === 'day'
          ? formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })
          : `${formatDate(planDays[0], { day: 'numeric', month: 'short' })} to ${formatDate(planDays.at(-1))}`}
      </h3>
      {view === 'week' && (
        <p className="timetable__position">
          Week {weekNumber} of {weekCount}
          {earlier.length > 0 && (
            <button type="button" aria-expanded={showEarlier} onClick={() => setShowEarlier((v) => !v)}>
              {showEarlier ? 'Hide' : 'Show'} {earlier.length} past {earlier.length === 1 ? 'day' : 'days'} with no sessions
            </button>
          )}
        </p>
      )}

      {view === 'day' ? (
        daily.length ? (
          <ol className="timetable__day">
            {daily.flatMap((session, index) => {
              const gap = index ? minutesOf(session.startTime) - minutesOf(daily[index - 1].endTime) : 0
              const item = <SessionItem key={session._id} session={session} actions={actions} pendingId={pendingId} />
              return gap > 0 && gap <= 60 ? [<li key={`break-${session._id}`} className="timetable__break">{gap} minute break</li>, item] : [item]
            })}
          </ol>
        ) : (
          <div className="status status--empty">
            <p className="status__title">Nothing scheduled on this day</p>
            {onAdd && <Button size="sm" variant="outline" onClick={() => onAdd(date)}>Add a session</Button>}
          </div>
        )
      ) : weekDays.length ? (
        <div className="timetable__week">
          {weekDays.map((day) => {
            const list = onDay(day)
            return (
              <section key={day} className={`timetable__column ${day === today() ? 'is-today' : ''}`}>
                <button type="button" className="timetable__date" onClick={() => { setDate(day); setView('day') }}>
                  {formatDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}
                </button>
                {list.length ? (
                  <ol>{list.map((s) => <SessionItem key={s._id} session={s} compact />)}</ol>
                ) : (
                  <p className="timetable__free">No sessions</p>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <div className="status status--empty">
          <p className="status__title">No sessions in these past days</p>
        </div>
      )}
      {view === 'week' && <p className="field__msg">Choose a date to {actions ? 'update, edit or reschedule its sessions' : 'see breaks and revision material'}.</p>}
    </div>
  )
}

export default Timetable
