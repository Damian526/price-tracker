<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import type { ISearchResultItem, SearchSessionStatus } from '@price-tracker/shared'

const api = useApi()
const toast = useToast()

// Search & Polling State
const query = ref('')
const isLoading = ref(false)
const error = ref<string | null>(null)
const results = ref<ISearchResultItem[]>([])
const currentStatus = ref<SearchSessionStatus | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null

// Multi-Store Filter & Sort State
const selectedStore = ref<string>('all')
const sortOrder = ref<'asc' | 'desc'>('asc')
const failedImages = ref<Record<string, boolean>>({})

// Modal State (Nuxt UI v4: controlled via v-model:open)
const isModalOpen = ref(false)
const selectedProduct = ref<ISearchResultItem | null>(null)
const targetPrice = ref<number | undefined>(undefined)
const isSubmitting = ref(false)

// 1. Dynamically extract unique stores & counts from whatever the worker returned
const storeTabs = computed(() => {
  const counts: Record<string, number> = {}
  for (const item of results.value) {
    counts[item.store] = (counts[item.store] || 0) + 1
  }

  return [
    { key: 'all', label: `All Stores (${results.value.length})` },
    ...Object.entries(counts).map(([store, count]) => ({
      key: store,
      label: `${store} (${count})`
    }))
  ]
})

// 2. Find the lowest price across all results so we can highlight the #1 deal
const lowestPriceOverall = computed(() => {
  if (results.value.length === 0) return null
  return Math.min(...results.value.map(item => item.price))
})

// 3. Filter by selected store tab and sort by price
const displayedResults = computed(() => {
  const filtered
    = selectedStore.value === 'all'
      ? [...results.value]
      : results.value.filter(item => item.store === selectedStore.value)

  return filtered.sort((a, b) =>
    sortOrder.value === 'asc' ? a.price - b.price : b.price - a.price
  )
})

// Give each Polish store a distinct visual badge color
const getStoreBadgeColor = (store: string) => {
  if (store.includes('x-kom')) return 'primary'
  if (store.includes('morele')) return 'info'
  return 'neutral'
}

const stopPolling = () => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

onUnmounted(() => {
  stopPolling()
})

const handleSearch = async () => {
  if (!query.value.trim()) return

  stopPolling()
  isLoading.value = true
  error.value = null
  results.value = []
  selectedStore.value = 'all'
  failedImages.value = {}
  currentStatus.value = 'pending'

  try {
    const { sessionId } = await api.search.initiate(query.value.trim())
    pollForResults(sessionId)
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message.includes('429')) {
      error.value = 'Too many searches in a short time. Please wait 60 seconds and try again.'
    } else {
      error.value = 'Failed to connect to the API. Make sure the backend is running.'
    }
    isLoading.value = false
  }
}

const pollForResults = (sessionId: string) => {
  pollTimer = setInterval(async () => {
    try {
      const session = await api.search.getSession(sessionId)
      currentStatus.value = session.status

      if (session.status === 'completed') {
        stopPolling()
        results.value = session.results
        isLoading.value = false
      } else if (session.status === 'failed') {
        stopPolling()
        error.value = 'The scraper failed to fetch results. Please try again.'
        isLoading.value = false
      }
    } catch {
      stopPolling()
      error.value = 'Lost connection while waiting for results.'
      isLoading.value = false
    }
  }, 2000)
}

const openTrackModal = (product: ISearchResultItem) => {
  selectedProduct.value = product
  // Suggest a target price ~5% lower than current price as a smart default
  targetPrice.value = Math.floor(product.price * 0.95)
  isModalOpen.value = true
}

const submitTracker = async () => {
  if (!selectedProduct.value || !targetPrice.value) return

  isSubmitting.value = true
  try {
    await api.trackers.create({
      url: selectedProduct.value.url,
      targetPrice: targetPrice.value
    })

    isModalOpen.value = false
    toast.add({
      title: 'Tracker Added!',
      description: `Monitoring ${selectedProduct.value.title} (${selectedProduct.value.store})`,
      icon: 'i-heroicons-check-circle',
      color: 'primary'
    })
  } catch {
    toast.add({
      title: 'Error adding tracker',
      description: 'Could not save tracker. Check if the API is running.',
      icon: 'i-heroicons-exclamation-circle',
      color: 'error'
    })
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="max-w-5xl mx-auto w-full space-y-8">
    <!-- 1. Search Input Bar -->
    <form
      class="flex gap-3 items-center"
      @submit.prevent="handleSearch"
    >
      <UInput
        v-model="query"
        icon="i-heroicons-magnifying-glass-20-solid"
        size="xl"
        color="primary"
        variant="outline"
        placeholder="Compare prices across x-kom & morele (e.g., MacBook Air, RTX 4070)..."
        class="flex-1"
        :disabled="isLoading"
      />
      <UButton
        type="submit"
        size="xl"
        color="primary"
        icon="i-heroicons-magnifying-glass"
        :loading="isLoading"
      >
        Compare
      </UButton>
    </form>

    <!-- 2. Error State -->
    <UAlert
      v-if="error"
      icon="i-heroicons-exclamation-triangle"
      color="error"
      variant="soft"
      :title="error"
    />

    <!-- 3. Loading State -->
    <div
      v-else-if="isLoading"
      class="text-center text-gray-500 py-14 flex flex-col items-center gap-4 bg-white dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800"
    >
      <UIcon
        name="i-heroicons-arrow-path"
        class="w-9 h-9 animate-spin text-primary"
      />
      <div class="space-y-1">
        <p class="font-medium text-gray-900 dark:text-white">
          Searching Polish stores live...
        </p>
        <p class="text-sm text-gray-500">
          Checking x-kom.pl and morele.net sequentially (takes ~6–12 seconds).
        </p>
      </div>
    </div>

    <!-- 4. Empty Results State -->
    <div
      v-else-if="currentStatus === 'completed' && results.length === 0"
      class="text-center py-12 bg-white dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800"
    >
      <UIcon
        name="i-heroicons-magnifying-glass"
        class="w-12 h-12 text-gray-400 mx-auto mb-3"
      />
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
        No products found
      </h3>
      <p class="text-gray-500 mt-1">
        We couldn't find any offers for "{{ query }}". Try a shorter model name.
      </p>
    </div>

    <!-- 5. Multi-Store Filter Bar + Results Grid -->
    <div
      v-else-if="results.length > 0"
      class="space-y-6"
    >
      <!-- Filter Tabs & Sort Control -->
      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-gray-800/60 p-3 rounded-xl border border-gray-200 dark:border-gray-800"
      >
        <!-- Store Filter Pills -->
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="tab in storeTabs"
            :key="tab.key"
            size="sm"
            :color="selectedStore === tab.key ? 'primary' : 'neutral'"
            :variant="selectedStore === tab.key ? 'solid' : 'ghost'"
            @click="selectedStore = tab.key"
          >
            {{ tab.label }}
          </UButton>
        </div>

        <!-- Sort Order Toggle -->
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          :icon="
            sortOrder === 'asc'
              ? 'i-heroicons-bars-arrow-up'
              : 'i-heroicons-bars-arrow-down'
          "
          @click="sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'"
        >
          {{ sortOrder === 'asc' ? 'Price: Low to High' : 'Price: High to Low' }}
        </UButton>
      </div>

      <!-- Product Cards Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        <UCard
          v-for="(item, index) in displayedResults"
          :key="`${item.url}-${index}`"
          :class="[
            'flex flex-col h-full transition-all',
            item.price === lowestPriceOverall
              ? 'ring-2 ring-primary shadow-md'
              : 'hover:ring-1 hover:ring-gray-300 dark:hover:ring-gray-700'
          ]"
        >
          <!-- Image Box with Graceful Fallback -->
          <div
            class="h-44 w-full bg-white rounded-lg p-3 mb-4 flex items-center justify-center overflow-hidden border border-gray-100"
          >
            <img
              v-if="item.imageUrl && !failedImages[item.url]"
              :src="item.imageUrl"
              :alt="item.title"
              class="max-h-full max-w-full object-contain"
              @error="failedImages[item.url] = true"
            >
            <UIcon
              v-else
              name="i-heroicons-photo"
              class="w-12 h-12 text-gray-300"
            />
          </div>

          <div class="flex-1 flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <!-- Store Badge + Best Deal Badge -->
              <div class="flex items-center justify-between gap-2">
                <UBadge
                  :color="getStoreBadgeColor(item.store)"
                  variant="soft"
                >
                  {{ item.store }}
                </UBadge>

                <UBadge
                  v-if="item.price === lowestPriceOverall"
                  color="success"
                  variant="subtle"
                  icon="i-heroicons-trophy"
                >
                  Best Price
                </UBadge>
              </div>

              <h3
                class="font-semibold text-gray-900 dark:text-white line-clamp-2 leading-snug"
                :title="item.title"
              >
                {{ item.title }}
              </h3>
            </div>

            <!-- Price & Action Row -->
            <div class="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-end justify-between gap-2">
              <div>
                <p class="text-xs text-gray-400">
                  Current offer
                </p>
                <span class="text-2xl font-bold text-gray-900 dark:text-white">
                  {{ item.price.toFixed(2) }} <span class="text-sm font-normal">PLN</span>
                </span>
              </div>

              <div class="flex items-center gap-1.5">
                <UButton
                  :to="item.url"
                  target="_blank"
                  color="neutral"
                  variant="ghost"
                  icon="i-heroicons-arrow-top-right-on-square"
                  aria-label="Open store page"
                />
                <UButton
                  color="primary"
                  size="sm"
                  icon="i-heroicons-bell-alert"
                  @click="openTrackModal(item)"
                >
                  Track
                </UButton>
              </div>
            </div>
          </div>
        </UCard>
      </div>
    </div>

    <!-- 6. Create Tracker Modal (Nuxt UI v4 v-model:open + #content slot) -->
    <UModal v-model:open="isModalOpen">
      <template #content>
        <UCard>
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="text-base font-semibold text-gray-900 dark:text-white">
                Create Price Alert
              </h3>
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-heroicons-x-mark-20-solid"
                class="-my-1"
                @click="isModalOpen = false"
              />
            </div>
          </template>

          <form
            class="space-y-4"
            @submit.prevent="submitTracker"
          >
            <div class="p-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 space-y-1">
              <UBadge
                v-if="selectedProduct"
                :color="getStoreBadgeColor(selectedProduct.store)"
                variant="soft"
              >
                {{ selectedProduct.store }}
              </UBadge>
              <p class="text-sm font-medium text-gray-900 dark:text-white line-clamp-2">
                {{ selectedProduct?.title }}
              </p>
              <p class="text-xs text-gray-500">
                Current price: <strong>{{ selectedProduct?.price.toFixed(2) }} PLN</strong>
              </p>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                Target Price (PLN)
              </label>
              <UInput
                v-model.number="targetPrice"
                type="number"
                step="0.01"
                size="lg"
                placeholder="e.g. 2500"
                :disabled="isSubmitting"
                required
              />
              <p class="text-xs text-gray-500 mt-1">
                We pre-filled 5% below the current price. You will get an email alert as soon as it drops to or below this target.
              </p>
            </div>

            <div class="flex justify-end gap-3 pt-2">
              <UButton
                color="neutral"
                variant="soft"
                @click="isModalOpen = false"
              >
                Cancel
              </UButton>
              <UButton
                type="submit"
                color="primary"
                :loading="isSubmitting"
              >
                Save Tracker
              </UButton>
            </div>
          </form>
        </UCard>
      </template>
    </UModal>
  </div>
</template>
