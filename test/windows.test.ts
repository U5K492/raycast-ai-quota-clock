import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectUsageRows, type UsageRawSources } from '../src/usage'

const NOW = new Date('2027-01-22T03:00:00.000Z')
const RECENT_MTIME = new Date('2027-01-22T02:59:00.000Z')
const SESSION_RESET_AT = '2027-01-22T05:15:00.000Z'
const WEEKLY_RESET_AT = '2027-01-25T08:00:00.000Z'

function claudeRaw(contents: Record<string, unknown>, mtime = RECENT_MTIME): UsageRawSources {
  return {
    claude: [
      {
        path: `/Users/u/.cache/ccstatusline/usage-${mtime.toISOString().replaceAll(/[-:.TZ]/g, '')}.json`,
        mtimeMs: mtime.getTime(),
        contents: JSON.stringify(contents),
      },
    ],
    codex: '',
    boundless: '',
  }
}

test('既定の auto は 0% の 5h を含めて 5h を優先する', () => {
  const raw = claudeRaw({
    sessionUsage: 0,
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 73,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW)[0], {
    id: 'claude-code',
    title: 'Claude Code 5h',
    detail: '0% · 2h 15m',
  })
})

test('auto は両方有効なとき 5h の割合とリセットまでの時間を表示する', () => {
  const raw = claudeRaw({
    sessionUsage: 37,
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 73,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 5h',
    detail: '37% · 2h 15m',
  })
})

test('auto は session が欠けている weekly-only データで 7d を表示する', () => {
  const raw = claudeRaw({
    weeklyUsage: 64,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '64% · 3d 5h',
  })
})

test('auto は session が null の weekly-only データで 7d を表示する', () => {
  const raw = claudeRaw({
    sessionUsage: null,
    sessionResetAt: null,
    weeklyUsage: 64,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '64% · 3d 5h',
  })
})

test('weekly を明示すると両方有効でも 7d を表示する', () => {
  const raw = claudeRaw({
    sessionUsage: 37,
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 73,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'weekly' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '73% · 3d 5h',
  })
})

test('5h を明示して weekly しか無いときは 取得不可 を表示する', () => {
  const raw = claudeRaw({
    weeklyUsage: 73,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: '5h' })[0], {
    id: 'claude-code',
    title: 'Claude Code 5h',
    detail: '取得不可',
  })
})

test('weekly を明示して weekly が欠けているときは 取得不可 を表示する', () => {
  const raw = claudeRaw({
    sessionUsage: 37,
    sessionResetAt: SESSION_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'weekly' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '取得不可',
  })
})

test('期限切れの weekly は 更新待ち を表示する', () => {
  const raw = claudeRaw({
    sessionUsage: 37,
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 73,
    weeklyResetAt: NOW.toISOString(),
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'weekly' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '更新待ち',
  })
})

test('auto で weekly のみ期限切れのときも 更新待ち を表示する', () => {
  const raw = claudeRaw({
    weeklyUsage: 73,
    weeklyResetAt: '2027-01-22T02:59:59.000Z',
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '更新待ち',
  })
})

test('session の片方だけがある値を weekly のリセット時刻と混ぜない', () => {
  const raw = claudeRaw({
    sessionUsage: 40,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  const row = collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0]

  assert.equal(row.detail, '取得不可')
  assert.equal(row.detail.includes('40%'), false)
})

test('weekly の片方だけがある値を session のリセット時刻と混ぜない', () => {
  const raw = claudeRaw({
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 64,
  })

  const row = collectUsageRows(raw, NOW, { claudeWindow: 'weekly' })[0]

  assert.deepEqual(row, {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '取得不可',
  })
})

test('auto は sessionResetAt が欠けた session を飛ばして有効な weekly を使う', () => {
  const raw = claudeRaw({
    sessionUsage: 40,
    weeklyUsage: 64,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '64% · 3d 5h',
  })
})

test('auto は sessionUsage が欠けた session を飛ばして有効な weekly を使う', () => {
  const raw = claudeRaw({
    sessionResetAt: SESSION_RESET_AT,
    weeklyUsage: 64,
    weeklyResetAt: WEEKLY_RESET_AT,
  })

  assert.deepEqual(collectUsageRows(raw, NOW, { claudeWindow: 'auto' })[0], {
    id: 'claude-code',
    title: 'Claude Code 7d',
    detail: '64% · 3d 5h',
  })
})
