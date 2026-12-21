import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useTestSessionStore } from '../stores/testSession'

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
  if (to.name !== 'home' && !store.isActive) {
    return { name: 'home' }
  }
  return true
})

export default router
