<script setup lang="ts">
import { computed, ref } from 'vue';
import { definePageMeta, useHead, useRoute, useRouter } from '#imports';
import { storeToRefs } from 'pinia';
import { useEventsStore } from '@/stores/events';
import { civilDateInTimeZone, PARIS_TIME_ZONE } from '#shared/domain/dates';
import { artistPagePath } from '@/utils/artist-page';
import { buildSouvenirPage, parseSouvenirRange, type SouvenirRange } from '#shared/domain/souvenirs';

definePageMeta({
  middleware: 'auth'
});

useHead({
  title: 'You went back'
});

const eventsStore = useEventsStore();
const route = useRoute();
const router = useRouter();
const { souvenirInputs, souvenirLoading, souvenirError, error } = storeToRefs(eventsStore);
const today = civilDateInTimeZone(new Date(), PARIS_TIME_ZONE);
const rangeChoice = ref<SouvenirRange | null>(parseSouvenirRange(route.query.range));

const range = computed<SouvenirRange>(() => {
  if (rangeChoice.value) {
    return rangeChoice.value;
  }

  const thisYear = buildSouvenirPage(souvenirInputs.value, { range: 'year', today });
  return thisYear.shows > 0 ? 'year' : 'all';
});

const souvenir = computed(() => buildSouvenirPage(souvenirInputs.value, {
  range: range.value,
  today
}));

const failed = computed(() => error.value || souvenirError.value);
const showSkeleton = computed(() => souvenirLoading.value && souvenirInputs.value.length === 0 && !failed.value);

const selectRange = (next: SouvenirRange) => {
  rangeChoice.value = next;
  void router.replace({ query: { range: next } });
};

const load = async () => {
  const seen = souvenirInputs.value.length > 0;
  if (!seen) {
    eventsStore.souvenirLoading = true;
  }

  try {
    const eventsResult = await eventsStore.fetchEvents({ silent: true });
    if (eventsResult.error) {
      return;
    }

    await eventsStore.loadSouvenirConcerts({ silent: seen });
  } finally {
    eventsStore.souvenirLoading = false;
  }
};

if (import.meta.server) {
  await load();
} else {
  void load();
}
</script>

<template>
  <UContainer class="max-w-3xl space-y-4 py-8">
    <header class="space-y-2">
      <NuxtLink
        :to="{ path: '/souvenirs', query: { range } }"
        class="text-sm font-medium text-[var(--focus)]"
      >
        Your souvenirs
      </NuxtLink>
      <h1 class="text-2xl font-bold tracking-tight">
        You went back
      </h1>
    </header>

    <div
      v-if="showSkeleton"
      data-testid="souvenir-returning-skeleton"
      class="space-y-3"
      aria-busy="true"
      aria-label="Loading"
    >
      <USkeleton class="h-11 w-full rounded-xl" />
      <USkeleton class="h-24 w-full rounded-2xl" />
    </div>

    <AppLoadError
      v-else-if="failed"
      testid="souvenir-returning-error"
      @retry="load"
    />

    <template v-else>
      <div
        class="lm-list-tabs"
        role="tablist"
        aria-label="Souvenir range"
      >
        <button
          type="button"
          class="lm-list-tab"
          role="tab"
          :aria-selected="range === 'year'"
          @click="selectRange('year')"
        >
          This year
        </button>
        <button
          type="button"
          class="lm-list-tab"
          role="tab"
          :aria-selected="range === 'all'"
          @click="selectRange('all')"
        >
          All time
        </button>
      </div>

      <section
        class="lm-card space-y-3 p-4"
        data-testid="souvenir-returning-all"
        aria-labelledby="souvenir-returning-all-heading"
      >
        <h2
          id="souvenir-returning-all-heading"
          class="text-xs font-semibold uppercase tracking-[0.08em] text-muted"
        >
          Artists seen at least twice
        </h2>
        <p
          v-if="souvenir.returning.length === 0"
          class="text-sm text-muted"
        >
          No artist seen twice in this range.
        </p>
        <ul
          v-else
          class="space-y-2"
        >
          <li
            v-for="artist in souvenir.returning"
            :key="artist.key"
            class="flex items-baseline justify-between gap-3"
            :data-artist="artist.key"
          >
            <NuxtLink
              :to="artistPagePath(artist.name)"
              class="min-h-11 inline-flex items-center underline-offset-2 hover:underline"
              :aria-label="`View ${artist.name}`"
            >
              {{ artist.name }}
            </NuxtLink>
            <span class="tabular-nums text-muted">{{ artist.count }}</span>
          </li>
        </ul>
      </section>
    </template>
  </UContainer>
</template>
