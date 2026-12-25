export type UsageRow = {
  id: 'claude-code' | 'codex' | 'boundless'
  title: string
  detail: string
}

export type QuotaPreferences = {
  showClaude?: boolean
  showCodex?: boolean
  showBoundless?: boolean
  claudeWindow?: 'auto' | '5h' | 'weekly'
}

export function isSourceEnabled(value: boolean | undefined): boolean {
  return value !== false
}

export type UsageRawSources = {
  claude: Array<{
    path: string
    mtimeMs: number
    contents: string
  }>
  codex: string
  boundless: string
}

type ClaudeUsage = {
  sessionUsage?: unknown
  sessionResetAt?: unknown
  weeklyUsage?: unknown
  weeklyResetAt?: unknown
}

type CodexRateLimit = {
  usedPercent: number
  resetsAt: number
  windowDurationMins?: number
}

type CodexResult = {
  rateLimitsByLimitId?: {
    codex?: {
      primary?: CodexRateLimit
    }
  }
  rateLimits?: {
    primary?: CodexRateLimit
  }
}

const UNAVAILABLE = '取得不可'
const WAITING = '更新待ち'

function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0%'
  const rounded = Math.round(value)
  if (rounded === 0) return '<1%'
  return `${rounded}%`
}

export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m'
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`
  }
  const totalHours = Math.ceil(ms / 3_600_000)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`
}

function unavailableRow(id: UsageRow['id'], title: string): UsageRow {
  return { id, title, detail: UNAVAILABLE }
}

function validPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

function validTimestampMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15
}

function parseDateMs(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type ClaudeWindow = {
  percent: number
  resetAtMs: number
}

function claudeWindowPair(
  usage: Partial<ClaudeUsage>,
  usageKey: 'sessionUsage' | 'weeklyUsage',
  resetKey: 'sessionResetAt' | 'weeklyResetAt',
): ClaudeWindow | null {
  const percent = usage[usageKey]
  const resetAtMs = parseDateMs(usage[resetKey])
  if (!validPercent(percent) || resetAtMs === null) return null
  return { percent, resetAtMs }
}

function claudeRow(files: unknown, now: Date, windowPreference: 'auto' | '5h' | 'weekly' = 'auto'): UsageRow {
  const selectedTitle = windowPreference === '5h' ? 'Claude Code 5h' : windowPreference === 'weekly' ? 'Claude Code 7d' : 'Claude Code'
  if (!Array.isArray(files) || files.length === 0) return unavailableRow('claude-code', selectedTitle)
  const newest = [...files]
    .filter((file) => isObject(file) && typeof file.contents === 'string' && validTimestampMs(file.mtimeMs))
    .sort((a, b) => Number(b.mtimeMs) - Number(a.mtimeMs))[0]
  if (!newest) return unavailableRow('claude-code', selectedTitle)
  let usage: unknown
  try {
    usage = JSON.parse(newest.contents as string)
  } catch {
    return unavailableRow('claude-code', selectedTitle)
  }
  if (!isObject(usage)) return unavailableRow('claude-code', selectedTitle)
  const typed = usage as Partial<ClaudeUsage>
  const session = claudeWindowPair(typed, 'sessionUsage', 'sessionResetAt')
  const weekly = claudeWindowPair(typed, 'weeklyUsage', 'weeklyResetAt')
  let chosen: ClaudeWindow | null = null
  let title = 'Claude Code'
  if (windowPreference === '5h') {
    chosen = session
    title = 'Claude Code 5h'
  } else if (windowPreference === 'weekly') {
    chosen = weekly
    title = 'Claude Code 7d'
  } else if (session) {
    chosen = session
    title = 'Claude Code 5h'
  } else if (weekly) {
    chosen = weekly
    title = 'Claude Code 7d'
  }
  if (!chosen) return unavailableRow('claude-code', title)
  const resetMs = chosen.resetAtMs - now.getTime()
  const ageMs = now.getTime() - Number(newest.mtimeMs)
  const cache = ageMs >= 10 * 60_000 ? ` · cache ${formatCountdown(ageMs)}` : ''
  if (resetMs <= 0) return { id: 'claude-code', title, detail: `${WAITING}${cache}` }
  return {
    id: 'claude-code',
    title,
    detail: `${formatPercent(chosen.percent)} · ${formatCountdown(resetMs)}${cache}`,
  }
}

function codexWindowLabel(minutes: unknown): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null
  if (minutes % 1440 === 0) return `${minutes / 1440}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  return `${minutes}m`
}

function codexRow(contents: unknown, now: Date): UsageRow {
  if (typeof contents !== 'string' || contents === '') return unavailableRow('codex', 'Codex')
  let result: unknown
  try {
    result = JSON.parse(contents)
  } catch {
    return unavailableRow('codex', 'Codex')
  }
  if (!isObject(result)) return unavailableRow('codex', 'Codex')
  const typed = result as CodexResult
  const limit = (typed.rateLimitsByLimitId?.codex ?? typed.rateLimits)?.primary
  if (!isObject(limit)) return unavailableRow('codex', 'Codex')
  const typedLimit = limit as Partial<CodexRateLimit>
  const windowLabel = codexWindowLabel(typedLimit.windowDurationMins)
  const title = windowLabel ? `Codex ${windowLabel}` : 'Codex'
  const usedPercent = typedLimit.usedPercent
  const resetsAt = typedLimit.resetsAt
  if (!validPercent(usedPercent) || typeof resetsAt !== 'number') {
    return unavailableRow('codex', title)
  }
  const resetsAtMs = resetsAt * 1000
  if (!validTimestampMs(resetsAtMs)) return unavailableRow('codex', title)
  const resetMs = resetsAtMs - now.getTime()
  if (resetMs <= 0) return { id: 'codex', title, detail: WAITING }
  return {
    id: 'codex',
    title,
    detail: `${formatPercent(usedPercent)} · ${formatCountdown(resetMs)}`,
  }
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false
  return Number.isFinite(Date.parse(value))
}

function boundlessRow(output: unknown, now: Date): UsageRow {
  const title = 'Boundless'
  if (typeof output !== 'string' || output === '') return unavailableRow('boundless', title)
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return unavailableRow('boundless', title)
  }
  if (!isObject(parsed) || !isObject(parsed.plan)) return unavailableRow('boundless', title)
  const used = parsed.plan.used
  const left = parsed.plan.left
  const periodEnd = parsed.plan.period_end
  if (typeof used !== 'number' || !Number.isFinite(used) || used < 0) return unavailableRow('boundless', title)
  if (typeof left !== 'number' || !Number.isFinite(left) || left < 0) return unavailableRow('boundless', title)
  const total = used + left
  if (!Number.isFinite(total) || total <= 0) return unavailableRow('boundless', title)
  if (!isIsoDate(periodEnd)) return unavailableRow('boundless', title)
  const resetAtMs = Date.parse(periodEnd)
  const resetMs = resetAtMs - now.getTime()
  if (resetMs <= 0) return { id: 'boundless', title, detail: WAITING }
  const percentage = (used / total) * 100
  return {
    id: 'boundless',
    title,
    detail: `${formatPercent(percentage)} $${used.toFixed(2)} · ${formatCountdown(resetMs)}`,
  }
}

function safeRow(build: () => UsageRow, id: UsageRow['id'], title: string): UsageRow {
  try {
    return build()
  } catch {
    return unavailableRow(id, title)
  }
}

export function collectUsageRows(
  raw: UsageRawSources,
  now: Date,
  preferences?: QuotaPreferences,
): UsageRow[] {
  const sources = (raw ?? {}) as Partial<UsageRawSources>
  const rows: UsageRow[] = []
  if (isSourceEnabled(preferences?.showClaude)) {
    rows.push(safeRow(() => claudeRow(sources.claude, now, preferences?.claudeWindow), 'claude-code', 'Claude Code'))
  }
  if (isSourceEnabled(preferences?.showCodex)) {
    rows.push(safeRow(() => codexRow(sources.codex, now), 'codex', 'Codex'))
  }
  if (isSourceEnabled(preferences?.showBoundless)) {
    rows.push(safeRow(() => boundlessRow(sources.boundless, now), 'boundless', 'Boundless'))
  }
  return rows
}
