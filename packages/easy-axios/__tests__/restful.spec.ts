import type { Restful } from '../src/restful'
import type { Config, defineAPI, DefineResponseResult } from '../src/share'
import { get, set } from '@monan/shared'
import axios from 'axios'
import moxios from 'moxios'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest'
import { defineEasyAxios } from '../src/defineEasyAxios'
import { isMonanRequest } from '../src/is'
import { WHEN_INJECT_PARAM_NO_ID_ERROR_DES } from '../src/restful'
import { ContentTypeEnum, monanSymbol } from '../src/share'

interface UserResponse<T = unknown, S = boolean> {
  code: number
  data?: T
  message?: string
  success: S
  total?: number
}

declare module '../src/share' {
  export interface ServerDefinedResponse<T = unknown, S = boolean>
    extends UserResponse<T, S> {}
}

let http!: Restful<'tokenOutDate'>

function success(response: Partial<UserResponse> = {}) {
  return {
    status: 200,
    response: {
      message: 'success',
      success: true,
      data: {},
      ...response,
    },
  }
}

function fail(message: string = 'failed') {
  return {
    status: 200,
    response: {
      success: false,
      message,
    },
  }
}

function wait(response: any, fn: () => any) {
  fn()

  return new Promise((resolve) => {
    moxios.wait(async () => {
      const request = moxios.requests.mostRecent()
      await request.respondWith(response)
      resolve(true)
    })
  })
}

describe('restful', async () => {
  beforeEach(() => {
    const easyAxios = defineEasyAxios<'tokenOutDate'>({
      instance: axios.create({
        baseURL: 'v1',
        timeout: 10,
      }),
    })

    easyAxios.http.createDefaultStrategies((ins) => {
      return {
        isSuccess: (res) => {
          return res.data?.success
        },
        getBackData: ({ res }) => {
          if (ins.isSysError(res)) {
            return res
          }
          return res.data?.data
        },
        getMessage: ({ res }) => {
          if (ins.isSysError(res)) {
            return get(res, 'error.response.data.message', res.error.message)
          }

          return res.data?.message
        },
      }
    })

    moxios.install(easyAxios.http.instance)

    http = easyAxios.http
  })

  afterEach(() => {
    moxios.uninstall(http.instance)
  })

  it('treats a 404 response as success when isSuccess accepts it', async () => {
    const api = http.create<
      [defineAPI<'get', void, { name: string }>]
    >('.', ['get()::/missing->get'])

    const responsePromise = api.get()({
      notificationDelay: true,
      isSuccess: response => response.status === 404,
    })

    await new Promise<void>((resolve) => {
      moxios.wait(() => {
        moxios.requests.mostRecent().respondWith({
          status: 404,
          response: {
            success: false,
            message: 'not found',
            data: {
              name: 'fallback',
            },
          },
        }).then(() => resolve())
      })
    })

    const response = await responsePromise

    expect(response.result).toBe(true)
    expect(response.backData).toEqual({ name: 'fallback' })
    expect(response.sysError).toBeUndefined()
    expect(response.response.status).toBe(404)
  })

  it('notify is ok', async () => {
    const fn = vi.fn()

    http.createDefaultStrategies(() => {
      return {
        showErrorMessageTip() {
          fn()
        },
        showSuccessMessageTip() {
          fn()
        },
      }
    })

    const api = http.create<
      [defineAPI<'get', { name: string }, { name: string }>]
    >('.', ['get::/->get'])

    await wait(
      success({
        message: 'one',
      }),
      async () => {
        const { message } = await api.get({ name: '1' })()
        expect(message).toBe('one')
      },
    )

    await wait(fail('two'), async () => {
      const { message, notify } = await api.get({ name: '1' })({
        notificationDelay: true,
      })
      expect(message).toBe('two')

      notify({
        fail: '',
      })

      expect(fn).toHaveBeenCalledTimes(1)
    })

    await wait(
      success({
        message: 'three',
      }),
      async () => {
        const { message } = await api.get({ name: '1' })({
          showServerSuccessMessage: true,
        })
        expect(message).toBe('three')

        expect(fn).toHaveBeenCalledTimes(2)
      },
    )
  })

  it('create config and back is ok', () => {
    const api = http.create<
      [
        defineAPI<'get', { name: string }, { name: string }>,
        defineAPI<'get1', { name: string }, { name: string }>,
        defineAPI<'get2', { name: string }, { name: string }>,
        defineAPI<'get3', { name: string }, { name: string }>,
        defineAPI<'get3', { name: string }, { name: string }>,
        defineAPI<'get4', { name: string }, { name: string }>,
        defineAPI<'get5', { name: string }, { name: string }>,
        defineAPI<'get6', { name: string }, { name: string }>,
        defineAPI<'get6', { name: string }, { name: string }>,
      ]
    >('.', ['get::/->get'])

    expectTypeOf(api.get).toBeFunction()
    expectTypeOf(api.get).parameter(0).toMatchTypeOf<{ name: string }>()
    expect(api.get.is).toBe(monanSymbol)

    const serveResponse = {
      success: true,
      data: {
        name: 'Rose',
      },
    }

    return new Promise((resolve) => {
      api
        .get({
          name: 'Jack',
        })({ notificationDelay: true })
        .then(({ backData, result }) => {
          expectTypeOf(backData).toMatchTypeOf<
            | {
              name: string
            }
            | undefined
          >()
          expect(result).toBeTruthy()
          expect(backData).toEqual(serveResponse.data)
        })

      expectTypeOf(api.get).toBeFunction()
      expectTypeOf(api.get).parameter(0).toMatchTypeOf<{ name: string }>()

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.url).toEqual('./?name=Jack')
            expect(request.config.method).toEqual('get')
            expect(request.config.params.name).toEqual('Jack')
            resolve(true)
          })
      })
    })
  })

  it('create empty request is ok', () => {
    const api = http.create<[defineAPI<'get', void, { success: boolean }>]>(
      '.',
      ['get()::/->get'],
    )
    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    expectTypeOf(api.get).toBeFunction()
    expectTypeOf(api.get).parameter(0).toMatchTypeOf<Config | undefined>()

    return new Promise((resolve) => {
      api
        .get({
          timeout: 1000,
        })({ notificationDelay: true })
        .then(({ backData, result }) => {
          expect(result).toBeTruthy()
          expect(backData).toEqual(serveResponse.data)
        })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.url).toEqual('./')
            expect(request.timeout).toBe(1000)
            expect(request.config.method).toEqual('get')
            expect(request.config.params.name).toBe(undefined)
            resolve(true)
          })
      })
    })
  })

  it('use inputData as params in request is ok', () => {
    const api = http.create<
      [defineAPI<'del', { code: number }, { success: boolean }>]
    >('.', ['delete::/del?'])
    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    return new Promise((resolve) => {
      api
        .del(
          { code: 22 },
          {
            timeout: 999,
          },
        )({ notificationDelay: true })
        .then(({ backData, result }) => {
          expect(result).toBeTruthy()
          expect(backData).toEqual(serveResponse.data)
        })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.url).toEqual('./del?code=22')
            expect(request.timeout).toBe(999)
            expect(request.config.method).toEqual('delete')
            expect(request.config.params.name).toBe(undefined)
            resolve(true)
          })
      })
    })
  })

  it('create both params and data request', () => {
    const api = http.create<
      [
        defineAPI<
          'post',
          [{ code: number }, { name: string }],
          { success: boolean }
        >,
      ]
    >('.', ['post::/?->post'])
    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    return new Promise((resolve) => {
      const requestData = {
        name: 'deleteName',
      }
      api
        .post(
          { code: 22 },
          {
            timeout: 998,
            data: requestData,
          },
        )({ notificationDelay: true })
        .then(({ backData, result }) => {
          expect(result).toBeTruthy()
          expect(backData).toEqual(serveResponse.data)
        })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.url).toEqual('./?code=22')
            expect(request.config.data).toEqual(JSON.stringify(requestData))
            expect(request.timeout).toBe(998)
            expect(request.config.method).toEqual('post')
            expect(request.config.params).toEqual({
              code: 22,
            })
            resolve(true)
          })
      })
    })
  })

  it('create inject param', () => {
    const api = http.create<
      [defineAPI<'getByCode', { code: number }, { name: boolean }>]
    >('.', ['get::/{code}/getByCode'])
    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    return new Promise((resolve) => {
      api
        .getByCode(
          { code: 22 },
          {
            timeout: 998,
          },
        )({ notificationDelay: true })
        .then(({ backData, result }) => {
          expect(result).toBeTruthy()
          expect(backData).toEqual(serveResponse.data)
        })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.url).toEqual('./22/getByCode')
            expect(request.timeout).toBe(998)
            expect(request.config.method).toEqual('get')
            resolve(true)
          })
      })
    })
  })

  it('create inject param but can not find alter request name', () => {
    expect(() => http.create('.', ['get::/getByCode/{code}'])).toThrowError(
      new RegExp(WHEN_INJECT_PARAM_NO_ID_ERROR_DES),
    )
  })

  it('create with simple param is ok', () => {
    const api = http.create<
      [defineAPI<'post', { code: number }, { name: string }>]
    >('.', [
      'post::/->post::contentType->multipart,timeout->98,responseType->blob,contentType->multipart',
    ])
    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    return new Promise((resolve) => {
      const requestData = {
        name: 'deleteName',
      }
      api.post(
        { code: 22 },
        {
          data: requestData,
        },
      )()

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.config.timeout).toBe(98)
            expect(request.config.headers?.['Content-Type']).toEqual(
              ContentTypeEnum.MULTIPART,
            )
            expect(request.config.responseType).toBe('blob')
            resolve(true)
          })
      })
    })
  })

  it('extractAPI data is function is ok', () => {
    interface Person {
      name: string
    }
    type API = [
      defineAPI<
        'post',
        <const T extends Person>(
          d: T,
          config?: Config,
        ) => DefineResponseResult<T extends { name: 'all' } ? Person[] : Person>
      >,
    ]

    const api = http.create<API>('.', [
      'post::/->post::contentType->multipart,timeout->0,responseType->blob,contentType->multipart',
    ])

    return new Promise((resolve) => {
      api
        .post(
          { name: 'all' },
          {
            data: {},
          },
        )()
        .then(({ backData }) => {
          expectTypeOf(backData).toEqualTypeOf<Person[] | undefined>()
        })

      api
        .post(
          { name: 'jack' },
          {
            data: {},
          },
        )()
        .then(({ backData }) => {
          expectTypeOf(backData).toEqualTypeOf<Person | undefined>()
        })

      moxios.wait(() => {
        moxios.requests
          .mostRecent()
          .respondWith({})
          .then(() => {
            resolve(true)
          })
      })
    })
  })

  it('blob type is ok', () => {
    type API = [defineAPI<'post', string, Blob>]

    const api = http.create<API>('.', [
      'post::/->post::contentType->multipart,responseType->blob,contentType->multipart',
    ])

    return new Promise((resolve) => {
      api
        .post('/download', {
          data: {},
        })({
          getBackData: ({ type: result, res }) =>
            result ? res.data : undefined,
        })
        .then(({ backData }) => {
          expectTypeOf(backData).toEqualTypeOf<Blob | undefined>()
        })

      moxios.wait(() => {
        moxios.requests
          .mostRecent()
          .respondWith({})
          .then(() => {
            resolve(true)
          })
      })
    })
  })

  it('hooks is ok', () => {
    http.registerHooks('setName', (c) => {
      set(c, 'params.name', {
        age: 22,
      })
      return c
    })

    http.registerHooks('setCode', (c) => {
      set(c, 'data.wrap', { code: 33 })
      return c
    })

    const api = http.create<
      [defineAPI<'post', { code: number }, { name: string }>]
    >('.', ['post::/->post::hooks->setName=>setCode'])

    const serveResponse = {
      success: true,
      data: {
        name: 'wxd',
      },
    }

    return new Promise((resolve) => {
      const requestData = {
        name: 'deleteName',
      }
      api.post(
        { code: 22 },
        {
          data: requestData,
        },
      )()

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            expect(request.config.params).toEqual({
              name: {
                age: 22,
              },
            })
            expect(request.config.data).toEqual(
              JSON.stringify({
                name: 'deleteName',
                wrap: {
                  code: 33,
                },
              }),
            )
            resolve(true)
          })
      })
    })
  })

  it('symbol is ok', async () => {
    const api = http.create<
      [defineAPI<'post', { code: number }, { name: string }>]
    >('.', ['post::/->post::hooks->setName=>setCode'])

    expect(isMonanRequest(api.post)).toBe(true)
  })

  it('single is ok', async () => {
    const api = http.create<[defineAPI<'post', void, { name: string }>]>(
      './interval',
      ['post()::/->post'],
    )

    const spy = vi.fn()

    api.post({
      __M_spy: spy,
      monanOptions: {
        single: true,
      },
    })()
    api.post({
      __M_spy: spy,
      monanOptions: {
        single: true,
      },
    })()
    api.post({
      __M_spy: spy,
      monanOptions: {
        single: true,
      },
    })()
    api.post({
      __M_spy: spy,
      monanOptions: {
        single: true,
      },
    })()

    return new Promise((resolve) => {
      expect(spy.mock.calls).toMatchInlineSnapshot(`
        [
          [
            "mcfYbZ1qYYLnBFfkfO2bwIRxtAOh97c6JurjcTMZgZM",
          ],
        ]
      `)

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        const serveResponse = {
          success: true,
          data: {
            name: 'Rose',
          },
        }
        request
          .respondWith({
            status: 200,
            response: serveResponse,
          })
          .then(() => {
            api.post({
              __M_spy: spy,
              monanOptions: {
                single: true,
              },
            })()
            expect(spy.mock.calls).toMatchInlineSnapshot(`
              [
                [
                  "mcfYbZ1qYYLnBFfkfO2bwIRxtAOh97c6JurjcTMZgZM",
                ],
                [
                  "mcfYbZ1qYYLnBFfkfO2bwIRxtAOh97c6JurjcTMZgZM",
                ],
              ]
            `)
            resolve(true)
          })
      })
    })
  })

  it('abort is ok', () => {
    const api = http.create<
      [defineAPI<'post', { code: number }, { name: string }>]
    >('.', ['post::/->post'])

    return new Promise((resolve) => {
      const req = api.post({ code: 1 })
      req().then((s) => {
        expect(s.sysError?.error).toMatchInlineSnapshot(
          `[CanceledError: canceled]`,
        )
      })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        setTimeout(() => {
          request
            .respondWith({
              status: 200,
            })
            .then(() => {
              expect(request.config.data).toMatchInlineSnapshot(`"{"code":1}"`)
              resolve(true)
            })
        })
      }, 4000)

      setTimeout(() => {
        req.abort()
        expect(req.token).toMatchInlineSnapshot(
          `"FG_qnCx9yoGIPaPXbaWLlApsBQD5bYa3sSam_FwLYWI"`,
        )
      }, 2000)
    })
  })

  it('stale is true when version changes', () => {
    let version = 1
    const staleKey = () => version

    const api = http.create<
      [defineAPI<'get', { name: string }, { name: string }>]
    >('.', ['get::/->get'])

    return new Promise((resolve) => {
      const freshThenFn = vi.fn()

      api.get(
        { name: '1' },
        { monanOptions: { staleKey } },
      )({ notificationDelay: true }).then(({ stale, freshThen }) => {
        expect(stale).toBe(true)
        freshThen(freshThenFn)
        expect(freshThenFn).not.toHaveBeenCalled()
        resolve(true)
      })

      moxios.wait(() => {
        version = 2
        const request = moxios.requests.mostRecent()
        request.respondWith(success())
      })
    })
  })

  it('stale is false when version is unchanged and freshThen is called', () => {
    const version = 1
    const staleKey = () => version

    const api = http.create<
      [defineAPI<'get', { name: string }, { name: string }>]
    >('.', ['get::/->get'])

    return new Promise((resolve) => {
      const freshThenFn = vi.fn()

      api.get(
        { name: '1' },
        { monanOptions: { staleKey } },
      )({ notificationDelay: true }).then(({ stale, freshThen }) => {
        expect(stale).toBe(false)
        freshThen(freshThenFn)
        expect(freshThenFn).toHaveBeenCalledTimes(1)
        resolve(true)
      })

      moxios.wait(() => {
        const request = moxios.requests.mostRecent()
        request.respondWith(success())
      })
    })
  })
})
