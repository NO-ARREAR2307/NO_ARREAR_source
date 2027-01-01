import { del, get, patch, post, put } from './api.js'

// Study Planner: the backend routes mounted at /api/study-plans. Every route is scoped to the signed-in student.
// Responses: { success, message, data, meta? }.

const BASE = '/study-plans'
const planUrl = (planId) => `${BASE}/${encodeURIComponent(planId)}`
const sessionUrl = (planId, sessionId) => `${planUrl(planId)}/sessions/${encodeURIComponent(sessionId)}`

// An AI timetable can take far longer than the shared 15 s timeout (the backend may try Gemini twice).
const GENERATE_TIMEOUT_MS = 200000

export const fetchPlans = async () => (await get(BASE, { params: { page: 1, limit: 50 } })).data ?? []
export const createPlan = async (body) => (await post(BASE, body)).data
export const updatePlan = async (planId, body) => (await put(planUrl(planId), body)).data
export const deletePlan = (planId) => del(planUrl(planId))

/** All sessions of a plan (the API pages them, 100 at a time). */
export async function fetchSessions(planId) {
  const fetchPage = (page) => get(`${planUrl(planId)}/sessions`, { params: { page, limit: 100 } })
  const first = await fetchPage(1)
  const items = [...(first.data ?? [])]
  for (let page = 2; page <= (first.meta?.totalPages ?? 1); page += 1) {
    items.push(...((await fetchPage(page)).data ?? []))
  }
  return items
}

export const createSession = async (planId, body) => (await post(`${planUrl(planId)}/sessions`, body)).data
export const updateSession = async (planId, sessionId, body) => (await put(sessionUrl(planId, sessionId), body)).data
export const setSessionStatus = async (planId, sessionId, status) =>
  (await patch(`${sessionUrl(planId, sessionId)}/status`, { status })).data
export const deleteSession = (planId, sessionId) => del(sessionUrl(planId, sessionId))

/** AI preview; saves nothing. */
export const generateTimetable = async (body) => (await post(`${BASE}/generate`, body, { timeout: GENERATE_TIMEOUT_MS })).data
