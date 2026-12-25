import { watch } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useTestSessionStore } from '../stores/testSession'
import { activeMessages, currentLocale, tf } from '../i18n'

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

const syncDocumentTitle = (routeName: unknown) => {
  const store = useTestSessionStore()
  const quizTitle = store.config.title?.trim() || activeMessages.value.common.quizDefault
  switch (routeName) {
    case 'test':
      document.title = tf(activeMessages.value.titles.test, { title: quizTitle })
      break
    case 'result':
      document.title = tf(activeMessages.value.titles.result, { title: quizTitle })
      break
    default:
      document.title = activeMessages.value.titles.home
      break
  }
}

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
  syncDocumentTitle(to.name)
})

watch(currentLocale, () => {
  syncDocumentTitle(router.currentRoute.value.name)
})

export default router
