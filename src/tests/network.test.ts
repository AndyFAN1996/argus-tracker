// @ts-nocheck
import { describe, expect, test, jest, beforeEach } from '@jest/globals'
import createNetworkProxy from '@openreplay/network-proxy'
import Network from '../main/modules/network.js'

jest.mock('@openreplay/network-proxy', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const makeResponse = (status: number, body: unknown) => ({
  status,
  method: 'GET',
  url: 'https://example.com/api/test',
  request: {
    body: null,
    headers: {},
  },
  response: {
    body,
    headers: {},
  },
})

describe('Network response filtering', () => {
  let sanitize
  const mockApp = {
    send: jest.fn(),
    safe: (callback) => callback,
    sanitizer: { privateMode: false },
    debug: { warn: jest.fn(), error: jest.fn() },
    observer: { attachContextCallback: jest.fn() },
    isServiceURL: () => false,
  }

  const setupNetwork = (options = {}) => {
    createNetworkProxy.mockClear()
    Network(mockApp, { useProxy: true, ...options })
    return createNetworkProxy.mock.calls[0][3]
  }

  const setupSendMessage = (options = {}) => {
    createNetworkProxy.mockClear()
    mockApp.send.mockClear()
    Network(mockApp, { useProxy: true, ...options })
    return createNetworkProxy.mock.calls[0][4]
  }

  beforeEach(() => {
    sanitize = setupNetwork({ capturePayload: true })
  })

  test.each([
    [500, '{"code":0}', true],
    [404, 'not found', true],
    [200, '{"code":0,"data":{}}', false],
    [200, '{"code":1,"message":"failed"}', true],
    [200, { code: 0 }, false],
    [200, { code: 1001 }, true],
    [200, '{"message":"ok"}', false],
    [200, '<html></html>', false],
  ])('captures status %i with body %j: %s', (status, body, shouldCapture) => {
    const data = sanitize(makeResponse(status, body))
    expect(Boolean(data)).toBe(shouldCapture)
  })

  test('filters with the code without capturing the payload by default', () => {
    const defaultSanitize = setupNetwork()

    expect(defaultSanitize(makeResponse(200, '{"code":0}'))).toBeNull()

    const failedResponse = defaultSanitize(makeResponse(200, '{"code":1,"message":"failed"}'))
    expect(failedResponse).not.toBeNull()
    expect(failedResponse.request.body).toBeUndefined()
    expect(failedResponse.response.body).toBeUndefined()
  })

  test('drops beacon requests because sendBeacon never reports an HTTP status', () => {
    const sendMessage = setupSendMessage({ capturePayload: true })
    sendMessage({
      requestType: 'beacon',
      method: 'POST',
      url: 'https://example.com/sa.gif?project=production',
      request: '{"headers":{},"body":null}',
      response: '{"headers":{},"body":null}',
      status: 0,
      startTime: 1000,
      duration: 0,
      responseSize: 0,
    })
    expect(mockApp.send).not.toHaveBeenCalled()
  })

  test('keeps non-beacon requests that report status 0', () => {
    const sendMessage = setupSendMessage({ capturePayload: true })
    sendMessage({
      requestType: 'xhr',
      method: 'GET',
      url: 'https://example.com/api/aborted',
      request: '{"headers":{},"body":null}',
      response: '{"headers":{},"body":null}',
      status: 0,
      startTime: 1000,
      duration: 12,
      responseSize: 0,
    })
    expect(mockApp.send).toHaveBeenCalledTimes(1)
  })
})
