// Pure helpers for the Study Planner. Dates are "YYYY-MM-DD" strings; all date maths is done in UTC so a time zone
// never shifts a day.

export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
export const SESSION_TYPES = ['Learning', 'Practice', 'Revision']
export const MAX_SUBJECTS = 20
export const MAX_AI_DAYS = 90
const DAY_MS = 86400000

const toDate = (value) => new Date(`${value}T00:00:00Z`)
const toKey = (date) => date.toISOString().slice(0, 10)

/** The student's own calendar date (not the UTC one). */
export const today = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const addDays = (value, count) => toKey(new Date(toDate(value).getTime() + count * DAY_MS))
export const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS) + 1
export const startOfWeek = (value) => addDays(value, -((toDate(value).getUTCDay() + 6) % 7))
export const formatDate = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  toDate(value).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })
export const clampDate = (value, min, max) => (value < min ? min : value > max ? max : value)
export const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const capitalise = (word) => word.charAt(0).toUpperCase() + word.slice(1)

export const sortSessions = (list) =>
  [...list].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))

/** The server's field errors in one readable sentence, or its message. */
export const errorText = (error) => {
  const fields = error?.data?.errors
  if (Array.isArray(fields) && fields.length) return fields.slice(0, 3).map((e) => `${e.field}: ${e.message}`).join('. ')
  return error?.message || 'Something went wrong. Please try again.'
}

let keySeed = 0
export const newSubject = (values = {}) => {
  keySeed += 1
  return { key: `subject-${keySeed}`, name: '', examDate: '', ...values }
}

const DEFAULT_DAYS = { monday: '2', tuesday: '2', wednesday: '2', thursday: '2', friday: '2' }

/** Form values for a new plan (with ready-to-use defaults), or for editing an existing one. */
export const formFromPlan = (plan) => ({
  name: plan?.name ?? 'My study plan',
  subjects: plan
    ? plan.subjects.map((s) => newSubject({ _id: s._id, subjectId: s.subjectId, name: s.name, examDate: s.examDate ?? '' }))
    : [newSubject()],
  days: plan ? Object.fromEntries(plan.availability.map((a) => [a.day, String(a.hours)])) : { ...DEFAULT_DAYS },
  startDate: plan?.startDate ?? today(),
  durationDays: String(plan ? daysBetween(plan.startDate, plan.endDate) : 14),
  preferredStartTime: '18:00',
  sessionMinutes: '50',
  breakMinutes: '10',
  durationTouched: Boolean(plan), // until then the length follows the last exam date
})

/** Days from the start date up to the day before the last exam, or 0 when there is none ahead. */
export const daysUntilLastExam = (form) => {
  const last = form.subjects.map((s) => s.examDate).filter(Boolean).sort().at(-1)
  return last && form.startDate && last > form.startDate ? daysBetween(form.startDate, last) - 1 : 0
}

const inRange = (value, min, max) => value !== '' && Number(value) >= min && Number(value) <= max
const isWhole = (value, min, max) => inRange(value, min, max) && Number.isInteger(Number(value))

/** Returns { field: message }. `ai` adds the limits of the AI generator. */
export const validatePlanForm = (form, { ai = false } = {}) => {
  const errors = {}
  if (!ai && !form.name.trim()) errors.name = 'Give the plan a name.'
  const names = new Set()
  form.subjects.forEach((s) => {
    const name = s.name.trim().toLowerCase()
    if (!name) errors[`name-${s.key}`] = 'Enter the subject name.'
    else if (names.has(name)) errors[`name-${s.key}`] = 'This subject is already listed.'
    names.add(name)
    if (s.examDate && form.startDate && s.examDate < form.startDate) errors[`exam-${s.key}`] = 'The exam is before the start date.'
  })
  const days = Object.entries(form.days)
  if (!days.length) errors.days = 'Choose at least one study day.'
  else if (days.some(([, hours]) => !inRange(hours, 0.5, 16))) errors.days = 'Daily hours must be between 0.5 and 16.'
  if (!form.startDate) errors.startDate = 'Choose a start date.'
  const max = ai ? MAX_AI_DAYS : 366
  if (!isWhole(form.durationDays, 1, max)) errors.durationDays = `Enter 1 to ${max} days.`
  if (ai) Object.assign(errors, validateAiOptions(form))
  return errors
}

export const validateAiOptions = (form) => {
  const errors = {}
  if (!isWhole(form.sessionMinutes, 30, 90)) errors.sessionMinutes = 'Choose 30 to 90 minutes.'
  if (!isWhole(form.breakMinutes, 5, 30)) errors.breakMinutes = 'Choose 5 to 30 minutes.'
  return errors
}

/** The wizard step (1 to 3) on which a validatePlanForm error is shown. */
export const stepOfError = (field) => {
  if (field === 'name' || field.startsWith('name-') || field.startsWith('exam-')) return 1
  return field === 'days' ? 2 : 3
}

export const aiOptions = (form) => ({
  ...(form.preferredStartTime ? { preferredStartTime: form.preferredStartTime } : {}),
  sessionMinutes: Number(form.sessionMinutes),
  breakMinutes: Number(form.breakMinutes),
})

const subjectBody = (s, keepId) => ({
  ...(keepId && s._id ? { _id: s._id } : {}),
  ...(s.subjectId ? { subjectId: s.subjectId } : {}),
  name: s.name.trim(),
  examDate: s.examDate || null,
})

const availabilityBody = (days) => DAYS.filter((day) => day in days).map((day) => ({ day, hours: Number(days[day]) }))

export const planBody = (form, { keepIds = false } = {}) => ({
  name: form.name.trim(),
  subjects: form.subjects.map((s) => subjectBody(s, keepIds)),
  availability: availabilityBody(form.days),
  startDate: form.startDate,
  endDate: addDays(form.startDate, Number(form.durationDays) - 1),
})

export const generationBody = (form) => ({
  ...(form.name.trim() ? { name: form.name.trim() } : {}),
  subjects: form.subjects.map((s) => subjectBody(s, false)),
  availability: availabilityBody(form.days),
  startDate: form.startDate,
  durationDays: Number(form.durationDays),
  ...aiOptions(form),
})

/** Preview sessions in the same shape as saved ones, so one timetable component shows both. */
export const previewSessions = (preview) =>
  preview.days.flatMap((day) =>
    day.sessions.map((item, index) => ({
      _id: `preview-${day.date}-${index}`,
      ...item.session,
      subject: { name: item.subjectName },
      resources: item.resources,
      status: null,
    })),
  )
