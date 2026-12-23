// @ts-nocheck
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals'
import Tracker, { Options, UNAUTHORISED_RESTART_LIMIT } from '../main/index.js'

jest.mock('@openreplay/network-proxy', () => ({
  default: jest.fn(() => 'mocked network-proxy content'),
}))

const flushMicrotasks = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function createTracker() {
  return new Tracker({
    projectKey: 'test-project-key',
    ingestPoint: 'test-ingest-point',
    respectDoNotTrack: false,
    network: {},
    mouse: {},
    __DISABLE_SECURE_MODE: true,
  } as unknown as Options)
}

async function requestRestart(app) {
  app.handleWorkerMsg({ type: 'restart', reason: 'unauthorised' })
  await flushMicrotasks()
}

describe('Unauthorised restart guard', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'performance', {
      value: { timing: {}, now: jest.fn(() => 1000) },
      configurable: true,
    })
    Object.defineProperty(window, 'Worker', {
      value: jest.fn(() => 'mocked worker content'),
      configurable: true,
    })
    global.IntersectionObserver = jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    }))
  })

  afterAll(() => {
    delete window.performance
    delete window.Worker
    delete global.IntersectionObserver
  })

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance'] })
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    delete window.__OPENREPLAY__
    delete global.fetch
  })

  test('Backs off before each unauthorised restart and stops at the limit', async () => {
    const app = createTracker().app
    jest.spyOn(app, 'waitStart').mockResolvedValue(true)
    const startSpy = jest.spyOn(app, '_start').mockResolvedValue({ success: true })

    await requestRestart(app)
    await jest.advanceTimersByTimeAsync(999)
    expect(startSpy).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(1)
    await flushMicrotasks()
    expect(startSpy).toHaveBeenCalledTimes(1)

    for (const backoffMs of [2_000, 4_000, 8_000]) {
      await requestRestart(app)
      await jest.advanceTimersByTimeAsync(backoffMs)
      await flushMicrotasks()
    }
    expect(startSpy).toHaveBeenCalledTimes(4)
    expect(startSpy.mock.calls.every(([, resetByWorker]) => resetByWorker === true)).toBe(true)
    expect(app.unauthorisedRestartLimitReached).toBe(false)

    await requestRestart(app)
    await jest.advanceTimersByTimeAsync(8_000)
    await flushMicrotasks()
    expect(startSpy).toHaveBeenCalledTimes(4)
    expect(app.unauthorisedRestartLimitReached).toBe(true)
  })

  test('Resets the restart count once a batch is accepted', async () => {
    const app = createTracker().app
    jest.spyOn(app, 'waitStart').mockResolvedValue(true)
    jest.spyOn(app, '_start').mockResolvedValue({ success: true })

    for (const backoffMs of [1_000, 2_000]) {
      await requestRestart(app)
      await jest.advanceTimersByTimeAsync(backoffMs)
      await flushMicrotasks()
    }
    expect(app.unauthorisedRestarts).toBe(2)

    app.handleWorkerMsg({ type: 'batch_sent' })
    expect(app.unauthorisedRestarts).toBe(0)

    await requestRestart(app)
    await jest.advanceTimersByTimeAsync(1_000)
    await flushMicrotasks()
    expect(app.unauthorisedRestarts).toBe(1)
    expect(app.unauthorisedRestartLimitReached).toBe(false)
  })

  test('Does not count the periodic a_start rotation', async () => {
    const app = createTracker().app
    jest.spyOn(app, 'waitStart').mockResolvedValue(true)
    const startSpy = jest.spyOn(app, '_start').mockResolvedValue({ success: true })

    app.handleWorkerMsg('a_start')
    await flushMicrotasks()
    await jest.advanceTimersByTimeAsync(0)
    await flushMicrotasks()

    expect(startSpy).toHaveBeenCalledTimes(1)
    expect(app.unauthorisedRestarts).toBe(0)
  })

  test('A locked instance rejects start() with the exported reason and stays locked', async () => {
    const app = createTracker().app
    app.unauthorisedRestartLimitReached = true
    app.unauthorisedRestarts = 3
    const fetchMock = jest.fn()
    global.fetch = fetchMock
    jest.spyOn(app, 'waitStart').mockResolvedValue(true)

    const result = await app.start({})

    expect(result).toEqual({ success: false, reason: UNAUTHORISED_RESTART_LIMIT })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(app.unauthorisedRestarts).toBe(0)
    expect(app.unauthorisedRestartLimitReached).toBe(true)
  })

  test('Does not leak the lock to a new tracker instance', async () => {
    createTracker().app.unauthorisedRestartLimitReached = true
    delete window.__OPENREPLAY__
    const fresh = createTracker().app
    expect(fresh.unauthorisedRestartLimitReached).toBe(false)

    jest.spyOn(fresh, 'waitStart').mockResolvedValue(true)
    const startSpy = jest.spyOn(fresh, '_start').mockResolvedValue({ success: true })

    await requestRestart(fresh)
    await jest.advanceTimersByTimeAsync(1_000)
    await flushMicrotasks()

    expect(startSpy).toHaveBeenCalledTimes(1)
  })
})
