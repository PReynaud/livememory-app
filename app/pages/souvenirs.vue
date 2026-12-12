<script setup lang="ts">
import { computed, ref } from 'vue';
import { definePageMeta, useHead } from '#imports';
import { storeToRefs } from 'pinia';
import { useEventsStore } from '@/stores/events';
import { civilDateInTimeZone, PARIS_TIME_ZONE } from '#shared/domain/dates';
import { buildSouvenirPage, type SouvenirRange } from '#shared/domain/souvenirs';

definePageMeta({
  middleware: 'auth'
});

useHead({
  title: 'Your souvenirs'
});

const eventsStore = useEventsStore();
const { souvenirInputs, souvenirLoading, souvenirError, error } = storeToRefs(eventsStore);
const today = civilDateInTimeZone(new Date(), PARIS_TIME_ZONE);
const rangeChoice = ref<SouvenirRange | null>(null);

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

const monthPeak = computed(() => Math.max(1, ...souvenir.value.months.map(month => month.count)));

const monthHeight = (count: number) => {
  if (count <= 0) {
    return '0%';
  }

  return `${Math.max(12, Math.round((count / monthPeak.value) * 100))}%`;
};

const unresolvedLine = computed(() => {
  const names = souvenir.value.unresolved;
  if (names.length === 0) {
    return '';
  }

  if (names.length === 1) {
    return `No region for ${names[0]}.`;
  }

  if (names.length === 2) {
    return `No region for ${names[0]} and ${names[1]}.`;
  }

  const head = names.slice(0, -1).join(', ');
  return `No region for ${head}, and ${names[names.length - 1]}.`;
});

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
    <header class="space-y-1">
      <h1 class="text-2xl font-bold tracking-tight">
        Your souvenirs
      </h1>
    </header>

    <div
      v-if="showSkeleton"
      data-testid="souvenir-skeleton"
      class="space-y-3"
      aria-busy="true"
      aria-label="Loading"
    >
      <USkeleton class="h-11 w-full rounded-xl" />
      <USkeleton class="h-24 w-full rounded-2xl" />
    </div>

    <AppLoadError
      v-else-if="failed"
      testid="souvenir-error"
      @retry="load"
    />

    <template v-else>
      <div
        class="lm-list-tabs"
        role="tablist"
        aria-label="Souvenir range"
        data-testid="souvenir-range"
      >
        <button
          type="button"
          class="lm-list-tab"
          role="tab"
          :aria-selected="range === 'year'"
          @click="rangeChoice = 'year'"
        >
          This year
        </button>
        <button
          type="button"
          class="lm-list-tab"
          role="tab"
          :aria-selected="range === 'all'"
          @click="rangeChoice = 'all'"
        >
          All time
        </button>
      </div>

      <section
        class="lm-card p-4"
        data-testid="souvenir-counts"
        aria-label="Counts"
      >
        <div class="flex">
          <div class="min-w-0 flex-1 px-3 text-center first:pl-0">
            <p class="text-[28px] font-bold leading-tight tracking-tight tabular-nums">
              {{ souvenir.shows }}
            </p>
            <p class="mt-1.5 text-xs tracking-wide text-muted">
              Shows
            </p>
          </div>
          <div class="min-w-0 flex-1 border-l border-[var(--border)] px-3 text-center">
            <p class="text-[28px] font-bold leading-tight tracking-tight tabular-nums">
              {{ souvenir.artists }}
            </p>
            <p class="mt-1.5 text-xs tracking-wide text-muted">
              Artists
            </p>
          </div>
          <div class="min-w-0 flex-1 border-l border-[var(--border)] px-3 text-center last:pr-0">
            <p class="text-[28px] font-bold leading-tight tracking-tight tabular-nums">
              {{ souvenir.cities }}
            </p>
            <p class="mt-1.5 text-xs tracking-wide text-muted">
              Cities
            </p>
          </div>
        </div>
      </section>

      <template v-if="souvenir.detailed">
        <section
          v-if="souvenir.returning.length"
          class="lm-card space-y-3 p-4"
          data-testid="souvenir-returning"
          aria-labelledby="souvenir-returning-heading"
        >
          <h2
            id="souvenir-returning-heading"
            class="text-xs font-semibold uppercase tracking-[0.08em] text-muted"
          >
            You went back
          </h2>
          <ul class="space-y-2">
            <li
              v-for="artist in souvenir.returning"
              :key="artist.name"
              class="flex items-baseline justify-between gap-3"
            >
              <span>{{ artist.name }}</span>
              <span class="tabular-nums text-muted">{{ artist.count }}</span>
            </li>
          </ul>
          <p
            v-if="souvenir.returningMore"
            class="text-sm text-muted"
          >
            and {{ souvenir.returningMore }} more
          </p>
        </section>

        <section
          v-if="souvenir.bubbles.length || unresolvedLine"
          class="lm-card space-y-3 p-4"
          data-testid="souvenir-places"
        >
          <AppSouvenirMap
            v-if="souvenir.bubbles.length"
            :bubbles="souvenir.bubbles"
          />
          <p
            v-if="unresolvedLine"
            data-testid="souvenir-unresolved"
            class="text-sm text-muted"
          >
            {{ unresolvedLine }}
          </p>
        </section>

        <section
          v-if="souvenir.months.length"
          data-testid="souvenir-busiest"
          class="lm-card p-4"
          aria-label="Concerts by month"
        >
          <div class="flex items-end gap-1 overflow-x-auto">
            <div
              v-for="month in souvenir.months"
              :key="month.key"
              class="flex min-w-7 flex-1 flex-col items-center"
              data-testid="souvenir-month"
              :data-count="month.count"
            >
              <span class="h-3 text-[9px] leading-none text-muted">{{ month.yearLabel }}</span>
              <div class="flex h-16 w-full items-end border-b border-[var(--border)]">
                <div
                  class="w-full rounded-t-sm bg-[#FF4D8A]"
                  :style="{ height: monthHeight(month.count) }"
                />
              </div>
              <span class="mt-1 text-[10px] leading-none text-muted">{{ month.label }}</span>
            </div>
          </div>
        </section>
      </template>
    </template>
  </UContainer>
</template>
