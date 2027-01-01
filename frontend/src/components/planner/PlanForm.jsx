import { ChevronLeft, ChevronRight, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Input } from '../ui'
import {
  addDays, capitalise, DAYS, daysUntilLastExam, formatDate, formFromPlan, MAX_AI_DAYS, MAX_SUBJECTS, newSubject,
  stepOfError, today, validatePlanForm,
} from '../../utils/studyPlanner.js'
import AiOptions from './AiOptions.jsx'

const STEPS = [
  { label: 'Subjects', title: 'Subjects and exam dates', help: 'List what you are studying. Exam dates are optional, but they help plan around your exams.' },
  { label: 'Study time', title: 'Available study days and hours', help: 'Tick the days you can study and set the hours for each. Monday to Friday, 2 hours, is filled in to start you off.' },
  { label: 'Schedule', title: 'Plan duration and session preferences', help: 'Choose when the plan starts and how long it runs. The other settings are ready to use as they are.' },
]

const DAY_PRESETS = [
  { label: 'Weekdays', days: DAYS.slice(0, 5) },
  { label: 'Weekends', days: DAYS.slice(5) },
  { label: 'Every day', days: DAYS },
]

const currentTime = () => new Date().toTimeString().slice(0, 5)

/**
 * Three-step plan wizard. New plan: "Generate timetable" (AI preview) or "Create empty plan". Existing plan:
 * "Save changes". `suggestions` are academic subjects from the student's saved questions.
 */
function PlanForm({ plan, initialForm, suggestions = [], busy, error, onGenerate, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => initialForm ?? formFromPlan(plan))
  const [errors, setErrors] = useState({})
  const [step, setStep] = useState(initialForm ? 3 : 1) // coming back from a discarded preview: last step
  const heading = useRef(null)
  const moved = useRef(false)
  const editing = Boolean(plan)
  const { title, help } = STEPS[step - 1]

  // After a step change, bring the new step to the top and tell screen readers about it.
  useEffect(() => {
    if (moved.current) heading.current?.focus()
  }, [step])

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))
  const setSubject = (key, changes) =>
    set('subjects', form.subjects.map((s) => (s.key === key ? { ...s, ...changes } : s)))
  const toggleDay = (day) => {
    const days = { ...form.days }
    if (day in days) delete days[day]
    else days[day] = '2'
    set('days', days)
  }
  const applyPreset = (list) => set('days', Object.fromEntries(list.map((day) => [day, form.days[day] ?? '2'])))
  const addSuggestion = (item) => {
    const blank = form.subjects.find((s) => !s.name.trim())
    const added = newSubject({ name: item.name, subjectId: item.subjectId })
    set('subjects', blank ? form.subjects.map((s) => (s === blank ? added : s)) : [...form.subjects, added])
  }
  const setDuration = (value) => setForm((prev) => ({ ...prev, durationDays: String(value), durationTouched: true }))

  const show = (next) => {
    moved.current = true
    // Until the student picks a length, the plan ends the day before the last exam.
    if (next === 3) {
      setForm((prev) => {
        if (prev.durationTouched) return prev
        const days = daysUntilLastExam(prev)
        return { ...prev, durationDays: String(days ? Math.min(days, MAX_AI_DAYS) : 14) }
      })
    }
    setStep(next)
  }

  /** Moves forward only when every step before the target is valid. */
  const goTo = (next) => {
    const found = Object.fromEntries(
      Object.entries(validatePlanForm(form)).filter(([field]) => stepOfError(field) < next),
    )
    setErrors(found)
    const blocked = Object.keys(found).map(stepOfError)
    show(blocked.length ? Math.min(...blocked) : next)
  }

  const run = (action, ai) => {
    const found = validatePlanForm(form, { ai })
    setErrors(found)
    const wrong = Object.keys(found).map(stepOfError)
    if (wrong.length) show(Math.min(...wrong))
    else action(form)
  }

  const unused = suggestions.filter((item) => !form.subjects.some((s) => s.name.trim().toLowerCase() === item.name.toLowerCase()))
  const full = form.subjects.length >= MAX_SUBJECTS && form.subjects.every((s) => s.name.trim())
  const weeklyHours = Object.values(form.days).reduce((sum, hours) => sum + (Number(hours) || 0), 0)
  const length = Number(form.durationDays)
  const examDays = daysUntilLastExam(form)
  const tooLongForAi = length > MAX_AI_DAYS
  const startPassed = !editing && form.startDate === today() && form.preferredStartTime && form.preferredStartTime < currentTime()
  const presets = [
    { label: '1 week', days: 7 },
    { label: '2 weeks', days: 14 },
    { label: '30 days', days: 30 },
    ...(examDays > 0 && examDays <= 366 ? [{ label: 'Until my last exam', days: examDays }] : []),
  ]

  return (
    <form
      className="planner-form"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        // Enter in a field moves to the next step; saving and generating always need their button.
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return
        e.preventDefault()
        if (step < 3) goTo(step + 1)
      }}
    >
      <ol className="wizard-steps" aria-label="Steps">
        {STEPS.map((item, index) => {
          const number = index + 1
          const state = number === step ? 'is-current' : number < step ? 'is-done' : ''
          return (
            <li key={item.label} className={state}>
              {/* A new plan is filled in order; an existing one can jump to any step. */}
              <button type="button" aria-current={number === step ? 'step' : undefined} disabled={Boolean(busy) || (!editing && number > step)} onClick={() => goTo(number)}>
                <span aria-hidden="true">{number}</span>
                {item.label}
              </button>
            </li>
          )
        })}
      </ol>

      <div>
        <h3 className="wizard-title" ref={heading} tabIndex={-1}>
          Step {step} of 3: {title}
        </h3>
        <p className="wizard-help">{help}</p>
      </div>

      {step === 1 && (
        <>
          <Input label="Plan name" value={form.name} maxLength={150} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="Semester 3 exams" />
          <fieldset className="planner-fieldset">
            <legend>Your subjects</legend>
            {form.subjects.map((s, index) => (
              <div className="planner-subject" key={s.key}>
                <Input label={`Subject ${index + 1}`} value={s.name} maxLength={150} placeholder="For example, Data Structures" error={errors[`name-${s.key}`]} onChange={(e) => setSubject(s.key, { name: e.target.value, subjectId: null })} />
                <Input label="Exam date (optional)" type="date" min={form.startDate} value={s.examDate} error={errors[`exam-${s.key}`]} onChange={(e) => setSubject(s.key, { examDate: e.target.value })} />
                <button type="button" className="icon-btn planner-subject__remove" aria-label={`Remove subject ${index + 1}`} disabled={form.subjects.length === 1} onClick={() => set('subjects', form.subjects.filter((x) => x.key !== s.key))}>
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
            <div className="wizard-chips">
              <Button size="sm" variant="outline" disabled={form.subjects.length >= MAX_SUBJECTS} onClick={() => set('subjects', [...form.subjects, newSubject()])}>
                <Plus size={16} aria-hidden="true" /> Add subject
              </Button>
              {unused.length > 0 && <span className="wizard-help">Or add one from your saved questions:</span>}
              {unused.map((item) => (
                <Button key={item.subjectId} size="sm" variant="ghost" disabled={full} onClick={() => addSuggestion(item)}>
                  <Plus size={14} aria-hidden="true" /> {item.name}
                </Button>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {step === 2 && (
        <fieldset className="planner-fieldset">
          <legend>Study days and hours per day</legend>
          <div className="wizard-chips">
            {DAY_PRESETS.map((preset) => (
              <Button key={preset.label} size="sm" variant="outline" onClick={() => applyPreset(preset.days)}>{preset.label}</Button>
            ))}
          </div>
          <div className="planner-days">
            {DAYS.map((day) => (
              <div className={`planner-day ${day in form.days ? 'is-on' : ''}`} key={day}>
                <label>
                  <input type="checkbox" checked={day in form.days} onChange={() => toggleDay(day)} />
                  {capitalise(day)}
                </label>
                {day in form.days && (
                  <input className="field__input" type="number" min="0.5" max="16" step="0.5" aria-label={`Study hours on ${capitalise(day)}`} value={form.days[day]} onChange={(e) => set('days', { ...form.days, [day]: e.target.value })} />
                )}
              </div>
            ))}
          </div>
          {errors.days && <p className="field__msg field__msg--error" role="alert">{errors.days}</p>}
          <p className="wizard-note" aria-live="polite">{Math.round(weeklyHours * 10) / 10} study hours a week</p>
        </fieldset>
      )}

      {step === 3 && (
        <>
          <div className="grid grid--2">
            <Input label="Start date" type="date" value={form.startDate} error={errors.startDate} onChange={(e) => set('startDate', e.target.value)} />
            <Input
              label="Plan duration (days)" type="number" min="1" max="366" value={form.durationDays} error={errors.durationDays}
              hint={form.startDate && Number.isInteger(length) && length >= 1 && length <= 366 ? `Ends on ${formatDate(addDays(form.startDate, length - 1))}.` : 'From 1 to 366 days.'}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
          <div className="wizard-chips" role="group" aria-label="Quick durations">
            {presets.map((preset) => (
              <Button key={preset.label} size="sm" variant={length === preset.days ? 'secondary' : 'outline'} aria-pressed={length === preset.days} onClick={() => setDuration(preset.days)}>
                {preset.label}
              </Button>
            ))}
          </div>

          {!editing && (
            <>
              <fieldset className="planner-fieldset">
                <legend>Session preferences</legend>
                <p className="wizard-help">Used when AI builds the timetable. Each session is followed by a short break.</p>
                <AiOptions form={form} errors={errors} onChange={set} />
                {startPassed && <Alert variant="info">Today’s start time has already passed. To avoid sessions in the past, pick a later time or start tomorrow.</Alert>}
              </fieldset>

              <div className="wizard-choices">
                <section className="wizard-choice wizard-choice--ai">
                  <h4>Let AI make the timetable</h4>
                  <p>{tooLongForAi ? `AI can plan up to ${MAX_AI_DAYS} days at a time. Shorten the plan to use it.` : 'AI spreads your subjects over your study hours. You check a preview before anything is saved.'}</p>
                  <Button loading={busy === 'generate'} disabled={Boolean(busy) || tooLongForAi} onClick={() => run(onGenerate, true)}>
                    <Sparkles size={16} aria-hidden="true" /> Generate timetable
                  </Button>
                </section>
                <section className="wizard-choice">
                  <h4>Plan it yourself</h4>
                  <p>Saves the plan with no sessions. You then add each session with the date and time you want.</p>
                  <Button variant="outline" loading={busy === 'save'} disabled={Boolean(busy)} onClick={() => run(onSubmit, false)}>Create empty plan</Button>
                </section>
              </div>
            </>
          )}
        </>
      )}

      <Alert>{error}</Alert>
      {busy === 'generate' && <p className="muted" role="status">Building your timetable. This can take a minute or two.</p>}

      <div className="wizard-nav">
        {onCancel && <Button variant="ghost" disabled={Boolean(busy)} onClick={onCancel}>Cancel</Button>}
        <div className="wizard-nav__end">
          {step > 1 && (
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => show(step - 1)}>
              <ChevronLeft size={16} aria-hidden="true" /> Previous
            </Button>
          )}
          {step < 3 && (
            <Button variant={editing ? 'outline' : 'primary'} onClick={() => goTo(step + 1)}>
              Next <ChevronRight size={16} aria-hidden="true" />
            </Button>
          )}
          {editing && (
            <Button loading={busy === 'save'} disabled={Boolean(busy)} onClick={() => run(onSubmit, false)}>Save changes</Button>
          )}
        </div>
      </div>
    </form>
  )
}

export default PlanForm
