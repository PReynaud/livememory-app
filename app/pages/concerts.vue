<script setup lang="ts">
import { computed, watch } from 'vue';
import { definePageMeta, useToast } from '#imports';
import { storeToRefs } from 'pinia';
import { useAddConcertSheetStore } from '@/stores/add-concert-sheet';
import { useEventsStore } from '@/stores/events';
import { useConcertListFilters } from '@/composables/useConcertListFilters';
import { useEventListTabs } from '@/composables/useEventListTabs';
import { CONCERT_LIST_COPY } from '@/utils/concert-list-copy';
import {
  buildConcertFilterCatalog,
  concertFilterChips,
  concertsVisibleOnList,
  eventVisibleOnConcertList,
  EVENTS_LIST_WINDOW,
  filterEventsByConcertFilters,
  groupEventsByYear,
  paginateConcertEvents,
  splitEventsForConcerts,
  type ListTab
} from '@/utils/concert-list-filters';

definePageMeta({
  middleware: 'auth'
});

const addSheet = useAddConcertSheetStore();
const eventsStore = useEventsStore();
const toast = useToast();
const { tab, setTab } = useEventListTabs();
const {
  draft,
  sheetOpen,
  sheetTab,
  filtersFor,
  activeCount,
  openSheet,
  resetDraft,
  applyDraft,
  removeCriterion,
  clearAll,
  draftCount
} = useConcertListFilters();
const {
  events,
  visibleEvents,
  attendanceByConcertId,
  loading,
  loadingMore,
  error
} = storeToRefs(eventsStore);

const hasEvents = computed(() => events.value.length > 0);
const showSkeleton = computed(() => loading.value && !error.value && !hasEvents.value);
const buckets = computed(() => splitEventsForConcerts(events.value));
const billFor = (eventId: string) => {
  return concertsVisibleOnList(
    eventsStore.concertsForEvent(eventId),
    attendanceByConcertId.value
  );
};
const eventsOnList = (rows: typeof buckets.value.past) => {
  return rows.filter(event => eventVisibleOnConcertList(
    eventsStore.concertIdsForEvent(event.id),
    attendanceByConcertId.value
  ));
};
const upcomingEvents = computed(() => eventsOnList(buckets.value.upcoming));
const pastEvents = computed(() => eventsOnList(buckets.value.past));
const sourceEvents = computed(() => {
  return tab.value === 'upcoming' ? upcomingEvents.value : pastEvents.value;
});
const activeFilters = computed(() => filtersFor(tab.value));
const filteredEvents = computed(() => filterEventsByConcertFilters(
  sourceEvents.value,
  billFor,
  attendanceByConcertId.value,
  activeFilters.value
));
const pastPageSize = computed(() => {
  return Math.max(
    EVENTS_LIST_WINDOW,
    visibleEvents.value.length - buckets.value.upcoming.length
  );
});
const pagedEvents = computed(() => {
  if (tab.value !== 'past') {
    return filteredEvents.value;
  }

  return paginateConcertEvents(filteredEvents.value, pastPageSize.value);
});
const listedEvents = computed(() => {
  if (tab.value !== 'past') {
    return pagedEvents.value;
  }

  return pagedEvents.value.filter(event => eventVisibleOnConcertList(
    eventsStore.concertIdsForEvent(event.id),
    attendanceByConcertId.value
  ));
});
const displayEvents = computed(() => {
  return listedEvents.value.filter(event => eventsStore.eventBillReady(event.id));
});
const billsPending = computed(() => displayEvents.value.length < listedEvents.value.length);
const yearGroups = computed(() => groupEventsByYear(displayEvents.value));
const filterCount = computed(() => activeCount(tab.value));
const catalog = computed(() => {
  const bucket = tab.value === 'upcoming' ? upcomingEvents.value : pastEvents.value;
  return buildConcertFilterCatalog(bucket, tab.value);
});
const sheetCatalog = computed(() => {
  const bucket = sheetTab.value === 'upcoming' ? upcomingEvents.value : pastEvents.value;
  return buildConcertFilterCatalog(bucket, sheetTab.value);
});
const chips = computed(() => concertFilterChips(activeFilters.value, catalog.value));
const filterHint = computed(() => {
  return tab.value === 'past'
    ? CONCERT_LIST_COPY.filterHintPast
    : CONCERT_LIST_COPY.filterHintUpcoming;
});
const isFilteredEmpty = computed(() => {
  return sourceEvents.value.length > 0 && filteredEvents.value.length === 0;
});
const showLoadMore = computed(() => {
  return tab.value === 'past' && !error.value && pagedEvents.value.length < filteredEvents.value.length;
});
const emptyCopy = computed(() => {
  if (isFilteredEmpty.value) {
    return CONCERT_LIST_COPY.emptyFiltered;
  }

  return tab.value === 'past'
    ? CONCERT_LIST_COPY.emptyPast
    : CONCERT_LIST_COPY.emptyUpcoming;
});
const showAddCta = computed(() => {
  return tab.value === 'upcoming' && !isFilteredEmpty.value && listedEvents.value.length === 0;
});

const retryLoad = () => {
  void eventsStore.fetchEvents();
};

watch(listedEvents, (events) => {
  const missing = events.filter(event => !eventsStore.eventBillReady(event.id));
  if (missing.length === 0) {
    return;
  }

  void eventsStore.ensureConcertBillsLoaded(missing.map(event => event.id));
}, { immediate: true });

const onTabChange = (next: ListTab) => {
  setTab(next);
};

const applyFilters = () => {
  const count = applyDraft();
  toast.add({ title: CONCERT_LIST_COPY.filtersApplied(count) });
};

if (import.meta.server) {
  await eventsStore.fetchEvents({ silent: eventsStore.events.length > 0 });
} else {
  void eventsStore.fetchEvents({ silent: eventsStore.events.length > 0 });
}
</script>

<template>
  <UContainer class="py-8 max-w-3xl space-y-4">
    <h1 class="text-[34px] font-bold tracking-tight leading-tight">
      Concerts
    </h1>

    <AppListSkeleton
      v-if="showSkeleton"
      variant="groups"
    />

    <AppLoadError
      v-else-if="error"
      testid="concerts-load-error"
      @retry="retryLoad"
    />

    <template v-else>
      <AppEventListControls
        :tab="tab"
        :upcoming-count="upcomingEvents.length"
        :past-count="pastEvents.length"
        :filter-count="filterCount"
        :chips="chips"
        :hint="filterHint"
        @update:tab="onTabChange"
        @open-filter="openSheet(tab)"
        @remove-filter="removeCriterion(tab, $event)"
        @clear-filters="clearAll(tab)"
      />

      <div
        id="concert-list-panel"
        role="tabpanel"
        :aria-labelledby="tab === 'past' ? 'concert-tab-past' : 'concert-tab-upcoming'"
      >
        <section
          v-if="listedEvents.length === 0"
          class="lm-card px-5 py-7 text-center space-y-3"
          :data-testid="isFilteredEmpty ? 'concerts-filter-empty' : 'concerts-tab-empty'"
        >
          <p class="text-[22px] font-bold tracking-tight leading-[1.15]">
            {{ emptyCopy }}
          </p>
          <UButton
            v-if="showAddCta"
            :label="CONCERT_LIST_COPY.addConcert"
            color="primary"
            variant="outline"
            class="h-11 rounded-full ring-2"
            @click="addSheet.openSheet()"
          />
        </section>

        <AppListSkeleton
          v-else-if="displayEvents.length === 0"
          variant="groups"
        />

        <div
          v-else
          class="space-y-6"
        >
          <section
            v-for="(group, index) in yearGroups"
            :key="`${group.year}-${index}`"
            class="space-y-2.5"
            data-testid="concerts-year"
            :aria-labelledby="`concerts-year-${tab}-${index}`"
          >
            <h2
              :id="`concerts-year-${tab}-${index}`"
              class="lm-year-heading"
            >
              {{ group.year }}
            </h2>
            <AppEventCard
              v-for="event in group.events"
              :key="event.id"
              :event="event"
              :concerts="billFor(event.id)"
              variant="row"
            />
          </section>
          <p
            v-if="billsPending || loadingMore"
            data-testid="loading-more"
            class="text-sm text-muted"
          >
            {{ CONCERT_LIST_COPY.loadingMore }}
          </p>
          <UButton
            v-else-if="showLoadMore"
            :label="CONCERT_LIST_COPY.loadMore"
            color="neutral"
            variant="ghost"
            class="w-full"
            @click="void eventsStore.loadMoreEvents()"
          />
        </div>
      </div>
    </template>

    <AppFilterConcertSheet
      v-model:open="sheetOpen"
      :tab="sheetTab"
      :draft="draft"
      :catalog="sheetCatalog"
      :draft-count="draftCount"
      @update:draft="draft = $event"
      @apply="applyFilters"
      @reset="resetDraft()"
    />
  </UContainer>
</template>
