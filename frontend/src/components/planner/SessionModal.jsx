import { useState } from 'react'
import { Alert, Button, Input, Modal, Select } from '../ui'
import { errorText, SESSION_TYPES } from '../../utils/studyPlanner.js'

/** Add, edit or (with `reschedule`) move one session. `onSave(body)` rejects with the API error. */
function SessionModal({ plan, session, date, reschedule, onSave, onClose }) {
  const [form, setForm] = useState({
    subjectId: session?.subject._id ?? (plan.subjects.length === 1 ? plan.subjects[0]._id : ''),
    date: session?.date ?? date,
    startTime: session?.startTime ?? '18:00',
    endTime: session?.endTime ?? '18:50',
    sessionType: session?.sessionType ?? 'Learning',
  })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)
  const bind = (field) => ({ value: form[field], error: errors[field], onChange: (e) => setForm({ ...form, [field]: e.target.value }) })

  const submit = async (e) => {
    e.preventDefault()
    const found = {}
    if (!form.subjectId) found.subjectId = 'Choose a subject.'
    if (!form.date || form.date < plan.startDate || form.date > plan.endDate) found.date = 'Choose a date within the plan.'
    if (!form.startTime) found.startTime = 'Enter a start time.'
    if (!form.endTime || form.endTime <= form.startTime) found.endTime = 'End time must be after the start time.'
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true)
    setFailure('')
    try {
      await onSave(reschedule ? { date: form.date, startTime: form.startTime, endTime: form.endTime } : form)
    } catch (error) {
      setFailure(errorText(error))
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={reschedule ? 'Reschedule session' : session ? 'Edit session' : 'Add session'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="session-form" loading={saving}>{session ? 'Save changes' : 'Add session'}</Button>
        </>
      }
    >
      <form id="session-form" className="planner-form" onSubmit={submit} noValidate>
        {!reschedule && (
          <>
            <Select label="Subject" options={plan.subjects.map((s) => ({ value: s._id, label: s.name }))} {...bind('subjectId')} />
            <Select label="Session type" options={SESSION_TYPES.map((t) => ({ value: t, label: t }))} {...bind('sessionType')} />
          </>
        )}
        <Input label="Date" type="date" min={plan.startDate} max={plan.endDate} {...bind('date')} />
        <div className="grid planner-times">
          <Input label="Start time" type="time" {...bind('startTime')} />
          <Input label="End time" type="time" {...bind('endTime')} />
        </div>
        <Alert>{failure}</Alert>
      </form>
    </Modal>
  )
}

export default SessionModal
