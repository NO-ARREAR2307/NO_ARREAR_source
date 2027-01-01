import { Input } from '../ui'

/** Daily start time, session length and break length for the AI generator. */
function AiOptions({ form, errors, onChange }) {
  return (
    <div className="grid grid--3">
      <Input label="Daily start time" type="time" value={form.preferredStartTime} onChange={(e) => onChange('preferredStartTime', e.target.value)} />
      <Input label="Session length (minutes)" type="number" min="30" max="90" value={form.sessionMinutes} error={errors.sessionMinutes} onChange={(e) => onChange('sessionMinutes', e.target.value)} />
      <Input label="Break length (minutes)" type="number" min="5" max="30" value={form.breakMinutes} error={errors.breakMinutes} onChange={(e) => onChange('breakMinutes', e.target.value)} />
    </div>
  )
}

export default AiOptions
