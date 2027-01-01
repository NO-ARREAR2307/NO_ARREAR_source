import { CalendarClock, Check, ChevronLeft, ChevronRight, Circle, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui'
import { addDays, clampDate, formatDate, minutesOf, startOfWeek, today } from '../../utils/studyPlanner.js'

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

/**
 * Daily and weekly views of sessions between `from` and `to`. Without `actions` it is a read-only preview.
 * The parent gives it a `key` per plan so the selected date resets when the plan changes.
 */
function Timetable({ sessions, from, to, actions, pendingId, onAdd }) {
  const [view, setView] = useState('week')
  const [date, setDate] = useState(() => clampDate(today(), from, to))

  const weekStart = startOfWeek(date)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const step = view === 'week' ? 7 : 1
  const canBack = view === 'week' ? weekStart > from : date > from
  const canForward = view === 'week' ? addDays(weekStart, 6) < to : date < to
  const move = (direction) => setDate(clampDate(addDays(date, direction * step), from, to))
  const onDay = (day) => sessions.filter((s) => s.date === day)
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
          : `${formatDate(weekStart, { day: 'numeric', month: 'short' })} to ${formatDate(weekDays[6])}`}
      </h3>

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
      ) : (
        <div className="timetable__week">
          {weekDays.map((day) => {
            const outside = day < from || day > to
            const list = onDay(day)
            return (
              <section key={day} className={`timetable__column ${day === today() ? 'is-today' : ''} ${outside ? 'is-outside' : ''}`}>
                <button type="button" className="timetable__date" disabled={outside} onClick={() => { setDate(day); setView('day') }}>
                  {formatDate(day, { weekday: 'short', day: 'numeric' })}
                </button>
                {list.length ? (
                  <ol>{list.map((s) => <SessionItem key={s._id} session={s} compact />)}</ol>
                ) : (
                  <p className="timetable__free">{outside ? 'Outside plan' : 'No sessions'}</p>
                )}
              </section>
            )
          })}
        </div>
      )}
      {view === 'week' && <p className="field__msg">Choose a date to {actions ? 'update, edit or reschedule its sessions' : 'see breaks and revision material'}.</p>}
    </div>
  )
}

export default Timetable
