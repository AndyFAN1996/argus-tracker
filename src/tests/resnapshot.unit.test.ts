// @ts-nocheck
import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals'
import Tracker, { Options } from '../main/index.js'

jest.mock('@openreplay/network-proxy', () => ({
  default: jest.fn(() => 'mocked network-proxy content'),
}))

describe('DOM resnapshot sanitizer state', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'performance', {
      value: {
        timing: {},
        now: jest.fn(() => 1000),
      },
    })
    Object.defineProperty(window, 'Worker', {
      value: jest.fn(() => 'mocked worker content'),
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

  test('drops stale sanitizer node ids before re-observing the DOM', () => {
    const tracker = new Tracker({
      projectKey: 'test-project-key',
      ingestPoint: 'test-ingest-point',
      respectDoNotTrack: false,
      network: {},
      mouse: {},
      __DISABLE_SECURE_MODE: true,
    } as unknown as Options)

    const app = tracker.app
    jest.spyOn(app, 'active').mockReturnValue(true)
    const observerResnapshot = jest
      .spyOn(app.observer, 'resnapshot')
      .mockImplementation(() => undefined)

    const obscured = document.createElement('span')
    obscured.setAttribute('data-openreplay-obscured', '')
    app.sanitizer.handleNode(3, 0, obscured)
    expect(app.sanitizer.isObscured(3)).toBe(true)

    app.resnapshot()

    expect(observerResnapshot).toHaveBeenCalledTimes(1)
    expect(app.sanitizer.isObscured(3)).toBe(false)
  })
})
