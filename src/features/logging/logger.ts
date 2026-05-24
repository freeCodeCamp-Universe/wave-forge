type LogArgs = unknown[]

const DEBUG_STORAGE_KEY = 'waveforge:debug'
const DEBUG_QUERY_PARAM = 'waveforgeDebug'

const readRuntimeDebugFlag = (): boolean => {
  if (typeof window === 'undefined') return false

  try {
    const query = new URLSearchParams(window.location.search)
    if (query.has(DEBUG_QUERY_PARAM)) return true

    return window.localStorage.getItem(DEBUG_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

const isEnvDebugEnabled = (): boolean => import.meta.env.VITE_WAVEFORGE_DEBUG_LOGS === 'true'

const isTestEnvironment = (): boolean =>
  import.meta.env.MODE === 'test' || import.meta.env.VITEST === 'true'

const shouldLogDebug = (): boolean => {
  if (isEnvDebugEnabled() || readRuntimeDebugFlag()) return true
  if (import.meta.env.PROD || isTestEnvironment()) return false

  return import.meta.env.DEV
}

export const debug = (...args: LogArgs): void => {
  if (!shouldLogDebug()) return
  console.debug(...args)
}

export const warn = (...args: LogArgs): void => {
  console.warn(...args)
}

export const error = (...args: LogArgs): void => {
  console.error(...args)
}

export const logger = {
  debug,
  warn,
  error,
}
