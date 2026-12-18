import type { AnyFn } from '@monan/types'
import type { AxiosResponse } from 'axios'
import type { Restful } from './restful'
import type {
  BatchBackType,
  Config,
  HandleResponseConfig,
  HandleType,
  MessageOptions,
  NotificationObjectType,
  ResponseResult,
  SysError,
  UnionBack,
} from './share'
import { isArray, isObject, isString } from '@monan/shared'
import { getStaleKeyValue, handleTypes } from './share'

export function genHandleResponse<T>(http: Restful<T>) {
  function isSysError<T = any>(x: any): x is SysError<T> {
    return http.isSysError(x)
  }

  function isSame(res: UnionBack<any>) {
    let config: Config<any> | undefined
    if (isSysError(res)) {
      config = res.error.response?.config
    }
    else {
      config = res.config
    }
    if (!config) {
      return true
    }
    const staleKey = config.monanOptions?.staleKey
    const preStaleKey = config.__M_preStaleKey
    if (staleKey == null || preStaleKey == null) {
      return true
    }
    const nv = getStaleKeyValue(staleKey)
    if (preStaleKey !== nv) {
      console.warn(`version has changed: [${preStaleKey.toString()}]->[${nv.toString()}]`)
    }
    return preStaleKey === nv
  }

  function handleResponse<T extends UnionBack<any>>(
    res: T,
    configIn?: HandleResponseConfig,
  ): ResponseResult<T> {
    const config: HandleResponseConfig = Object.assign(
      {
        isSuccess: http.defaultIsSuccess,
        getBackData: http.defaultGetBackData,
        getMessage: http.defaultGetMessage,
      } as Partial<HandleResponseConfig>,
      configIn || {},
    )
    const { getBackData, getMessage, isSuccess, defaultSuccessMessage } = config
    const response: AxiosResponse | undefined = isSysError(res)
      ? res.error.response
      : res as AxiosResponse
    const result = !!response && !!isSuccess?.(response)
    const resResult: ResponseResult<T> = {
      // TODO improve type
      skip: (res as any)?.__M_skip === true,
      result,
      notify: () => ({}),
      response: response!,
      stale: !isSame(res),
      freshThen: (fn) => {
        if (!resResult.stale) {
          fn?.()
        }
      },
    }
    if (isSysError(res) && !result) {
      // resResult.response = res.error.response;
      resResult.sysError = getBackData?.({
        type: 'systemError',
        res,
        http,
      }) as ResponseResult<T>['sysError']
      resResult.message = getMessage?.({
        type: 'systemError',
        res,
        http,
      })
    }
    else {
      // resResult.response = res;
      if (!result) {
        resResult.error = response!.data // getBackData!(HandleEnum.FAIL, res);
        resResult.message = getMessage?.({
          type: 'fail',
          res: response!,
          http,
        })
      }
      else {
        resResult.backData = getBackData?.({
          type: 'success',
          res: response!,
          http,
        }) as ResponseResult<T>['backData']
        resResult.message = getMessage?.({
          type: 'success',
          res: response!,
          http,
        })
        resResult.wholeData = response!.data
      }
    }

    resResult.notify = (messageOrOptions) => {
      const { sysError, result } = resResult
      if (sysError && sysError.hasHandled) {
        return
      }

      const mesHash = handleTypes.reduce(
        (cur, next) => {
          cur[next] = {}
          return cur
        },
        {} as Record<HandleType, MessageOptions>,
      )
      if (isObject<NotificationObjectType>(messageOrOptions)) {
        handleTypes.forEach((mes) => {
          const cur = messageOrOptions[mes]
          if (isObject(cur)) {
            Object.assign(mesHash[mes], cur)
          }
          else if (isString(cur)) {
            mesHash[mes].message = cur
          }
        })
      }
      else if (isString(messageOrOptions)) {
        mesHash.success.message = messageOrOptions
      }
      else if (isArray(messageOrOptions)) {
        [...handleTypes].forEach((k, index) => {
          if (messageOrOptions[index] !== undefined) {
            mesHash[k as HandleType].message = messageOrOptions[index]
          }
        })
      }

      const getMessage = (index: HandleType) =>
        Object.assign({ message: resResult.message }, mesHash[index])
      if (isSysError(res) && !result) {
        http.showErrorMessageTip(getMessage('systemError'), {
          response: res.error.response,
        })
      }
      else {
        if (result) {
          http.showSuccessMessageTip(getMessage('success') || defaultSuccessMessage, {
            response,
          })
        }
        else {
          http.showErrorMessageTip(getMessage('fail'), {
            response,
          })
        }
      }
    }

    // Note: the result of getMessage should not be the condition to determine whether to notify, the only things getMessage works is to get a valid message by user config
    // 1. notificationDelay is to determine when to notify success or fail message(default is false)
    // 2. showServerSuccessMessage is to determine whether to notify success message(default is false)
    // 3. if result is false, we should always notify, and the only way to stub it is set notificationDelay to true

    // TODO maybe add a defaultSuccessMessage which can be translate whe serve don't response any valid successful messages.
    if (!config.notificationDelay) {
      if (config.showServerSuccessMessage || !resResult.result) {
        resResult.notify()
      }
    }

    return resResult
  }

  function genHandleFunc<T>(
    response: {
      (): BatchBackType<T>
      token: string
    },
    after?: AnyFn,
    onRequest?: (context: { req: Promise<ResponseResult<UnionBack<T>>> }) => void,
  ) {
    const fn = (config?: HandleResponseConfig) => {
      const req = new Promise<ResponseResult<UnionBack<T>>>((resolve) => {
        response().then((res) => {
          resolve(handleResponse(res, config))
          after?.()
        })
      })
      onRequest?.({
        req,
      })
      return req
    }

    fn.token = response.token
    fn.abort = () => http.abort(response.token)

    return fn
  }

  http.updateHandleFunc(genHandleFunc)

  return {
    isSysError,
    handleResponse,
    genHandleFunc,
  }
}
