import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useTestSessionStore } from '../stores/testSession'

const DEFAULT_TITLE = 'CBT Quiz Arena — Free Online CBT Exam Simulator'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView
    },
    {
      path: '/test',
      name: 'test',
      component: () => import('../views/TestView.vue')
    },
    {
      path: '/result',
      name: 'result',
      component: () => import('../views/ResultView.vue')
    }
  ]
})

router.beforeEach((to) => {
  const store = useTestSessionStore()
  if (to.name === 'result') {
    if (!store.isActive) return { name: 'home' }
    // Never reveal answers on /result while a test is still in progress.
    if (!store.isCompleted) return { name: 'test' }
  }
  if (to.name === 'test') {
    if (!store.isActive) return { name: 'home' }
    if (store.isCompleted) return { name: 'result' }
  }
  return true
})

router.afterEach((to) => {
  const store = useTestSessionStore()
  const quizTitle = store.config.title?.trim()
  switch (to.name) {
    case 'test':
      document.title = quizTitle ? `${quizTitle} — CBT Quiz Arena` : 'Quiz — CBT Quiz Arena'
      break
    case 'result':
      document.title = quizTitle
        ? `${quizTitle} - Result | CBT Quiz Arena`
        : 'Quiz - Result | CBT Quiz Arena'
      break
    default:
      document.title = DEFAULT_TITLE
      break
  }
})

export default router
