import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('indexedDb helper', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('detects availability and quota errors across browser shapes', async () => {
    const mod = await import('@/lib/indexedDb')
    const orig = (globalThis as { indexedDB?: unknown }).indexedDB
    ;(globalThis as { indexedDB?: unknown }).indexedDB = undefined
    expect(mod.isIndexedDbAvailable()).toBe(false)
    await expect(mod.openQuizDb()).rejects.toThrow(/not available/)
    ;(globalThis as { indexedDB?: unknown }).indexedDB = {}
    expect(mod.isIndexedDbAvailable()).toBe(true)
    ;(globalThis as { indexedDB?: unknown }).indexedDB = orig

    expect(mod.isIdbQuotaError(null)).toBe(false)
    expect(mod.isIdbQuotaError('quota')).toBe(false)
    expect(mod.isIdbQuotaError({ name: 'QuotaExceededError' })).toBe(true)
    expect(mod.isIdbQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true)
    expect(mod.isIdbQuotaError(new Error('Storage quota reached'))).toBe(true)
    expect(mod.isIdbQuotaError(new Error('Random failure'))).toBe(false)
  })

  it('handles requestToPromise success and error fallback', async () => {
    const { requestToPromise } = await import('@/lib/indexedDb')
    const okReq = { result: 42, error: null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) }
    const p1 = requestToPromise(okReq as unknown as IDBRequest<number>)
    okReq.onsuccess?.()
    await expect(p1).resolves.toBe(42)

    const errReq = { result: undefined, error: null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) }
    const p2 = requestToPromise(errReq as unknown as IDBRequest<number>)
    errReq.onerror?.()
    await expect(p2).rejects.toThrow(/request failed/)
  })

  it('handles openQuizDb sync throw, onerror, onblocked, onupgradeneeded, onversionchange, onclose, and post-settled onsuccess', async () => {
    // 1) Sync throw from indexedDB.open
    ;(globalThis as { indexedDB?: unknown }).indexedDB = {
      open: () => {
        throw 'sync open boom'
      },
    }
    let mod = await import('@/lib/indexedDb')
    await expect(mod.openQuizDb()).rejects.toThrow(/Failed to open IndexedDB/)

    // 2) onerror with null error
    vi.resetModules()
    ;(globalThis as { indexedDB?: unknown }).indexedDB = {
      open: () => {
        const req = { error: null, onerror: null as null | (() => void) }
        queueMicrotask(() => req.onerror?.())
        return req
      },
    }
    mod = await import('@/lib/indexedDb')
    await expect(mod.openQuizDb()).rejects.toThrow(/Failed to open IndexedDB/)

    // 3) onblocked followed by late onsuccess (closes db)
    vi.resetModules()
    const closeLate = vi.fn()
    ;(globalThis as { indexedDB?: unknown }).indexedDB = {
      open: () => {
        const req = {
          result: { close: closeLate },
          onblocked: null as null | (() => void),
          onsuccess: null as null | (() => void),
        }
        queueMicrotask(() => {
          req.onblocked?.()
          req.onblocked?.() // exercises already-settled early return
          req.onsuccess?.()
        })
        return req
      },
    }
    mod = await import('@/lib/indexedDb')
    await expect(mod.openQuizDb()).rejects.toThrow(/blocked/)
    expect(closeLate).toHaveBeenCalledTimes(1)

    // 4) Upgrade skipping existing store + cached dbPromise + onversionchange + onclose
    vi.resetModules()
    const existing = new Set(['attemptsMeta'])
    const created: string[] = []
    const db = {
      objectStoreNames: { contains: (n: string) => existing.has(n) },
      createObjectStore: (n: string) => {
        created.push(n)
        existing.add(n)
      },
      close: vi.fn(),
      onversionchange: null as null | (() => void),
      onclose: null as null | (() => void),
    }
    const openSpy = vi.fn(() => {
      const req = {
        result: db,
        onupgradeneeded: null as null | (() => void),
        onsuccess: null as null | (() => void),
      }
      queueMicrotask(() => {
        req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    })
    ;(globalThis as { indexedDB?: unknown }).indexedDB = { open: openSpy }
    mod = await import('@/lib/indexedDb')
    const first = await mod.openQuizDb()
    const second = await mod.openQuizDb()
    expect(first).toBe(second)
    expect(openSpy).toHaveBeenCalledTimes(1)
    expect(created).not.toContain('attemptsMeta')
    expect(created).toContain('attemptsPayload')

    db.onversionchange?.()
    expect(db.close).toHaveBeenCalledTimes(1)
    await mod.openQuizDb()
    expect(openSpy).toHaveBeenCalledTimes(2)

    db.onclose?.()
    await mod.openQuizDb()
    expect(openSpy).toHaveBeenCalledTimes(3)
  })

  it('handles runIdbTransaction failures: db.transaction throw, sync executor throw, async reject, tx.onerror, tx.onabort', async () => {
    const dbBase = {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => {},
      close: () => {},
      onversionchange: null,
      onclose: null,
    }

    const setupWithTx = (txFactory: () => unknown) => {
      ;(globalThis as { indexedDB?: unknown }).indexedDB = {
        open: () => {
          const req = {
            result: { ...dbBase, transaction: txFactory },
            onsuccess: null as null | (() => void),
          }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      }
    }

    // 1) db.transaction throws non-Error
    setupWithTx(() => {
      throw 'tx boom'
    })
    let mod = await import('@/lib/indexedDb')
    await expect(mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readonly', async () => 1)).rejects.toThrow(
      /Failed to start/
    )

    // 2) executor throws synchronously and abort throws
    vi.resetModules()
    setupWithTx(() => ({
      error: null,
      abort: () => {
        throw new Error('already closed')
      },
      oncomplete: null,
      onerror: null,
      onabort: null,
    }))
    mod = await import('@/lib/indexedDb')
    await expect(
      mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readonly', () => {
        throw 'sync fail'
      })
    ).rejects.toThrow(/IndexedDB operation failed/)

    // 3) async executor rejection aborts tx (with tx.onerror firing after abort, and abort throwing)
    vi.resetModules()
    setupWithTx(() => {
      const tx = {
        error: new Error('async fail'),
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        abort: () => {
          tx.onabort?.()
          tx.onerror?.()
          tx.oncomplete?.()
          throw new Error('abort already done')
        },
      }
      return tx
    })
    mod = await import('@/lib/indexedDb')
    await expect(
      mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readwrite', async () => {
        throw new Error('async fail')
      })
    ).rejects.toThrow(/async fail/)

    // 3b) tx.onerror fires synchronously via abort inside executor sync throw (covers txDone.catch)
    vi.resetModules()
    setupWithTx(() => {
      const tx = {
        error: new Error('sync tx abort'),
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        abort: () => {
          tx.onabort?.()
        },
      }
      return tx
    })
    mod = await import('@/lib/indexedDb')
    await expect(
      mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readonly', () => {
        throw new Error('sync boom')
      })
    ).rejects.toThrow(/sync boom/)

    // 4) tx.onerror & tx.onabort with null error
    vi.resetModules()
    setupWithTx(() => {
      const tx = {
        error: null,
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        abort: () => {},
      }
      queueMicrotask(() => {
        tx.onerror?.()
        tx.onabort?.()
      })
      return tx
    })
    mod = await import('@/lib/indexedDb')
    await expect(
      mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readonly', async () => 'x')
    ).rejects.toThrow(/transaction failed/)

    vi.resetModules()
    setupWithTx(() => {
      const tx = {
        error: null,
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        abort: () => {},
      }
      queueMicrotask(() => {
        tx.onabort?.()
        tx.onerror?.()
      })
      return tx
    })
    mod = await import('@/lib/indexedDb')
    await expect(
      mod.runIdbTransaction([mod.IDB_STORES.ATTEMPTS_META], 'readonly', async () => 'x')
    ).rejects.toThrow(/aborted/)
  })
})
