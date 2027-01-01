import { useCallback, useState } from 'react'

// The unconfirmed AI preview (and how far saving it got) survives a page refresh in this browser tab.
const keyFor = (userId) => `noarrear:study-draft:${userId}`

const read = (userId) => {
  try {
    return JSON.parse(sessionStorage.getItem(keyFor(userId)))
  } catch {
    return null
  }
}

/** [draft, setDraft] where draft is { preview, form, planId } or null. */
export default function usePlanDraft(userId) {
  const [state, setState] = useState(() => ({ userId, draft: read(userId) }))
  // The profile can arrive after the first render.
  if (state.userId !== userId) setState({ userId, draft: read(userId) })

  const setDraft = useCallback((draft) => {
    setState({ userId, draft })
    try {
      if (draft) sessionStorage.setItem(keyFor(userId), JSON.stringify(draft))
      else sessionStorage.removeItem(keyFor(userId))
    } catch {
      // Storage unavailable: the draft stays in memory only.
    }
  }, [userId])

  return [state.draft, setDraft]
}
