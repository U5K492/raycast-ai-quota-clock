import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectUsageRows, formatCountdown, type UsageRawSources } from '../src/usage'

const NOW = new Date('2027-01-22T03:00:00.000Z')

function claudeFile(percentage: number, mtime: Date, resetAt: string) {
  return {
    path: `/Users/u/.cache/ccstatusline/usage-${mtime.toISOString().replaceAll(/[-:.TZ]/g, '')}.json`,
    mtimeMs: mtime.getTime(),
    contents: JSON.stringify({ sessionUsage: percentage, sessionResetAt: resetAt }),
  }
}

const codexResetsAt = Date.parse('2027-01-23T06:00:00.000Z') / 1000

const raw: UsageRawSources = {
  claude: [
    claudeFile(11, new Date('2027-01-22T02:00:00.000Z'), '2027-01-22T03:30:00.000Z'),
    claudeFile(37, new Date('2027-01-22T02:55:00.000Z'), '2027-01-22T05:15:00.000Z'),
  ],
  codex: JSON.stringify({
    rateLimitsByLimitId: {
      codex: {
        primary: { usedPercent: 42, resetsAt: codexResetsAt, windowDurationMins: 10080 },
      },
    },
  }),
  boundless: 'plan: Pro, used $25.1250, left $74.8750, until 2027-01-24T06:21:31.000Z, overage off\nextra line',
}

test('生データから Claude Code / Codex / Boundless の 3 行を組み立てる', () => {
  assert.deepEqual(collectUsageRows(raw, NOW), [
    {
      id: 'claude-code',
      title: 'Claude Code',
      detail: '37% · 2h 15m',
    },
    {
      id: 'codex',
      title: 'Codex 7d',
      detail: '42% · 1d 3h',
    },
    {
      id: 'boundless',
      title: 'Boundless',
      detail: '25% $25.13 · 2d 4h',
    },
  ])
})

test('Claude Code は古いキャッシュを 10 分以上たったときだけ表示する', () => {
  const staleRaw: UsageRawSources = {
    ...raw,
    claude: [
      claudeFile(11, new Date('2027-01-22T01:50:00.000Z'), '2027-01-22T03:30:00.000Z'),
      claudeFile(37, new Date('2027-01-22T01:00:00.000Z'), '2027-01-22T05:15:00.000Z'),
    ],
  }

  assert.deepEqual(collectUsageRows(staleRaw, NOW)[0], {
    id: 'claude-code',
    title: 'Claude Code',
    detail: '11% · 30m · cache 1h 10m',
  })
})

test('Codex は rateLimitsByLimitId.codex が無ければ rateLimits.primary を使う', () => {
  const fallbackRaw: UsageRawSources = {
    ...raw,
    codex: JSON.stringify({
      rateLimits: {
        primary: { usedPercent: 8, resetsAt: codexResetsAt, windowDurationMins: 300 },
      },
    }),
  }

  assert.deepEqual(collectUsageRows(fallbackRaw, NOW)[1], {
    id: 'codex',
    title: 'Codex 5h',
    detail: '8% · 1d 3h',
  })
})

test('Codex の windowDurationMins が無ければタイトルは Codex のまま', () => {
  const unknownWindowRaw: UsageRawSources = {
    ...raw,
    codex: JSON.stringify({
      rateLimitsByLimitId: {
        codex: { primary: { usedPercent: 8, resetsAt: codexResetsAt } },
      },
    }),
  }

  assert.deepEqual(collectUsageRows(unknownWindowRaw, NOW)[1], {
    id: 'codex',
    title: 'Codex',
    detail: '8% · 1d 3h',
  })
})

test('0 でない小さい割合は 0% に丸めない', () => {
  const tinyRaw: UsageRawSources = {
    ...raw,
    claude: [claudeFile(0.4, new Date('2027-01-22T02:59:00.000Z'), '2027-01-22T03:30:00.000Z')],
  }

  assert.equal(collectUsageRows(tinyRaw, NOW)[0].detail, '<1% · 30m')
})

test('formatCountdown は分を切り上げて h/m と d/h の境界を切り替える', () => {
  const cases: [number, string][] = [
    [-1, '0m'],
    [0, '0m'],
    [1, '1m'],
    [60_000, '1m'],
    [60_001, '2m'],
    [8_100_000, '2h 15m'],
    [3_599_999, '1h'],
    [3_600_000, '1h'],
    [3_600_001, '1h 1m'],
    [86_339_999, '23h 59m'],
    [86_399_999, '1d'],
    [86_400_000, '1d'],
    [86_400_001, '1d 1h'],
    [259_200_000, '3d'],
  ]

  for (const [ms, expected] of cases) {
    assert.equal(formatCountdown(ms), expected, `${ms} ms`)
  }
})
