import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { QuestionStatus, type RawQuestion } from '@/types'

const createFakeIndexedDb = () => {
  const stores = new Map<string, Map<string, unknown>>()
  let forceNextQuotaError = false

  const ensureStore = (name: string) => {
    let store = stores.get(name)
    if (!store) {
      store = new Map()
      stores.set(name, store)
    }
    return store
  }

  const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v))

  const db = {
    objectStoreNames: { contains: (n: string) => stores.has(n) },
    createObjectStore: (n: string) => ensureStore(n),
    close: () => {},
    onversionchange: null,
    onclose: null,
    transaction: (names: string | string[], mode: IDBTransactionMode) => {
      const storeNames = Array.isArray(names) ? names : [names]
      const snapshots = new Map(storeNames.map((n) => [n, clone(ensureStore(n))]))

      const tx = {
        error: null as unknown,
        oncomplete: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
        onabort: null as ((ev: Event) => void) | null,
        _aborted: false,
        _pending: 0,
        _done: false,
        _fail: (err: unknown) => {
          if (tx._done) return
          tx._done = true
          tx._aborted = true
          tx.error = err
          for (const [n, snap] of snapshots) stores.set(n, snap)
          tx.onerror?.({} as Event)
          tx.onabort?.({} as Event)
        },
        _tick: () => {
          tx._pending--
          if (tx._pending === 0 && !tx._aborted && !tx._done) {
            setTimeout(() => {
              if (tx._pending === 0 && !tx._aborted && !tx._done) {
                tx._done = true
                tx.oncomplete?.({} as Event)
              }
            }, 0)
          }
        },
        abort: () => tx._fail(new Error('Transaction aborted')),
        objectStore: (name: string) => {
          const makeReq = <T>(executor: () => T) => {
            tx._pending++
            const req = {
              result: undefined as unknown as T,
              error: null as unknown,
              onsuccess: null as ((ev: Event) => void) | null,
              onerror: null as ((ev: Event) => void) | null,
            }
            queueMicrotask(() => {
              if (tx._aborted) return
              try {
                req.result = executor()
                req.onsuccess?.({} as Event)
              } catch (err) {
                req.error = err
                req.onerror?.({} as Event)
                if (!tx._aborted) tx._fail(err)
              } finally {
                tx._tick()
              }
            })
            return req
          }

          return {
            get: (id: string) => makeReq(() => clone(ensureStore(name).get(id))),
            getAll: () => makeReq(() => Array.from(ensureStore(name).values()).map(clone)),
            getAllKeys: () => makeReq(() => Array.from(ensureStore(name).keys())),
            put: (value: { id: string }) => {
              if (mode !== 'readwrite') throw new Error('ReadOnlyError')
              return makeReq(() => {
                if (forceNextQuotaError && name.endsWith('Payload')) {
                  forceNextQuotaError = false
                  const err = new Error('QuotaExceededError')
                  err.name = 'QuotaExceededError'
                  throw err
                }
                ensureStore(name).set(value.id, clone(value))
                return value.id
              })
            },
            delete: (id: string) => {
              if (mode !== 'readwrite') throw new Error('ReadOnlyError')
              return makeReq(() => {
                ensureStore(name).delete(id)
              })
            },
            clear: () => {
              if (mode !== 'readwrite') throw new Error('ReadOnlyError')
              return makeReq(() => {
                ensureStore(name).clear()
              })
            },
          }
        },
      }
      return tx
    },
  }

  return {
    stores,
    injectQuotaErrorOnce: () => {
      forceNextQuotaError = true
    },
    indexedDB: {
      open: () => {
        const req = {
          result: db,
          error: null,
          onupgradeneeded: null as (() => void) | null,
          onsuccess: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onblocked: null as (() => void) | null,
        }
        queueMicrotask(() => {
          req.onupgradeneeded?.()
          req.onsuccess?.()
        })
        return req
      },
    },
  }
}

const makeQuestions = (): RawQuestion[] => [
  { id: 1, question: 'Q1', options: { A: '1', B: '2' }, answer: 'B' },
  { id: 2, question: 'Q2', options: { A: '3', B: '4' }, answer: 'A' },
]

const makeAttempts = (qs: RawQuestion[]) =>
  Object.fromEntries(
    qs.map((q) => [q.id, { questionId: q.id, selectedOption: q.answer, textResponse: null, status: QuestionStatus.ANSWERED }])
  )

describe('quizHistory IndexedDB store', () => {
  let fake: ReturnType<typeof createFakeIndexedDb>
  let useQuizHistoryStore: typeof import('@/stores/quizHistory').useQuizHistoryStore
  let MAX_NON_FAVORITE_HISTORY: number
  let MAX_SAVED_DRAFTS: number

  beforeEach(async () => {
    vi.resetModules()
    fake = createFakeIndexedDb()
    ;(globalThis as unknown as { indexedDB: unknown }).indexedDB = fake.indexedDB
    const mod = await import('@/stores/quizHistory')
    useQuizHistoryStore = mod.useQuizHistoryStore
    MAX_NON_FAVORITE_HISTORY = mod.MAX_NON_FAVORITE_HISTORY
    MAX_SAVED_DRAFTS = mod.MAX_SAVED_DRAFTS
    setActivePinia(createPinia())
  })

  it('enforces 20 non-favorite cap while protecting favorites and syncing meta/payload', async () => {
    const store = useQuizHistoryStore()
    const qs = makeQuestions()

    await store.saveOrUpdateAttempt({
      id: 'fav-0',
      completedAt: new Date(1000).toISOString(),
      config: { title: 'Fav', duration: 5, enableNegativeMarking: true, marksPerQuestion: 4, negativeMarks: 1 },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 120,
    })
    await store.toggleFavorite('fav-0')

    for (let i = 0; i < 22; i++) {
      await store.saveOrUpdateAttempt({
        id: `reg-${i}`,
        completedAt: new Date(2000 + i).toISOString(),
        config: { title: `Reg ${i}`, duration: 5, enableNegativeMarking: true },
        questions: qs,
        attempts: makeAttempts(qs),
        timeRemainingSec: 120,
      })
    }

    expect(store.favoriteCount).toBe(1)
    expect(store.nonFavoriteCount).toBe(MAX_NON_FAVORITE_HISTORY)
    expect(fake.stores.get('attemptsMeta')?.size).toBe(21)
    expect(fake.stores.get('attemptsPayload')?.size).toBe(21)
    expect(fake.stores.get('attemptsMeta')?.has('fav-0')).toBe(true)
    expect(fake.stores.get('attemptsMeta')?.has('reg-0')).toBe(false)

    const fullFav = await store.getFullEntry('fav-0')
    expect(fullFav?.summary.total).toBe(8)
    expect(fullFav?.summary.maxMarks).toBe(8)
  })

  it('rolls back on QuotaExceededError and retries cleanly after pruning oldest non-favorite', async () => {
    const store = useQuizHistoryStore()
    const qs = makeQuestions()

    await store.saveOrUpdateAttempt({
      id: 'fav-0',
      completedAt: new Date(1000).toISOString(),
      config: { title: 'Fav', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 100,
    })
    await store.toggleFavorite('fav-0')
    await store.saveOrUpdateAttempt({
      id: 'old-reg',
      completedAt: new Date(2000).toISOString(),
      config: { title: 'Old', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 100,
    })

    fake.injectQuotaErrorOnce()
    const res = await store.saveOrUpdateAttempt({
      id: 'new-reg',
      completedAt: new Date(3000).toISOString(),
      config: { title: 'New', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 100,
    })

    expect(res.saved).toBe(true)
    expect(fake.stores.get('attemptsMeta')?.has('fav-0')).toBe(true)
    expect(fake.stores.get('attemptsMeta')?.has('old-reg')).toBe(false)
    expect(fake.stores.get('attemptsMeta')?.has('new-reg')).toBe(true)
    expect(fake.stores.get('attemptsMeta')?.size).toBe(fake.stores.get('attemptsPayload')?.size)
  })

  it('caps drafts at 5, keeps drafts on clearAll/clearNonFavorites, and detects orphan meta', async () => {
    const store = useQuizHistoryStore()
    const qs = makeQuestions()

    for (let i = 0; i < 6; i++) {
      await store.saveDraft({
        id: `d-${i}`,
        savedAt: new Date(1000 + i).toISOString(),
        hasSeenInstructions: true,
        config: { title: `D${i}`, duration: 5, enableNegativeMarking: true },
        questions: qs,
        attempts: makeAttempts(qs),
        currentIndex: 0,
        timeRemainingSec: 200,
      })
    }
    expect(store.drafts).toHaveLength(MAX_SAVED_DRAFTS)
    expect(fake.stores.get('draftsPayload')?.has('d-0')).toBe(false)

    await Promise.all([
      store.saveOrUpdateAttempt({ id: 'a1', config: { duration: 5, enableNegativeMarking: true }, questions: qs, attempts: makeAttempts(qs), timeRemainingSec: 10 }),
      store.saveOrUpdateAttempt({ id: 'a2', config: { duration: 5, enableNegativeMarking: true }, questions: qs, attempts: makeAttempts(qs), timeRemainingSec: 10 }),
    ])
    expect(store.entries).toHaveLength(2)

    fake.stores.get('attemptsPayload')?.delete('a1')
    await store.rehydrateFromStorage()
    expect(store.entries).toHaveLength(1)
    expect(await store.getFullEntry('a1')).toBeNull()

    await store.clearAll()
    expect(fake.stores.get('attemptsMeta')?.size).toBe(0)
    expect(fake.stores.get('attemptsPayload')?.size).toBe(0)
    expect(fake.stores.get('draftsMeta')?.size).toBe(MAX_SAVED_DRAFTS)
  })

  it('covers createAttemptId fallback, updating existing attempts, manual score updates, clearNonFavorites, deleteEntry, deleteDraft, and error/unavailable branches', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const qs = makeQuestions()
    const { createAttemptId } = await import('@/stores/quizHistory')
    const origUuid = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    expect(createAttemptId()).toMatch(/^attempt_/)
    Object.defineProperty(crypto, 'randomUUID', { value: origUuid, configurable: true })

    // Unavailable IndexedDB branch on every method
    const origIdb = (globalThis as { indexedDB?: unknown }).indexedDB
    ;(globalThis as { indexedDB?: unknown }).indexedDB = undefined
    const unavailStore = useQuizHistoryStore()
    expect((await unavailStore.saveOrUpdateAttempt({ id: 'x', config: { duration: 1, enableNegativeMarking: true }, questions: qs, attempts: {}, timeRemainingSec: 0 })).saved).toBe(false)
    expect((await unavailStore.saveDraft({ id: 'd', config: { duration: 1, enableNegativeMarking: true }, questions: qs, attempts: {}, currentIndex: 0, timeRemainingSec: 0, hasSeenInstructions: false })).saved).toBe(false)
    expect(await unavailStore.getFullEntry('x')).toBeNull()
    expect(await unavailStore.getFullDraft('d')).toBeNull()
    await unavailStore.deleteDraft('d')
    expect((await unavailStore.updateAttemptManualScores('x', {}, { enableNegativeMarking: true }, qs)).saved).toBe(false)
    await unavailStore.toggleFavorite('x')
    await unavailStore.deleteEntry('x')
    await unavailStore.clearNonFavorites()
    await unavailStore.clearAll()

    // Restore fake IDB with fresh module
    vi.resetModules()
    ;(globalThis as { indexedDB?: unknown }).indexedDB = origIdb
    const freshMod = await import('@/stores/quizHistory')
    setActivePinia(createPinia())
    const store = freshMod.useQuizHistoryStore()

    // Seed malformed meta + orphan draft before hydration
    fake.stores.set('attemptsMeta', new Map([['bad', { id: 'bad' }]]))
    fake.stores.set('attemptsPayload', new Map())
    fake.stores.set('draftsMeta', new Map([
      ['bad-d', { id: 'bad-d' }],
      ['orphan-d', { id: 'orphan-d', savedAt: 'invalid', config: { duration: 5, enableNegativeMarking: true } }],
    ]))
    fake.stores.set('draftsPayload', new Map())
    await Promise.all([store.ensureHydrated(), store.ensureHydrated()])
    expect(store.entries).toHaveLength(0)
    expect(store.drafts).toHaveLength(0)
    fake.stores.get('draftsMeta')?.clear()
    fake.stores.get('attemptsMeta')?.clear()

    // Save + update existing attempt, strict draft, manual scores, favorite, sorting w/ NaN dates
    await store.saveOrUpdateAttempt({
      id: 'u1',
      completedAt: 'invalid-date',
      config: { title: 'U1', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 50,
    })
    await store.saveOrUpdateAttempt({
      id: 'u1',
      config: { title: 'U1 updated', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 40,
      overtimeSec: 12,
      wasPausedOrResumed: true,
    })
    expect((await store.getFullEntry('u1'))?.overtimeSec).toBe(12)

    await store.saveOrUpdateAttempt({
      id: 'u2',
      completedAt: 'invalid-date-2',
      config: { title: 'U2', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 10,
    })
    await store.saveOrUpdateAttempt({
      id: 'u3',
      completedAt: new Date(5000).toISOString(),
      config: { title: 'U3', duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 10,
    })
    expect(store.sortedEntries.length).toBe(3)
    await store.toggleFavorite('u1')
    await store.toggleFavorite('nonexistent')
    expect(store.sortedEntries[0].id).toBe('u1')
    expect(store.favoriteCount).toBe(1)
    expect(store.nonFavoriteCount).toBe(2)

    // Exercise sortedDrafts with both valid and invalid savedAt dates
    await store.saveDraft({
      id: 'sort-d1',
      savedAt: 'invalid-date',
      hasSeenInstructions: false,
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: {},
      currentIndex: 0,
      timeRemainingSec: 10,
    })
    await store.saveDraft({
      id: 'sort-d2',
      savedAt: new Date(9000).toISOString(),
      hasSeenInstructions: false,
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: {},
      currentIndex: 0,
      timeRemainingSec: 10,
    })
    expect(store.sortedDrafts[0].id).toBe('sort-d2')
    await store.deleteDraft('sort-d1')
    await store.deleteDraft('sort-d2')

    expect((await store.updateAttemptManualScores('missing', {}, { enableNegativeMarking: true }, qs)).saved).toBe(false)
    expect((await store.updateAttemptManualScores('u1', makeAttempts(qs), { enableNegativeMarking: true }, qs)).saved).toBe(true)

    await store.saveDraft({
      id: 'strict-d',
      savedAt: 'invalid-date',
      hasSeenInstructions: true,
      config: { title: 'SD', duration: 5, enableNegativeMarking: true, strictExamClock: true },
      questions: qs,
      attempts: makeAttempts(qs),
      currentIndex: 99,
      timeRemainingSec: 100,
      endsAt: 999999,
    })
    expect((await store.getFullDraft('strict-d'))?.endsAt).toBe(999999)
    expect(await store.getFullDraft('missing-d')).toBeNull()
    await store.deleteDraft('strict-d')

    await store.clearNonFavorites()
    expect(store.entries.map((e) => e.id)).toEqual(['u1'])
    await store.deleteEntry('u1')
    expect(store.entries).toHaveLength(0)

    // Quota full with NO non-favorite left to prune (attempt & draft)
    await store.saveOrUpdateAttempt({
      id: 'only-fav',
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 10,
    })
    await store.toggleFavorite('only-fav')
    fake.injectQuotaErrorOnce()
    const fullAttempt = await store.saveOrUpdateAttempt({
      id: 'new-full',
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      timeRemainingSec: 10,
    })
    expect(fullAttempt.saved).toBe(false)
    expect(fullAttempt.error).toMatch(/full/i)

    // Draft quota retry (prunes oldest draft) and quota full with no draft to prune
    await store.saveDraft({
      id: 'old-d',
      savedAt: new Date(1000).toISOString(),
      hasSeenInstructions: true,
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      currentIndex: 0,
      timeRemainingSec: 20,
    })
    fake.injectQuotaErrorOnce()
    const retryDraft = await store.saveDraft({
      id: 'new-d',
      savedAt: new Date(2000).toISOString(),
      hasSeenInstructions: true,
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      currentIndex: 0,
      timeRemainingSec: 20,
    })
    expect(retryDraft.saved).toBe(true)
    expect(store.drafts.map((d) => d.id)).toEqual(['new-d'])

    fake.injectQuotaErrorOnce()
    const fullDraft = await store.saveDraft({
      id: 'new-d',
      savedAt: new Date(3000).toISOString(),
      hasSeenInstructions: true,
      config: { duration: 5, enableNegativeMarking: true },
      questions: qs,
      attempts: makeAttempts(qs),
      currentIndex: 0,
      timeRemainingSec: 20,
    })
    expect(fullDraft.saved).toBe(false)
    expect(fullDraft.error).toMatch(/full/i)

    // Non-quota transaction failure branches across every method
    vi.resetModules()
    ;(globalThis as { indexedDB?: unknown }).indexedDB = {
      open: () => {
        const req = {
          result: {
            objectStoreNames: { contains: () => true },
            createObjectStore: () => {},
            close: () => {},
            transaction: () => {
              throw new Error('tx broken')
            },
          },
          onsuccess: null as null | (() => void),
        }
        queueMicrotask(() => req.onsuccess?.())
        return req
      },
    }
    const errMod = await import('@/stores/quizHistory')
    setActivePinia(createPinia())
    const errStore = errMod.useQuizHistoryStore()
    await errStore.ensureHydrated()
    expect(errStore.storageAvailable).toBe(false)

    // Force storageAvailable = true while transactions reject
    errStore.storageAvailable = true
    expect((await errStore.saveOrUpdateAttempt({ id: 'e', config: { duration: 1, enableNegativeMarking: true }, questions: qs, attempts: {}, timeRemainingSec: 0 })).saved).toBe(false)
    expect((await errStore.saveDraft({ id: 'e', config: { duration: 1, enableNegativeMarking: true }, questions: qs, attempts: {}, currentIndex: 0, timeRemainingSec: 0, hasSeenInstructions: false })).saved).toBe(false)
    expect(await errStore.getFullEntry('e')).toBeNull()
    expect(await errStore.getFullDraft('e')).toBeNull()
    await errStore.deleteDraft('e')
    expect((await errStore.updateAttemptManualScores('e', {}, { enableNegativeMarking: true }, qs)).saved).toBe(false)
    await errStore.toggleFavorite('e')
    await errStore.deleteEntry('e')
    await errStore.clearNonFavorites()
    await errStore.clearAll()

    warnSpy.mockRestore()
  })
})
