/**
 * Marks any active AI chat pending actions in sessionStorage as completed
 * so the chat UI disables already-executed action cards.
 */
export function markPendingActionsCompleted() {
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key && (key.startsWith('pending_action_') || key.startsWith('floating_pending_action_'))) {
        const val = sessionStorage.getItem(key)
        if (val) {
          const action = JSON.parse(val)
          if (action && !action.status) {
            action.status = 'completed'
            sessionStorage.setItem(key, JSON.stringify(action))
          }
        }
      }
    }
  } catch (e) {
    console.error('Failed to update pending action status', e)
  }
}
