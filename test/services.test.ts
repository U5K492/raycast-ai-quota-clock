import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSources, type SourceReaders } from '../src/providers'
import { collectUsageRows, type QuotaPreferences, type UsageRawSources } from '../src/usage'

function raw(): UsageRawSources {
  return {
    claude: [{ path: '/x.json', mtimeMs: 0, contents: '{}' }],
    codex: 'codex',
    boundless: 'boundless',
  }
}

function spyReaders(calls: string[]): SourceReaders {
  return {
    claude: async () => {
      calls.push('claude')
      return raw().claude
    },
    codex: async () => {
      calls.push('codex')
      return raw().codex
    },
    boundless: async () => {
      calls.push('boundless')
      return raw().boundless
    },
  }
}

const ALL_IDS = ['claude-code', 'codex', 'boundless']

test('設定なしなら全サービスを読んで全行を返す', async () => {
  const calls: string[] = []
  const sources = await readSources(undefined, spyReaders(calls))
  const rows = collectUsageRows(sources, new Date('2027-01-22T03:00:00.000Z'))

  assert.deepEqual(calls.sort(), ['boundless', 'claude', 'codex'])
  assert.deepEqual(rows.map((row) => row.id), ALL_IDS)
})

test('Claude だけ有効なら Claude のリーダーだけ呼ぶ', async () => {
  const calls: string[] = []
  const prefs: QuotaPreferences = { showClaude: true, showCodex: false, showBoundless: false }
  const sources = await readSources(prefs, spyReaders(calls))
  const rows = collectUsageRows(sources, new Date('2027-01-22T03:00:00.000Z'), prefs)

  assert.deepEqual(calls, ['claude'])
  assert.deepEqual(rows.map((row) => row.id), ['claude-code'])
})

test('Codex だけ有効なら Codex のリーダーだけ呼ぶ', async () => {
  const calls: string[] = []
  const prefs: QuotaPreferences = { showClaude: false, showCodex: true, showBoundless: false }
  const sources = await readSources(prefs, spyReaders(calls))
  const rows = collectUsageRows(sources, new Date('2027-01-22T03:00:00.000Z'), prefs)

  assert.deepEqual(calls, ['codex'])
  assert.deepEqual(rows.map((row) => row.id), ['codex'])
})

test('Boundless だけ有効なら Boundless のリーダーだけ呼ぶ', async () => {
  const calls: string[] = []
  const prefs: QuotaPreferences = { showClaude: false, showCodex: false, showBoundless: true }
  const sources = await readSources(prefs, spyReaders(calls))
  const rows = collectUsageRows(sources, new Date('2027-01-22T03:00:00.000Z'), prefs)

  assert.deepEqual(calls, ['boundless'])
  assert.deepEqual(rows.map((row) => row.id), ['boundless'])
})

test('全部無効ならどのリーダーも呼ばず行は空になる', async () => {
  const calls: string[] = []
  const prefs: QuotaPreferences = { showClaude: false, showCodex: false, showBoundless: false }
  const sources = await readSources(prefs, spyReaders(calls))
  const rows = collectUsageRows(sources, new Date('2027-01-22T03:00:00.000Z'), prefs)

  assert.deepEqual(calls, [])
  assert.deepEqual(rows, [])
  assert.deepEqual(sources, { claude: [], codex: '', boundless: '' })
})

test('未指定の真偽値は有効として扱い、collectUsageRows は無効な行だけ落とす', async () => {
  const calls: string[] = []
  const prefs: QuotaPreferences = { showCodex: false }
  const sources = await readSources(prefs, spyReaders(calls))

  assert.deepEqual(calls.sort(), ['boundless', 'claude'])
  assert.deepEqual(
    collectUsageRows(raw(), new Date('2027-01-22T03:00:00.000Z'), prefs).map((row) => row.id),
    ['claude-code', 'boundless'],
  )
})
