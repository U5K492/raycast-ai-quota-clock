export type UsageRow = {
  id: 'claude-code' | 'codex' | 'boundless'
  title: string
  detail: string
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
  sessionUsage: number
  sessionResetAt: string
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

function claudeRow(files: UsageRawSources['claude'], now: Date): UsageRow {
  const newest = [...files].sort((a, b) => b.mtimeMs - a.mtimeMs)[0]
  if (!newest) throw new Error('Claude Code usage file not found')
  const usage = JSON.parse(newest.contents) as ClaudeUsage
  const resetMs = Date.parse(usage.sessionResetAt) - now.getTime()
  const ageMs = now.getTime() - newest.mtimeMs
  const cache = ageMs >= 10 * 60_000 ? ` · cache ${formatCountdown(ageMs)}` : ''
  return {
    id: 'claude-code',
    title: 'Claude Code',
    detail: `${formatPercent(usage.sessionUsage)} · ${formatCountdown(resetMs)}${cache}`,
  }
}

function codexWindowLabel(minutes: number | undefined): string | null {
  if (!Number.isFinite(minutes) || !minutes || minutes <= 0) return null
  if (minutes % 1440 === 0) return `${minutes / 1440}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  return `${minutes}m`
}

function codexRow(contents: string, now: Date): UsageRow {
  const result = JSON.parse(contents) as CodexResult
  const limit = (result.rateLimitsByLimitId?.codex ?? result.rateLimits)?.primary
  if (!limit) throw new Error('Codex rate limit not found')
  const windowLabel = codexWindowLabel(limit.windowDurationMins)
  return {
    id: 'codex',
    title: windowLabel ? `Codex ${windowLabel}` : 'Codex',
    detail: `${formatPercent(limit.usedPercent)} · ${formatCountdown(limit.resetsAt * 1000 - now.getTime())}`,
  }
}

function boundlessRow(output: string, now: Date): UsageRow {
  const line = output.split(/\r?\n/)[0] ?? ''
  const usedMatch = /used \$(\d+(?:\.\d+)?)/.exec(line)
  const leftMatch = /left \$(\d+(?:\.\d+)?)/.exec(line)
  const untilMatch = /until ([^,\s]+)/.exec(line)
  if (!usedMatch || !leftMatch || !untilMatch) throw new Error('Boundless credits output not understood')
  const used = Number(usedMatch[1])
  const left = Number(leftMatch[1])
  const total = used + left
  const percentage = total > 0 ? (used / total) * 100 : 0
  const resetMs = Date.parse(untilMatch[1]) - now.getTime()
  return {
    id: 'boundless',
    title: 'Boundless',
    detail: `${formatPercent(percentage)} $${used.toFixed(2)} · ${formatCountdown(resetMs)}`,
  }
}

export function collectUsageRows(raw: UsageRawSources, now: Date): UsageRow[] {
  return [
    claudeRow(raw.claude, now),
    codexRow(raw.codex, now),
    boundlessRow(raw.boundless, now),
  ]
}
