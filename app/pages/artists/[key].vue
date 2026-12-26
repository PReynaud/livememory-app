<script setup lang="ts">
import { computed, watch } from 'vue';
import { definePageMeta, useHead, useRoute, useRouter } from '#imports';
import { storeToRefs } from 'pinia';
import { useArtistPageStore } from '@/stores/artist-page';
import { artistPagePath, normalizeArtistPageKey } from '@/utils/artist-page';
import { formatCivilDate } from '@/utils/event-dates';

definePageMeta({
  middleware: 'auth'
});

const route = useRoute();
const router = useRouter();
const artistPageStore = useArtistPageStore();
const { page, key, loading, error } = storeToRefs(artistPageStore);

const routeKey = computed(() => {
  const value = route.params.key;
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] ?? '' : '';
});

const normalizedRouteKey = computed(() => {
  try {
    return normalizeArtistPageKey(decodeURIComponent(routeKey.value));
  } catch {
    return normalizeArtistPageKey(routeKey.value);
  }
});

const pageMatchesRoute = computed(() => {
  return Boolean(
    page.value
    && page.value.key === normalizedRouteKey.value
    && key.value === normalizedRouteKey.value
  );
});

const attendedCountLabel = computed(() => {
  const count = page.value?.attendedCount ?? 0;
  if (count === 0) {
    return '0 nights attended';
  }

  if (count === 1) {
    return '1 night attended';
  }

  return `${count} nights attended`;
});

const showError = computed(() => Boolean(error.value) && !loading.value && !pageMatchesRoute.value);
const showSkeleton = computed(() => {
  if (showError.value) {
    return false;
  }

  return loading.value || !pageMatchesRoute.value;
});
const showContent = computed(() => pageMatchesRoute.value && !loading.value && !error.value);

useHead({
  title: computed(() => (showContent.value && page.value?.preferredName) || 'Artist')
});

const hasInAppBack = () => {
  if (!import.meta.client) {
    return false;
  }

  const historyState = window.history.state as { back?: unknown } | null;
  if (historyState?.back != null) {
    return true;
  }

  const referrer = document.referrer;
  if (!referrer) {
    return false;
  }

  try {
    const url = new URL(referrer);
    if (url.origin !== window.location.origin) {
      return false;
    }

    return /^\/(home|concerts|souvenirs|artists|e)(\/|$)/.test(url.pathname);
  } catch {
    return false;
  }
};

const goBack = () => {
  if (hasInAppBack()) {
    router.back();
    return;
  }

  void router.push('/concerts');
};

watch(routeKey, (nextKey) => {
  void artistPageStore.load(nextKey);
}, { immediate: true });
</script>

<template>
  <UContainer class="max-w-3xl space-y-6 py-8">
    <button
      type="button"
      class="text-sm font-medium text-muted hover:text-[var(--fg)]"
      data-testid="artist-page-back"
      @click="goBack"
    >
      Back
    </button>

    <div
      v-if="showSkeleton"
      data-testid="artist-page-skeleton"
      class="space-y-6"
      aria-busy="true"
      aria-label="Loading"
    >
      <div class="space-y-2">
        <USkeleton class="h-10 w-2/3 rounded-xl" />
        <USkeleton class="h-4 w-40 rounded-lg" />
      </div>
      <div class="space-y-3">
        <USkeleton class="h-16 w-full rounded-xl" />
        <USkeleton class="h-16 w-full rounded-xl" />
        <USkeleton class="h-16 w-full rounded-xl" />
      </div>
    </div>

    <AppLoadError
      v-else-if="showError"
      testid="artist-page-error"
      @retry="artistPageStore.retry"
    />

    <template v-else-if="showContent && page">
      <div>
        <header class="space-y-1">
          <h1 class="text-[34px] font-bold tracking-tight leading-tight [overflow-wrap:anywhere]">
            {{ page.preferredName }}
          </h1>
          <p
            class="text-[13px] text-muted"
            data-testid="artist-page-count"
          >
            {{ attendedCountLabel }}
          </p>
        </header>

        <div
          class="mt-3 flex h-12 items-end border-b border-[var(--hairline)]"
          data-testid="artist-page-enrichment"
          aria-hidden="true"
        />

        <div class="mt-5 space-y-6">
          <section
            v-if="page.upcoming.length > 0"
            class="space-y-3"
            aria-labelledby="artist-upcoming-heading"
            data-testid="artist-page-upcoming"
          >
            <h2
              id="artist-upcoming-heading"
              class="px-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted"
            >
              Upcoming
            </h2>

            <ul
              class="space-y-2"
              data-testid="artist-page-upcoming-list"
            >
              <li
                v-for="night in page.upcoming"
                :key="night.concertId"
                class="lm-concert-row items-start"
                :data-concert-id="night.concertId"
              >
                <div class="min-w-0 flex-1 pr-4">
                  <p class="text-base font-semibold leading-snug">
                    <span>{{ formatCivilDate(night.date) }}</span>
                    <span
                      v-if="night.place"
                      class="font-normal text-[13px] text-muted"
                    >
                      · {{ night.place }}
                    </span>
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-2 pt-1">
                  <span
                    v-if="night.status === 'going'"
                    class="inline-flex h-6 shrink-0 items-center rounded-full border border-[#FF4D8A] bg-transparent px-2 text-[10px] font-semibold leading-none text-[#FF4D8A] shadow-[0_0_8px_#FF4D8A66] motion-reduce:shadow-none motion-reduce:outline motion-reduce:outline-1 motion-reduce:outline-[#FF4D8A]"
                    data-testid="artist-page-upcoming-going"
                  >
                    Going
                  </span>
                  <NuxtLink
                    :to="`/e/${night.eventId}`"
                    class="text-[13px] font-medium text-[var(--focus)]"
                    :aria-label="`Open event, ${formatCivilDate(night.date)}`"
                    data-testid="artist-page-upcoming-open-event"
                  >
                    Open event
                  </NuxtLink>
                </div>
              </li>
            </ul>
          </section>

          <section
            class="space-y-3"
            aria-labelledby="artist-history-heading"
            data-testid="artist-page-history"
          >
            <h2
              id="artist-history-heading"
              class="px-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted"
            >
              History
            </h2>

            <p
              v-if="page.sightings.length === 0"
              class="space-y-1 text-[15px] leading-[1.45] text-muted"
              data-testid="artist-page-history-empty"
            >
              <span class="block">No attended nights yet.</span>
              <span class="block">Mark a concert Attended and it will show up here.</span>
            </p>

            <ul
              v-else
              class="space-y-2"
              data-testid="artist-page-sightings"
            >
              <li
                v-for="sighting in page.sightings"
                :key="sighting.concertId"
                class="lm-concert-row items-start"
                :data-concert-id="sighting.concertId"
              >
                <div class="min-w-0 flex-1 space-y-1 pr-4">
                  <p class="text-base font-semibold leading-snug">
                    <span>{{ formatCivilDate(sighting.date) }}</span>
                    <span
                      v-if="sighting.place"
                      class="font-normal text-[13px] text-muted"
                    >
                      · {{ sighting.place }}
                    </span>
                  </p>
                  <p
                    v-if="sighting.coArtists.length > 0"
                    class="text-[13px] leading-snug text-muted"
                    data-testid="artist-page-co-artists"
                  >
                    <template
                      v-for="(coArtist, index) in sighting.coArtists"
                      :key="coArtist.key"
                    >
                      <NuxtLink
                        :to="artistPagePath(coArtist.name)"
                        class="underline-offset-2 hover:underline"
                        :aria-label="`View ${coArtist.name}`"
                      >
                        {{ coArtist.name }}
                      </NuxtLink>
                      <span v-if="index < sighting.coArtists.length - 1">, </span>
                    </template>
                  </p>
                </div>
                <NuxtLink
                  :to="`/e/${sighting.eventId}`"
                  class="shrink-0 pt-1 text-[13px] font-medium text-[var(--focus)]"
                  :aria-label="`Open event, ${formatCivilDate(sighting.date)}`"
                  data-testid="artist-page-open-event"
                >
                  Open event
                </NuxtLink>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </UContainer>
</template>
