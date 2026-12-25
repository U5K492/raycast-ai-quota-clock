import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readBoundless } from '../src/providers'

const KEY = 'test-boundless-secret-key'
const ENDPOINT = 'https://api.inference.boundless.network/v1/credits'

test('Boundless は固定 URL に Bearer 認証で GET し、必要な plan フィールドだけ返す', async () => {
  let requestedUrl = ''
  let requestedInit: RequestInit | undefined
  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input)
    requestedInit = init
    return new Response(
      JSON.stringify({
        plan: {
          used: 20,
          left: 80,
          period_end: '2030-01-01T00:00:00Z',
          secret: 'must-not-leak',
        },
        extra: 'must-not-return',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }

  const result = await readBoundless({
    fetch: fakeFetch as typeof fetch,
    readKey: async () => `${KEY}\n`,
  })

  assert.equal(requestedUrl, ENDPOINT)
  assert.equal(requestedInit?.method, 'GET')
  assert.equal(requestedInit?.redirect, 'error')
  assert.equal(
    new Headers(requestedInit?.headers).get('authorization'),
    `Bearer ${KEY}`,
  )
  assert.equal(
    result,
    JSON.stringify({
      plan: { used: 20, left: 80, period_end: '2030-01-01T00:00:00Z' },
    }),
  )
})

test('Boundless はキー取得の失敗でキーや元エラーを漏らさない', async () => {
  const fakeFetch = async () => {
    throw new Error('fetch should not be called')
  }

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => {
        throw new Error(`security failed for ${KEY}`)
      },
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal(error.message, 'boundless credits failed')
      assert.equal(error.message.includes(KEY), false)
      return true
    },
  )
})

test('Boundless は空のキーを拒否する', async () => {
  const fakeFetch = async () => {
    throw new Error('fetch should not be called')
  }

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => ' \n',
    }),
    (error: unknown) => error instanceof Error && error.message === 'boundless credits failed',
  )
})

test('Boundless は HTTP エラーでキーを漏らさない', async () => {
  const fakeFetch = async () =>
    new Response(JSON.stringify({ error: `bad key ${KEY}` }), { status: 401 })

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => KEY,
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal(error.message, 'boundless credits failed')
      assert.equal(error.message.includes(KEY), false)
      return true
    },
  )
})

test('Boundless は通信失敗で元エラーやキーを漏らさない', async () => {
  const fakeFetch = async () => {
    throw new Error(`network failed ${KEY} ${ENDPOINT}`)
  }

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => KEY,
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal(error.message, 'boundless credits failed')
      assert.equal(error.message.includes(KEY), false)
      return true
    },
  )
})

test('Boundless はリダイレクトを拒否する', async () => {
  let requestedInit: RequestInit | undefined
  const fakeFetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    requestedInit = init
    return {
      status: 302,
      ok: false,
      headers: new Headers({ location: 'https://example.com/' }),
      json: async () => ({}),
    } as Response
  }

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => KEY,
    }),
    (error: unknown) => error instanceof Error && error.message === 'boundless credits failed',
  )
  assert.equal(requestedInit?.redirect, 'error')
})

test('Boundless は壊れた JSON 応答を拒否する', async () => {
  const fakeFetch = async () => new Response('not json', { status: 200 })

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => KEY,
    }),
    (error: unknown) => error instanceof Error && error.message === 'boundless credits failed',
  )
})

test('Boundless はタイムアウトで失敗する', async () => {
  const fakeFetch = (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new Error(`aborted ${KEY}`))
      })
    })

  await assert.rejects(
    readBoundless({
      fetch: fakeFetch as typeof fetch,
      readKey: async () => KEY,
      timeoutMs: 10,
    }),
    (error: unknown) => error instanceof Error && error.message === 'boundless credits failed',
  )
})
