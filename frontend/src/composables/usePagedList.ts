import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import type { Paged } from '../types'

// 阶段四：管理端「加载更多」式分页通用逻辑
//   （van-list 需滚动容器且状态面复杂，管理端列表量级小，按钮式分页更直观）
export function usePagedList<T>(fetcher: (page: number, pageSize: number) => Promise<Paged<T>>) {
  const list = ref<T[]>([]) as Ref<T[]>
  const total = ref(0)
  const loading = ref(false)
  const page = ref(1)
  const pageSize = 20

  async function load(reset = true) {
    if (loading.value) return
    if (reset) page.value = 1
    loading.value = true
    try {
      const data = await fetcher(page.value, pageSize)
      list.value = reset ? data.list : [...list.value, ...data.list]
      total.value = data.total
    } finally {
      loading.value = false
    }
  }

  function loadMore() {
    page.value += 1
    return load(false)
  }

  const hasMore = computed(() => list.value.length < total.value)
  return { list, total, loading, hasMore, load, loadMore }
}
