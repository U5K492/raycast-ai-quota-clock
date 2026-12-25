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
  boundless: JSON.stringify({
    plan: { used: 25.125, left: 74.875, period_end: '2027-01-24T06:21:31.000Z' },
  }),
}

test('生データから Claude Code / Codex / Boundless の 3 行を組み立てる', () => {
  assert.deepEqual(collectUsageRows(raw, NOW), [
    {
      id: 'claude-code',
      title: 'Claude Code 5h',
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
    title: 'Claude Code 5h',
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

function detailById(rows: ReturnType<typeof collectUsageRows>, id: string): string {
  return rows.find((row) => row.id === id)?.detail ?? ''
}

test('Claude Code のファイルが無くても他の 2 行は取得できる', () => {
  const missingClaudeRaw: UsageRawSources = { ...raw, claude: [] }

  const rows = collectUsageRows(missingClaudeRaw, NOW)

  assert.deepEqual(rows, [
    { id: 'claude-code', title: 'Claude Code', detail: '取得不可' },
    { id: 'codex', title: 'Codex 7d', detail: '42% · 1d 3h' },
    { id: 'boundless', title: 'Boundless', detail: '25% $25.13 · 2d 4h' },
  ])
})

test('空入力の行だけ取得不可にして他の行は残す', () => {
  const emptyRaw: UsageRawSources = { ...raw, codex: '', boundless: '' }

  const rows = collectUsageRows(emptyRaw, NOW)

  assert.equal(detailById(rows, 'claude-code'), '37% · 2h 15m')
  assert.deepEqual(rows[1], { id: 'codex', title: 'Codex', detail: '取得不可' })
  assert.deepEqual(rows[2], { id: 'boundless', title: 'Boundless', detail: '取得不可' })
})

test('壊れた JSON や null の行だけ取得不可になる', () => {
  const brokenRaw: UsageRawSources = {
    claude: [{ path: '/x.json', mtimeMs: NOW.getTime(), contents: 'null' }],
    codex: 'null',
    boundless: 'not a valid output',
  }

  const rows = collectUsageRows(brokenRaw, NOW)

  assert.deepEqual(rows, [
    { id: 'claude-code', title: 'Claude Code', detail: '取得不可' },
    { id: 'codex', title: 'Codex', detail: '取得不可' },
    { id: 'boundless', title: 'Boundless', detail: '取得不可' },
  ])
})

test('malformed な JSON 文字列の行だけ取得不可にして他の行は影響を受けない', () => {
  const malformedRaw: UsageRawSources = { ...raw, codex: '{' }

  const rows = collectUsageRows(malformedRaw, NOW)

  assert.equal(detailById(rows, 'claude-code'), '37% · 2h 15m')
  assert.equal(detailById(rows, 'codex'), '取得不可')
  assert.equal(detailById(rows, 'boundless'), '25% $25.13 · 2d 4h')
})

test('欠けている raw フィールドや null でも行ごとに取得不可を返す', () => {
  const nullRaw = { claude: null, codex: null, boundless: null } as unknown as UsageRawSources

  const rows = collectUsageRows(nullRaw, NOW)

  assert.deepEqual(rows.map((row) => row.detail), ['取得不可', '取得不可', '取得不可'])
})

test('数値でない割合は取得不可になる', () => {
  const invalidRaw: UsageRawSources = {
    claude: [
      {
        path: '/x.json',
        mtimeMs: NOW.getTime(),
        contents: JSON.stringify({ sessionUsage: '37', sessionResetAt: '2027-01-22T05:15:00.000Z' }),
      },
    ],
    codex: JSON.stringify({
      rateLimits: { primary: { usedPercent: '42', resetsAt: codexResetsAt } },
    }),
    boundless: raw.boundless,
  }

  const rows = collectUsageRows(invalidRaw, NOW)

  assert.equal(detailById(rows, 'claude-code'), '取得不可')
  assert.equal(detailById(rows, 'codex'), '取得不可')
  assert.equal(detailById(rows, 'boundless'), '25% $25.13 · 2d 4h')
})

test('範囲外や NaN の割合は取得不可になる', () => {
  const negativeRaw: UsageRawSources = {
    ...raw,
    claude: [
      {
        path: '/x.json',
        mtimeMs: NOW.getTime(),
        contents: JSON.stringify({ sessionUsage: -1, sessionResetAt: '2027-01-22T05:15:00.000Z' }),
      },
    ],
    codex: JSON.stringify({
      rateLimits: { primary: { usedPercent: null, resetsAt: codexResetsAt } },
    }),
  }

  assert.equal(detailById(collectUsageRows(negativeRaw, NOW), 'claude-code'), '取得不可')
  assert.equal(detailById(collectUsageRows(negativeRaw, NOW), 'codex'), '取得不可')
})

test('不正な日時の行だけ取得不可になる', () => {
  const invalidDateRaw: UsageRawSources = {
    claude: [
      {
        path: '/x.json',
        mtimeMs: NOW.getTime(),
        contents: JSON.stringify({ sessionUsage: 37, sessionResetAt: 'not-a-date' }),
      },
    ],
    codex: JSON.stringify({
      rateLimits: { primary: { usedPercent: 42, resetsAt: Number.NaN } },
    }),
    boundless: JSON.stringify({
      plan: { used: 25.125, left: 74.875, period_end: 'not-a-date' },
    }),
  }

  const rows = collectUsageRows(invalidDateRaw, NOW)

  assert.deepEqual(rows.map((row) => row.detail), ['取得不可', '取得不可', '取得不可'])
})

test('リセット時刻を過ぎた行は古い割合ではなく更新待ちを表示する', () => {
  const expiredRaw: UsageRawSources = {
    claude: [
      claudeFile(37, new Date('2027-01-22T02:59:00.000Z'), '2027-01-22T03:00:00.000Z'),
    ],
    codex: JSON.stringify({
      rateLimitsByLimitId: {
        codex: {
          primary: {
            usedPercent: 42,
            resetsAt: NOW.getTime() / 1000,
            windowDurationMins: 10080,
          },
        },
      },
    }),
    boundless: JSON.stringify({
      plan: { used: 25.125, left: 74.875, period_end: '2027-01-22T02:59:59.000Z' },
    }),
  }

  const rows = collectUsageRows(expiredRaw, NOW)

  assert.deepEqual(rows.map((row) => row.detail), ['更新待ち', '更新待ち', '更新待ち'])
})

test('次のスナップショットで残り時間が減り、壊れた行以外は変わらない', () => {
  const first = collectUsageRows(raw, NOW)
  const nextNow = new Date(NOW.getTime() + 60_000)
  const next = collectUsageRows({ ...raw, codex: '{' }, nextNow)

  assert.equal(detailById(first, 'claude-code'), '37% · 2h 15m')
  assert.equal(detailById(next, 'claude-code'), '37% · 2h 14m')
  assert.equal(detailById(first, 'boundless'), '25% $25.13 · 2d 4h')
  assert.equal(detailById(next, 'boundless'), '25% $25.13 · 2d 4h')
  assert.equal(detailById(next, 'codex'), '取得不可')
})

test('Boundless は plan の数値と ISO 日時だけを有効とする', () => {
  const cases: unknown[] = [
    { plan: { used: -1, left: 10, period_end: '2027-01-24T06:00:00Z' } },
    { plan: { used: 1, left: Number.NaN, period_end: '2027-01-24T06:00:00Z' } },
    { plan: { used: 0, left: 0, period_end: '2027-01-24T06:00:00Z' } },
    { plan: { used: '1', left: 10, period_end: '2027-01-24T06:00:00Z' } },
    { plan: { used: 1, left: 10, period_end: '2027/01/24' } },
    { plan: { used: 1, left: 10 } },
    { used: 1, left: 10, period_end: '2027-01-24T06:00:00Z' },
  ]

  for (const value of cases) {
    const rows = collectUsageRows({ ...raw, boundless: JSON.stringify(value) }, NOW)
    assert.equal(detailById(rows, 'boundless'), '取得不可')
  }

  const validRows = collectUsageRows({ ...raw, boundless: JSON.stringify({ plan: { used: 20, left: 80, period_end: '2030-01-01T00:00:00Z' } }) }, NOW)
  assert.equal(detailById(validRows, 'boundless'), '20% $20.00 · 1074d 21h')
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
