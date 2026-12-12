<script setup lang="ts">
import { ref } from 'vue'
import type { ITracker } from '@price-tracker/shared'

const api = useApi()
const toast = useToast()

// Fetch trackers via our typed @price-tracker/api-client
const {
  data: trackers,
  pending,
  error,
  refresh: refreshTrackers
} = useAsyncData<ITracker[]>('trackers-list', () => api.trackers.getAll())

// Direct URL Modal State (Nuxt UI v4 v-model:open)
const isAddUrlModalOpen = ref(false)
const newUrl = ref('')
const newTargetPrice = ref<number | undefined>(undefined)
const isCreating = ref(false)

const getStoreBadgeColor = (store: string) => {
  if (store.includes('x-kom')) return 'primary'
  if (store.includes('morele')) return 'info'
  return 'neutral'
}

const isTargetReached = (tracker: ITracker) => {
  return (
    typeof tracker.currentPrice === 'number'
    && tracker.currentPrice > 0
    && tracker.currentPrice <= tracker.targetPrice
  )
}

const handleCreateByUrl = async () => {
  if (!newUrl.value.trim() || !newTargetPrice.value) return

  isCreating.value = true
  try {
    await api.trackers.create({
      url: newUrl.value.trim(),
      targetPrice: newTargetPrice.value
    })

    toast.add({
      title: 'Tracker created!',
      description: 'Worker is scraping product details now.',
      icon: 'i-heroicons-check-circle',
      color: 'primary'
    })

    newUrl.value = ''
    newTargetPrice.value = undefined
    isAddUrlModalOpen.value = false
    await refreshTrackers()
  } catch {
    toast.add({
      title: 'Invalid URL or API error',
      description: 'Make sure the URL is a valid x-kom.pl or morele.net product link.',
      icon: 'i-heroicons-exclamation-circle',
      color: 'error'
    })
  } finally {
    isCreating.value = false
  }
}

const deleteTracker = async (id: string | undefined) => {
  if (!id) return
  if (!confirm('Are you sure you want to delete this tracker?')) return

  try {
    await api.trackers.remove(id)
    toast.add({
      title: 'Tracker deleted',
      color: 'primary',
      icon: 'i-heroicons-trash'
    })
    await refreshTrackers()
  } catch {
    toast.add({
      title: 'Failed to delete tracker',
      color: 'error',
      icon: 'i-heroicons-exclamation-circle'
    })
  }
}
</script>

<template>
  <UContainer class="space-y-8">
    <!-- Top Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold text-gray-900 dark:text-white">
          My Trackers
        </h1>
        <p class="text-gray-500">
          Monitoring x-kom.pl & morele.net every 2 hours. Click any item for its 30-day chart.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <UButton
          color="primary"
          icon="i-heroicons-plus"
          @click="isAddUrlModalOpen = true"
        >
          Add Product URL
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          icon="i-heroicons-arrow-path"
          :loading="pending"
          @click="refreshTrackers()"
        >
          Refresh
        </UButton>
      </div>
    </div>

    <!-- Loading Spinner -->
    <div
      v-if="pending"
      class="flex justify-center py-12"
    >
      <UIcon
        name="i-heroicons-arrow-path"
        class="w-10 h-10 animate-spin text-primary"
      />
    </div>

    <!-- Error State -->
    <UAlert
      v-else-if="error"
      icon="i-heroicons-exclamation-triangle"
      color="error"
      variant="soft"
      title="Failed to load trackers"
      description="Make sure your NestJS API and MongoDB are running."
    />

    <!-- Empty State -->
    <div
      v-else-if="!trackers || trackers.length === 0"
      class="text-center py-14 bg-white dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800"
    >
      <UIcon
        name="i-heroicons-inbox"
        class="w-12 h-12 text-gray-400 mx-auto mb-3"
      />
      <h3 class="text-lg font-medium text-gray-900 dark:text-white">
        No trackers yet
      </h3>
      <p class="text-gray-500 mt-1">
        Search for a product or click "Add Product URL" above to start monitoring.
      </p>
      <div class="flex justify-center gap-3 mt-5">
        <UButton
          to="/"
          color="primary"
        >
          Search Products
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          @click="isAddUrlModalOpen = true"
        >
          Paste URL
        </UButton>
      </div>
    </div>

    <!-- Trackers Grid -->
    <div
      v-else
      class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
    >
      <UCard
        v-for="tracker in trackers"
        :key="tracker._id"
        :class="[
          'flex flex-col h-full transition-all',
          isTargetReached(tracker)
            ? 'ring-2 ring-green-500'
            : 'hover:ring-2 hover:ring-primary'
        ]"
      >
        <!-- Product Image -->
        <div class="h-44 w-full bg-white rounded-lg p-3 mb-4 flex items-center justify-center border border-gray-100">
          <img
            v-if="tracker.imageUrl"
            :src="tracker.imageUrl"
            :alt="tracker.title || 'Product'"
            class="max-h-full max-w-full object-contain"
          >
          <UIcon
            v-else
            name="i-heroicons-photo"
            class="w-12 h-12 text-gray-300"
          />
        </div>

        <!-- Store & Status Badges -->
        <div class="flex justify-between items-center gap-2 mb-3">
          <UBadge
            :color="getStoreBadgeColor(tracker.store)"
            variant="soft"
          >
            {{ tracker.store }}
          </UBadge>

          <UBadge
            v-if="isTargetReached(tracker)"
            color="success"
            variant="subtle"
            icon="i-heroicons-check-badge"
          >
            Target Reached!
          </UBadge>
          <UBadge
            v-else
            :color="tracker.lastStatus === 'ok' ? 'primary' : tracker.lastStatus === 'failed' ? 'error' : 'neutral'"
            variant="subtle"
          >
            {{ tracker.lastStatus }}
          </UBadge>
        </div>

        <!-- Product Title -->
        <NuxtLink
          :to="`/trackers/${tracker._id}`"
          class="font-semibold text-gray-900 dark:text-white hover:text-primary line-clamp-2 mb-4"
        >
          {{ tracker.title || 'Scraping product details...' }}
        </NuxtLink>

        <!-- Current vs Target Price -->
        <div class="mt-auto space-y-4">
          <div class="flex justify-between items-end border-b border-gray-100 dark:border-gray-800 pb-4">
            <div>
              <p class="text-xs text-gray-500 uppercase font-bold">
                Current
              </p>
              <p
                :class="[
                  'text-2xl font-bold',
                  isTargetReached(tracker)
                    ? 'text-green-500'
                    : 'text-gray-900 dark:text-white'
                ]"
              >
                {{
                  tracker.currentPrice
                    ? `${tracker.currentPrice.toFixed(2)} ${tracker.currency}`
                    : '---'
                }}
              </p>
            </div>
            <div class="text-right">
              <p class="text-xs text-gray-500 uppercase font-bold">
                Target
              </p>
              <p class="text-lg font-semibold text-primary">
                {{ tracker.targetPrice.toFixed(2) }} {{ tracker.currency }}
              </p>
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="flex justify-between items-center pt-1">
            <UButton
              :to="`/trackers/${tracker._id}`"
              color="primary"
              variant="soft"
              size="sm"
              icon="i-heroicons-presentation-chart-line"
            >
              30-Day Chart
            </UButton>

            <div class="flex gap-1">
              <UButton
                :to="tracker.url"
                target="_blank"
                color="neutral"
                variant="ghost"
                size="sm"
                icon="i-heroicons-arrow-top-right-on-square"
              />
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                icon="i-heroicons-trash"
                @click="deleteTracker(tracker._id)"
              />
            </div>
          </div>
        </div>
      </UCard>
    </div>

    <!-- Direct URL Modal (Nuxt UI v4 v-model:open + #content slot) -->
    <UModal v-model:open="isAddUrlModalOpen">
      <template #content>
        <UCard>
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="text-base font-semibold text-gray-900 dark:text-white">
                Track Product by URL
              </h3>
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-heroicons-x-mark-20-solid"
                class="-my-1"
                @click="isAddUrlModalOpen = false"
              />
            </div>
          </template>

          <form
            class="space-y-4"
            @submit.prevent="handleCreateByUrl"
          >
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                Product URL (x-kom.pl or morele.net)
              </label>
              <UInput
                v-model="newUrl"
                type="url"
                size="lg"
                placeholder="https://www.morele.net/..."
                :disabled="isCreating"
                required
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                Target Price (PLN)
              </label>
              <UInput
                v-model.number="newTargetPrice"
                type="number"
                step="0.01"
                size="lg"
                placeholder="e.g. 1699"
                :disabled="isCreating"
                required
              />
            </div>

            <div class="flex justify-end gap-3 pt-2">
              <UButton
                color="neutral"
                variant="soft"
                @click="isAddUrlModalOpen = false"
              >
                Cancel
              </UButton>
              <UButton
                type="submit"
                color="primary"
                :loading="isCreating"
              >
                Start Tracking
              </UButton>
            </div>
          </form>
        </UCard>
      </template>
    </UModal>
  </UContainer>
</template>
