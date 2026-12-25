export const IDB_NAME = 'cbt-quiz-arena'
export const IDB_VERSION = 1

export const IDB_STORES = {
  ATTEMPTS_META: 'attemptsMeta',
  ATTEMPTS_PAYLOAD: 'attemptsPayload',
  DRAFTS_META: 'draftsMeta',
  DRAFTS_PAYLOAD: 'draftsPayload',
} as const

export type IdbStoreName = (typeof IDB_STORES)[keyof typeof IDB_STORES]

const ALL_STORE_NAMES: IdbStoreName[] = [
  IDB_STORES.ATTEMPTS_META,
  IDB_STORES.ATTEMPTS_PAYLOAD,
  IDB_STORES.DRAFTS_META,
  IDB_STORES.DRAFTS_PAYLOAD,
]

let dbPromise: Promise<IDBDatabase> | null = null

export const isIndexedDbAvailable = (): boolean => {
  return typeof indexedDB !== 'undefined' && indexedDB !== null
}

export const isIdbQuotaError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false
  const err = error as { name?: unknown; message?: unknown }
  if (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true
  }
  return typeof err.message === 'string' && /quota/i.test(err.message)
}

export const requestToPromise = <T>(request: IDBRequest<T>): Promise<T> => {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'))
  })
}

export const openQuizDb = (): Promise<IDBDatabase> => {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is not available in this browser context.'))
  }
  if (dbPromise) return dbPromise

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false
    const fail = (err: unknown) => {
      if (settled) return
      settled = true
      dbPromise = null
      reject(err instanceof Error ? err : new Error('Failed to open IndexedDB.'))
    }

    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(IDB_NAME, IDB_VERSION)
    } catch (err) {
      fail(err)
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      for (const storeName of ALL_STORE_NAMES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' })
        }
      }
    }

    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      const db = request.result
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      db.onclose = () => {
        dbPromise = null
      }
      resolve(db)
    }

    request.onerror = () => {
      fail(request.error ?? new Error('Failed to open IndexedDB.'))
    }

    request.onblocked = () => {
      fail(new Error('Database upgrade is blocked by another open tab.'))
    }
  })

  return dbPromise
}

/**
 * Executes an operation inside a single ACID IndexedDB transaction.
 * Calls `executor(tx)` synchronously so the transaction cannot auto-commit before the
 * first request is queued, and waits for BOTH `tx.oncomplete` and `executor` to finish.
 */
export const runIdbTransaction = async <T>(
  storeNames: IdbStoreName[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T>
): Promise<T> => {
  const db = await openQuizDb()

  let tx: IDBTransaction
  try {
    tx = db.transaction(storeNames, mode)
  } catch (err) {
    throw err instanceof Error ? err : new Error('Failed to start IndexedDB transaction.')
  }

  let txSettled = false
  const txDone = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      if (txSettled) return
      txSettled = true
      resolve()
    }
    tx.onerror = () => {
      if (txSettled) return
      txSettled = true
      reject(tx.error ?? new Error('IndexedDB transaction failed.'))
    }
    tx.onabort = () => {
      if (txSettled) return
      txSettled = true
      reject(tx.error ?? new Error('IndexedDB transaction was aborted.'))
    }
  })

  let execPromise: Promise<T>
  try {
    execPromise = executor(tx)
  } catch (err) {
    try {
      tx.abort()
    } catch {
      // Transaction may already be finished/aborted
    }
    // Suppress unhandled rejection on txDone since we are rejecting immediately.
    txDone.catch(() => undefined)
    throw err instanceof Error ? err : new Error('IndexedDB operation failed.')
  }

  execPromise.catch(() => {
    try {
      tx.abort()
    } catch {
      // Transaction may already be finished/aborted
    }
  })

  const [, result] = await Promise.all([txDone, execPromise])
  return result
}
