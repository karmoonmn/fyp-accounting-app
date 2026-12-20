const rawApiBase = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8080').trim().replace(/\/+$/, '')
export const API_BASE = /^https?:\/\//i.test(rawApiBase) ? rawApiBase : `https://${rawApiBase}`

function parseJsonSafe(text) {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { message: text }
  }
}

let currentCompanyId = null
export function setGlobalCompanyId(id) {
  currentCompanyId = id
}

function friendlyHttpFallback(status) {
  if (status === 401) return 'Your session has expired. Please log in again.'
  if (status === 403) return 'You do not have permission to perform this action.'
  if (status === 404) return 'The requested record could not be found.'
  if (status >= 500) return 'Something went wrong on the server. Please try again later.'
  return 'Unable to complete your request. Please try again.'
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: object, token?: string | null, companyId?: string | number | null }} [opts]
 */
export async function api(path, opts = {}) {
  const { method = 'GET', body, token, companyId } = opts
  const headers = { Accept: 'application/json' }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  const finalCompanyId = companyId || currentCompanyId
  if (finalCompanyId) {
    headers['X-Company-Id'] = String(finalCompanyId)
  }
  let res
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Unable to connect to the server. Please check your internet connection and try again.')
  }
  const text = await res.text()
  const data = parseJsonSafe(text)
  if (!res.ok) {
    const rawMsg = data && typeof data.message === 'string' ? data.message.trim() : ''
    const isGenericSpring =
      !rawMsg ||
      rawMsg === 'Internal Server Error' ||
      rawMsg.startsWith('No static resource') ||
      rawMsg.startsWith('Failed to convert')
    throw new Error(isGenericSpring ? friendlyHttpFallback(res.status) : rawMsg)
  }
  return data
}
