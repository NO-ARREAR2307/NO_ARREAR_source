import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Input } from '../ui'
import { capitalise, DAYS, formFromPlan, MAX_SUBJECTS, newSubject, validatePlanForm } from '../../utils/studyPlanner.js'
import AiOptions from './AiOptions.jsx'

/**
 * Plan details. New plan: "Generate timetable" (AI preview) or "Create empty plan". Existing plan: "Save changes".
 * `suggestions` are academic subjects from the student's saved questions; picking one links it to the plan.
 */
function PlanForm({ plan, initialForm, suggestions = [], busy, error, onGenerate, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => initialForm ?? formFromPlan(plan))
  const [errors, setErrors] = useState({})
  const editing = Boolean(plan)

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))
  const setSubject = (key, changes) =>
    set('subjects', form.subjects.map((s) => (s.key === key ? { ...s, ...changes } : s)))
  const toggleDay = (day) => {
    const days = { ...form.days }
    if (day in days) delete days[day]
    else days[day] = '2'
    set('days', days)
  }
  const addSuggestion = (item) => {
    const blank = form.subjects.find((s) => !s.name.trim())
    const added = newSubject({ name: item.name, subjectId: item.subjectId })
    set('subjects', blank ? form.subjects.map((s) => (s === blank ? added : s)) : [...form.subjects, added])
  }

  const run = (action, ai) => {
    const found = validatePlanForm(form, { ai })
    setErrors(found)
    if (!Object.keys(found).length) action(form)
  }

  const unused = suggestions.filter((item) => !form.subjects.some((s) => s.name.trim().toLowerCase() === item.name.toLowerCase()))

  return (
    <form
      className="planner-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (editing) run(onSubmit, false)
        else run(onGenerate, true)
      }}
    >
      <Input label="Plan name" value={form.name} maxLength={150} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="Semester 3 exams" />

      <fieldset className="planner-fieldset">
        <legend>Subjects and exam dates</legend>
        {form.subjects.map((s, index) => (
          <div className="planner-subject" key={s.key}>
            <Input label={`Subject ${index + 1}`} value={s.name} maxLength={150} error={errors[`name-${s.key}`]} onChange={(e) => setSubject(s.key, { name: e.target.value, subjectId: null })} />
            <Input label="Exam date (optional)" type="date" value={s.examDate} error={errors[`exam-${s.key}`]} onChange={(e) => setSubject(s.key, { examDate: e.target.value })} />
            <button type="button" className="icon-btn planner-subject__remove" aria-label={`Remove subject ${index + 1}`} disabled={form.subjects.length === 1} onClick={() => set('subjects', form.subjects.filter((x) => x.key !== s.key))}>
              <Trash2 size={17} />
            </button>
          </div>
        ))}
        <div className="stack-row">
          <Button size="sm" variant="outline" disabled={form.subjects.length >= MAX_SUBJECTS} onClick={() => set('subjects', [...form.subjects, newSubject()])}>
            <Plus size={16} aria-hidden="true" /> Add subject
          </Button>
          {unused.map((item) => (
            <Button key={item.subjectId} size="sm" variant="ghost" disabled={form.subjects.length >= MAX_SUBJECTS && form.subjects.every((s) => s.name.trim())} onClick={() => addSuggestion(item)}>
              <Plus size={14} aria-hidden="true" /> {item.name}
            </Button>
          ))}
        </div>
      </fieldset>

      <fieldset className="planner-fieldset">
        <legend>Study days and hours per day</legend>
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
        {errors.days && <p className="field__msg field__msg--error">{errors.days}</p>}
      </fieldset>

      <div className="grid grid--2">
        <Input label="Start date" type="date" value={form.startDate} error={errors.startDate} onChange={(e) => set('startDate', e.target.value)} />
        <Input label="Plan duration (days)" type="number" min="1" max="366" value={form.durationDays} error={errors.durationDays} hint="The AI can plan up to 90 days at a time." onChange={(e) => set('durationDays', e.target.value)} />
      </div>

      {!editing && <AiOptions form={form} errors={errors} onChange={set} />}

      <Alert>{error}</Alert>

      <div className="stack-row planner-form__actions">
        {editing ? (
          <Button type="submit" loading={busy === 'save'} disabled={Boolean(busy)}>Save changes</Button>
        ) : (
          <>
            <Button type="submit" loading={busy === 'generate'} disabled={Boolean(busy)}>
              <Sparkles size={16} aria-hidden="true" /> Generate timetable
            </Button>
            <Button variant="outline" loading={busy === 'save'} disabled={Boolean(busy)} onClick={() => run(onSubmit, false)}>Create empty plan</Button>
          </>
        )}
        {onCancel && <Button variant="ghost" disabled={Boolean(busy)} onClick={onCancel}>Cancel</Button>}
      </div>
      {busy === 'generate' && <p className="muted" role="status">Building your timetable. This can take a minute or two.</p>}
    </form>
  )
}

export default PlanForm
