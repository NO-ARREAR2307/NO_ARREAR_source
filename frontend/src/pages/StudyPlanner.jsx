import { CalendarPlus, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Select, SkeletonText, StatusMessage } from '../components/ui'
import ConfirmDeleteModal from '../components/planner/ConfirmDeleteModal.jsx'
import GenerateForPlanModal from '../components/planner/GenerateForPlanModal.jsx'
import PlanForm from '../components/planner/PlanForm.jsx'
import SessionModal from '../components/planner/SessionModal.jsx'
import Timetable from '../components/planner/Timetable.jsx'
import useAuth from '../hooks/useAuth.js'
import useNotifications from '../hooks/useNotifications.js'
import usePlanDraft from '../hooks/usePlanDraft.js'
import { fetchSavedSets } from '../services/savedQuestionService.js'
import * as api from '../services/studyPlanService.js'
import {
  clampDate, errorText, formatDate, generationBody, planBody, previewSessions, sortSessions, today,
} from '../utils/studyPlanner.js'

function StudyPlanner() {
  const { user } = useAuth()
  const refreshNotifications = useNotifications()?.refresh
  const [draft, setDraft] = usePlanDraft(user?._id || user?.id || '')

  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState({ loading: true, error: '' })
  const [planId, setPlanId] = useState('')
  const [loaded, setLoaded] = useState({ planId: '', sessions: [], error: '' })
  const [reloadKey, setReloadKey] = useState(0)
  const [mode, setMode] = useState('view') // 'view' | 'new' | 'edit'
  const [busy, setBusy] = useState('') // '' | 'generate' | 'save'
  const [formError, setFormError] = useState('')
  const [lastForm, setLastForm] = useState(null)
  const [suggestions, setSuggestions] = useState([])
  const [modal, setModal] = useState(null)
  const [pendingId, setPendingId] = useState('')
  const [progress, setProgress] = useState(null) // { done, total } while saving an AI preview
  const [notice, setNotice] = useState(null)
  const alive = useRef(true)

  const plan = plans.find((p) => p._id === planId)
  const sessionsLoading = Boolean(planId) && loaded.planId !== planId
  const sessions = loaded.planId === planId ? loaded.sessions : []

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const [plansKey, setPlansKey] = useState(0)
  useEffect(() => {
    let cancelled = false
    api.fetchPlans()
      .then((list) => {
        if (cancelled) return
        setPlans(list)
        setPlanId((current) => (list.some((p) => p._id === current) ? current : list[0]?._id ?? ''))
        setPlansState({ loading: false, error: '' })
      })
      .catch((error) => !cancelled && setPlansState({ loading: false, error: errorText(error) }))
    return () => { cancelled = true }
  }, [plansKey])

  const loadPlans = () => {
    setPlansState({ loading: true, error: '' })
    setPlansKey((n) => n + 1)
  }

  // Academic subjects the student already has saved questions for (optional shortcut; failures are ignored).
  useEffect(() => {
    let cancelled = false
    fetchSavedSets({ page: 1, limit: 50 })
      .then(({ items }) => {
        if (cancelled) return
        const found = new Map(items.filter((i) => i.subject?.name).map((i) => [i.subject._id, { subjectId: i.subject._id, name: i.subject.name }]))
        setSuggestions([...found.values()])
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!planId) return undefined
    let cancelled = false
    api.fetchSessions(planId)
      .then((list) => !cancelled && setLoaded({ planId, sessions: sortSessions(list), error: '' }))
      .catch((error) => !cancelled && setLoaded({ planId, sessions: [], error: errorText(error) }))
    return () => { cancelled = true }
  }, [planId, reloadKey])

  const reloadSessions = () => {
    setLoaded({ planId: '', sessions: [], error: '' })
    setReloadKey((n) => n + 1)
  }
  const changeSessions = (update) => setLoaded((prev) => ({ ...prev, sessions: sortSessions(update(prev.sessions)) }))
  const closeModal = useCallback(() => setModal(null), [])
  const openMode = (next) => {
    setMode(next)
    setFormError('')
    setNotice(null)
  }

  // ----- plans -----
  const handleGenerate = async (form) => {
    setBusy('generate')
    setFormError('')
    setNotice(null)
    setLastForm(form)
    try {
      const preview = await api.generateTimetable(generationBody(form))
      if (!alive.current) return
      setDraft({ preview, planId: null })
      setMode('view')
    } catch (error) {
      setFormError(errorText(error))
    } finally {
      setBusy('')
    }
  }

  const handleGenerateForPlan = async (body) => {
    const preview = await api.generateTimetable(body)
    if (!alive.current) return
    setDraft({ preview, planId: body.planId })
    setModal(null)
    setNotice(null)
  }

  const handlePlanSubmit = async (form) => {
    setBusy('save')
    setFormError('')
    try {
      const saved = mode === 'edit'
        ? await api.updatePlan(plan._id, planBody(form, { keepIds: true }))
        : await api.createPlan(planBody(form))
      setPlans((list) => (mode === 'edit' ? list.map((p) => (p._id === saved._id ? saved : p)) : [saved, ...list]))
      setPlanId(saved._id)
      if (mode === 'edit') reloadSessions() // subject names may have changed
      setMode('view')
      setLastForm(null)
      setNotice({ variant: 'success', text: mode === 'edit' ? 'Plan updated.' : 'Plan created. Add your first session.' })
      refreshNotifications?.()
    } catch (error) {
      setFormError(errorText(error))
    } finally {
      setBusy('')
    }
  }

  const handleDeletePlan = async () => {
    await api.deletePlan(plan._id)
    const rest = plans.filter((p) => p._id !== plan._id)
    setPlans(rest)
    setPlanId(rest[0]?._id ?? '')
    if (draft?.planId === plan._id) setDraft(null)
    setModal(null)
    setNotice({ variant: 'success', text: 'Plan deleted.' })
    refreshNotifications?.()
  }

  // ----- confirm and save an AI preview -----
  // Saving is one request per session. If it stops part way, running it again skips what is already saved.
  const confirmPreview = async () => {
    const { preview } = draft
    setBusy('save')
    setNotice(null)
    let targetId = draft.planId
    try {
      let target
      if (targetId) {
        target = (await api.fetchPlans()).find((p) => p._id === targetId)
        if (!target) throw new Error('This plan no longer exists. Discard the preview and generate it again.')
      } else {
        target = await api.createPlan(preview.plan)
        targetId = target._id
        setPlans((list) => [target, ...list])
      }
      setDraft({ preview, planId: targetId, started: true })

      const existing = new Set((await api.fetchSessions(targetId)).map((s) => `${s.date} ${s.startTime}`))
      const subjectIds = new Map(target.subjects.map((s) => [s.name.toLowerCase(), s._id]))
      const items = preview.days.flatMap((day) => day.sessions)
      let done = 0
      for (const { session, subjectName } of items) {
        if (!alive.current) return // left the page: the draft keeps the plan id, so saving can be resumed
        if (!existing.has(`${session.date} ${session.startTime}`)) {
          const subjectId = session.subjectId ?? subjectIds.get(subjectName.toLowerCase())
          await api.createSession(targetId, { ...session, subjectId })
        }
        done += 1
        setProgress({ done, total: items.length })
      }

      setDraft(null)
      setLastForm(null)
      setNotice({ variant: 'success', text: `Timetable saved with ${items.length} sessions.` })
    } catch (error) {
      const wait = error?.status === 429 ? ' Wait about 15 minutes, then choose “Resume saving”.' : ' Choose “Resume saving” to continue.'
      setNotice({ variant: 'error', text: targetId ? `Saving stopped. ${errorText(error)}${wait}` : errorText(error) })
    } finally {
      if (alive.current) {
        if (targetId) {
          setPlanId(targetId)
          reloadSessions()
        }
        setProgress(null)
        setBusy('')
        refreshNotifications?.()
      }
    }
  }

  // ----- sessions -----
  const saveSession = async (body) => {
    const { session } = modal
    const saved = session
      ? await api.updateSession(planId, session._id, body)
      : await api.createSession(planId, body)
    changeSessions((list) => (session ? list.map((s) => (s._id === saved._id ? saved : s)) : [...list, saved]))
    setModal(null)
    setNotice({ variant: 'success', text: session ? 'Session updated.' : 'Session added.' })
    refreshNotifications?.()
  }

  const removeSession = async () => {
    const { session } = modal
    await api.deleteSession(planId, session._id)
    changeSessions((list) => list.filter((s) => s._id !== session._id))
    setModal(null)
    setNotice({ variant: 'success', text: 'Session deleted.' })
    refreshNotifications?.()
  }

  const actions = {
    edit: (session) => setModal({ kind: 'session', session }),
    reschedule: (session) => setModal({ kind: 'session', session, reschedule: true }),
    remove: (session) => setModal({ kind: 'delete-session', session }),
    toggle: async (session) => {
      setPendingId(session._id)
      setNotice(null)
      try {
        const saved = await api.setSessionStatus(planId, session._id, session.status === 'completed' ? 'pending' : 'completed')
        changeSessions((list) => list.map((s) => (s._id === saved._id ? saved : s)))
        refreshNotifications?.()
      } catch (error) {
        setNotice({ variant: 'error', text: errorText(error) })
      } finally {
        setPendingId('')
      }
    },
  }

  const preview = draft?.preview
  const previewList = useMemo(() => (preview ? previewSessions(preview) : []), [preview])
  const completed = sessions.filter((s) => s.status === 'completed').length
  const addSession = (date) => setModal({ kind: 'session', date: date ?? clampDate(today(), plan.startDate, plan.endDate) })

  let content
  if (preview) {
    content = (
      <Card
        className="section"
        variant="accent"
        title={`Preview: ${preview.plan.name}`}
        subtitle={`${preview.totalSessions} sessions, ${formatDate(preview.range.from)} to ${formatDate(preview.range.to)}. Nothing is saved until you confirm.`}
      >
        {preview.warnings?.map((warning) => <Alert key={warning} variant="info">{warning}</Alert>)}
        {preview.totalSessions > 200 && (
          <Alert variant="info">This is a large timetable. Saving may pause at the server’s request limit; you can resume after 15 minutes.</Alert>
        )}
        <Timetable sessions={previewList} from={preview.range.from} to={preview.range.to} />
        {progress && (
          <div className="planner-progress" role="status">
            <progress value={progress.done} max={progress.total} />
            <span>Saving session {progress.done} of {progress.total}</span>
          </div>
        )}
        <div className="stack-row planner-preview__actions">
          <Button loading={busy === 'save'} onClick={confirmPreview}>
            {draft.started ? 'Resume saving' : 'Confirm and save'}
          </Button>
          <Button variant="outline" disabled={Boolean(busy)} onClick={() => {
            // A new plan that was partly saved stays in the list; only the unsaved preview is dropped.
            setDraft(null)
            setNotice(null)
            if (!draft.planId) setMode('new')
          }}>
            {draft.started ? 'Discard the unsaved sessions' : 'Discard preview'}
          </Button>
        </div>
      </Card>
    )
  } else if (mode === 'new' || mode === 'edit') {
    content = (
      <Card className="section" title={mode === 'edit' ? 'Edit plan' : 'New study plan'}>
        <PlanForm
          key={mode === 'edit' ? plan._id : 'new'}
          plan={mode === 'edit' ? plan : undefined}
          initialForm={mode === 'new' ? lastForm : undefined}
          suggestions={suggestions}
          busy={busy}
          error={formError}
          onGenerate={handleGenerate}
          onSubmit={handlePlanSubmit}
          onCancel={() => { openMode('view'); setLastForm(null) }}
        />
      </Card>
    )
  } else if (plansState.loading) {
    content = <Card className="section"><StatusMessage state="loading" title="Loading your study plans" /></Card>
  } else if (plansState.error) {
    content = <Card className="section"><StatusMessage state="error" title="Couldn’t load your study plans" text={plansState.error} onRetry={loadPlans} /></Card>
  } else if (!plan) {
    content = (
      <Card className="section">
        <div className="status status--empty">
          <p className="status__title">No study plan yet</p>
          <p className="muted">Add your subjects and free hours, then let the AI draft a timetable or build one yourself.</p>
          <Button onClick={() => openMode('new')}><CalendarPlus size={16} aria-hidden="true" /> Create a study plan</Button>
        </div>
      </Card>
    )
  } else {
    content = (
      <>
        <Card
          className="section"
          title={plan.name}
          subtitle={`${formatDate(plan.startDate)} to ${formatDate(plan.endDate)} (${plan.durationDays} days)`}
          actions={
            <>
              <button type="button" className="icon-btn" title="Edit plan" aria-label="Edit plan" onClick={() => openMode('edit')}><Pencil size={17} /></button>
              <button type="button" className="icon-btn" title="Delete plan" aria-label="Delete plan" onClick={() => setModal({ kind: 'delete-plan' })}><Trash2 size={17} /></button>
            </>
          }
        >
          {plans.length > 1 && (
            <Select label="Study plan" value={planId} onChange={(e) => e.target.value && setPlanId(e.target.value)} options={plans.map((p) => ({ value: p._id, label: p.name }))} />
          )}
          <ul className="planner-subjects">
            {plan.subjects.map((s) => (
              <li key={s._id}><strong>{s.name}</strong>{s.examDate ? ` exam ${formatDate(s.examDate)}` : ''}</li>
            ))}
          </ul>
          {!sessionsLoading && !loaded.error && sessions.length > 0 && (
            <div className="planner-progress">
              <progress value={completed} max={sessions.length} aria-label="Sessions completed" />
              <span>{completed} completed, {sessions.length - completed} pending</span>
            </div>
          )}
        </Card>

        <Card className="section">
          <div className="stack-row planner-tools">
            <Button size="sm" onClick={() => addSession()} disabled={sessionsLoading}><Plus size={16} aria-hidden="true" /> Add session</Button>
            <Button size="sm" variant="outline" onClick={() => setModal({ kind: 'generate' })} disabled={sessionsLoading}><Sparkles size={16} aria-hidden="true" /> Generate with AI</Button>
          </div>
          {sessionsLoading ? (
            <div role="status" aria-label="Loading sessions"><SkeletonText lines={6} /></div>
          ) : loaded.error ? (
            <StatusMessage state="error" title="Couldn’t load the sessions" text={loaded.error} onRetry={reloadSessions} />
          ) : (
            <>
              {sessions.length === 0 && <Alert variant="info">This plan has no sessions yet. Add one, or generate them with AI.</Alert>}
              <Timetable key={`${plan._id}-${plan.startDate}-${plan.endDate}`} sessions={sessions} from={plan.startDate} to={plan.endDate} actions={actions} pendingId={pendingId} onAdd={addSession} />
            </>
          )}
        </Card>
      </>
    )
  }

  return (
    <div className="planner">
      <header className="page-head planner-head">
        <div>
          <h1 className="page-head__title">Study planner</h1>
          <p className="muted">Plan your revision around your exams and keep track of what you have finished.</p>
        </div>
        {!preview && mode === 'view' && plan && (
          <Button onClick={() => openMode('new')}><CalendarPlus size={16} aria-hidden="true" /> New plan</Button>
        )}
      </header>

      {notice && <div className="section"><Alert variant={notice.variant}>{notice.text}</Alert></div>}
      {content}

      {modal?.kind === 'session' && plan && (
        <SessionModal plan={plan} session={modal.session} date={modal.date} reschedule={modal.reschedule} onSave={saveSession} onClose={closeModal} />
      )}
      {modal?.kind === 'generate' && plan && <GenerateForPlanModal plan={plan} onGenerate={handleGenerateForPlan} onClose={closeModal} />}
      {modal?.kind === 'delete-session' && (
        <ConfirmDeleteModal title="Delete session" text={`Delete the ${modal.session.subject.name} session on ${formatDate(modal.session.date)} at ${modal.session.startTime}?`} onConfirm={removeSession} onClose={closeModal} />
      )}
      {modal?.kind === 'delete-plan' && plan && (
        <ConfirmDeleteModal title="Delete plan" text={`Delete “${plan.name}” and all its sessions? This cannot be undone.`} onConfirm={handleDeletePlan} onClose={closeModal} />
      )}
    </div>
  )
}

export default StudyPlanner
