import { useCallback, useEffect, useState } from 'react'

const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')
let accessToken = ''
let currentUser = null
let sessionVersion = 0
let refreshPending
let onSessionChange
const workspaceListeners = new Set()

export function watchSession(listener) {
  onSessionChange = listener
  return () => { if (onSessionChange === listener) onSessionChange = undefined }
}

export function applySession(session) {
  sessionVersion += 1
  accessToken = session?.accessToken || ''
  currentUser = session?.user || null
  onSessionChange?.(currentUser)
  return currentUser
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request(path, { method = 'GET', body, signal, auth = true } = {}) {
  const writable = method !== 'GET'
  const timeout = AbortSignal.timeout(70_000)
  let response
  try {
    response = await fetch(apiBase + path, {
      method,
      credentials: 'include',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        Accept: 'application/json',
        ...(writable ? { 'Content-Type': 'application/json', 'X-StartupReach-CSRF': '1' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(writable ? { body: JSON.stringify(body || {}) } : {}),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError(timeout.aborted ? 'The server is taking longer than expected. Try again.' : 'Could not reach optrix. Check your connection and try again.', 0, 'NETWORK')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload || !Object.hasOwn(payload, 'data')) {
    throw new ApiError(payload?.error?.message || 'The service is temporarily unavailable. Try again shortly.', response.status, payload?.error?.code)
  }
  return payload.data
}

export async function refreshSession() {
  if (!refreshPending) {
    const version = sessionVersion
    const rotate = async () => {
      if (version !== sessionVersion) return currentUser
      const session = await request('/auth/refresh', { method: 'POST', auth: false })
      return version === sessionVersion ? applySession(session) : currentUser
    }
    refreshPending = (navigator.locks
      ? navigator.locks.request('startupreach-refresh', rotate)
      : rotate()).catch((error) => {
        if (error.status === 401) return version === sessionVersion ? applySession(null) : currentUser
        throw error
      }).finally(() => { refreshPending = undefined })
  }
  return refreshPending
}

export async function api(path, settings = {}) {
  const token = accessToken
  async function run() {
    const data = await request(path, settings)
    if (settings.method && settings.method !== 'GET') {
      const changed = path.split('/')[1]
      const directoryChanged = changed === 'saved' || (changed === 'profile' && settings.method === 'PATCH')
      const outreachChanged = ['drafts', 'attempts', 'outreach'].includes(changed)
      if (directoryChanged || outreachChanged) {
        const affected = directoryChanged ? ['dashboard', 'founders', 'saved'] : ['dashboard', 'outreach', 'drafts']
        if (changed === 'profile') affected.push('profile')
        for (const listener of workspaceListeners) listener(affected)
      }
    }
    return data
  }
  try {
    return await run()
  } catch (error) {
    if (settings.auth === false || error.code !== 'AUTH_REQUIRED' || settings.signal?.aborted) throw error
    if (token !== accessToken && accessToken) return run()
    if (await refreshSession()) return run()
    throw error
  }
}

export function useResource(path, isPublic = false) {
  const [sequence, setSequence] = useState(0)
  const [state, setState] = useState({ data: null, error: null, waiting: true, path: null })
  const reload = useCallback(() => setSequence((value) => value + 1), [])
  useEffect(() => {
    const resource = path?.split('?')[0].split('/')[1]
    if (!resource || isPublic) return
    const onChange = (affected) => { if (affected.includes(resource)) reload() }
    workspaceListeners.add(onChange)
    return () => workspaceListeners.delete(onChange)
  }, [path, isPublic, reload])
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, { signal: controller.signal, auth: !isPublic }).then(
      (data) => { if (!controller.signal.aborted) setState({ data, error: null, waiting: false, path, sequence }) },
      (error) => { if (!controller.signal.aborted) setState({ data: null, error, waiting: false, path, sequence }) },
    )
    return () => controller.abort()
  }, [path, sequence, isPublic])
  if (state.path !== path || (state.error && state.sequence !== sequence)) return { data: null, error: null, waiting: Boolean(path), reload }
  return { ...state, refreshing: state.sequence !== sequence, reload }
}

export function useAction() {
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState('')

  async function run(action, success = '') {
    setWaiting(true)
    setError(null)
    setMessage('')
    try {
      const data = await action()
      if (success) setMessage(success)
      return data
    } catch (error) {
      setError(error)
      return undefined
    } finally {
      setWaiting(false)
    }
  }

  return { run, waiting, error, message }
}
