import { useState } from 'react'
import { Alert, Button, Input, Modal } from '../ui'
import { clampDate, daysBetween, errorText, formFromPlan, today, validateAiOptions, aiOptions, MAX_AI_DAYS } from '../../utils/studyPlanner.js'
import AiOptions from './AiOptions.jsx'

/** AI preview for an existing plan (the backend skips time already booked). */
function GenerateForPlanModal({ plan, onGenerate, onClose }) {
  const start = clampDate(today(), plan.startDate, plan.endDate)
  const [form, setForm] = useState(() => ({
    ...formFromPlan(plan),
    startDate: start,
    durationDays: String(Math.min(14, daysBetween(start, plan.endDate))),
  }))
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  const submit = async (e) => {
    e.preventDefault()
    const found = validateAiOptions(form)
    const days = Number(form.durationDays)
    if (!form.startDate || form.startDate < plan.startDate || form.startDate > plan.endDate) found.startDate = 'Choose a date within the plan.'
    if (!Number.isInteger(days) || days < 1 || days > MAX_AI_DAYS) found.durationDays = `Enter 1 to ${MAX_AI_DAYS} days.`
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    setFailure('')
    try {
      await onGenerate({ planId: plan._id, startDate: form.startDate, durationDays: days, ...aiOptions(form) })
    } catch (error) {
      setFailure(errorText(error))
      setBusy(false)
    }
  }

  return (
    <Modal
      isOpen
      size="lg"
      onClose={onClose}
      title="Generate sessions with AI"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="generate-form" loading={busy}>Generate preview</Button>
        </>
      }
    >
      <form id="generate-form" className="planner-form" onSubmit={submit} noValidate>
        <div className="grid grid--2">
          <Input label="From date" type="date" min={plan.startDate} max={plan.endDate} value={form.startDate} error={errors.startDate} onChange={(e) => set('startDate', e.target.value)} />
          <Input label="Number of days" type="number" min="1" max={MAX_AI_DAYS} value={form.durationDays} error={errors.durationDays} onChange={(e) => set('durationDays', e.target.value)} />
        </div>
        <AiOptions form={form} errors={errors} onChange={set} />
        {busy && <p className="muted" role="status">Building your timetable. This can take a minute or two.</p>}
        <Alert>{failure}</Alert>
      </form>
    </Modal>
  )
}

export default GenerateForPlanModal
