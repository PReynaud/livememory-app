<script setup lang="ts">
import { computed } from 'vue';
import { useEventsStore, type ConcertRecord, type EventRecord } from '@/stores/events';
import { formatEventDateLabel } from '@/utils/event-dates';
import {
  earliestConcertClock,
  formatConcertClock,
  formatConcertDayLabel,
  formatConcertMetaLine,
  formatVenueLine,
  groupConcertsByDate,
  isCompactBill,
  shouldShowDayHeaders
} from '@/utils/concert-groups';

const props = defineProps<{
  event: EventRecord;
  concerts: ConcertRecord[];
  featured?: boolean;
  readonly?: boolean;
  hideAttendance?: boolean;
  variant?: 'default' | 'hero' | 'memory' | 'row';
}>();

const eventsStore = useEventsStore();
const compact = computed(() => isCompactBill(props.concerts));
const concert = computed(() => props.concerts[0] ?? null);
const showAttendance = computed(() => !props.readonly && !props.hideAttendance);
const isNight = computed(() => props.event.kind === 'single_night');
const nightIsPast = computed(() => props.concerts.every(row => eventsStore.concertIsPast(row)));
const stageNameFor = (row: ConcertRecord) => {
  if (row.stage_name) {
    return row.stage_name;
  }

  if (!row.stage_id) {
    return '';
  }

  return eventsStore.stagesForEvent(props.event.id).find(stage => stage.id === row.stage_id)?.name ?? '';
};
const concertStageName = computed(() => (concert.value ? stageNameFor(concert.value) : ''));
const sharedStageName = computed(() => {
  const names = new Set(props.concerts.map(stageNameFor));
  return names.size === 1 ? [...names][0] ?? '' : '';
});
const isHero = computed(() => props.variant === 'hero');
const stackDate = computed(() => {
  if (!props.featured && (!props.variant || props.variant === 'default')) {
    return '';
  }

  return compact.value && concert.value ? concert.value.date : props.event.start_date;
});
const stackEndDate = computed(() => {
  if (!stackDate.value || (compact.value && concert.value)) {
    return undefined;
  }

  if (!props.event.end_date || props.event.end_date < props.event.start_date) {
    return undefined;
  }

  return props.event.end_date;
});
const stackClock = computed(() => {
  return props.featured && isNight.value ? earliestConcertClock(props.concerts) : '';
});
const showPlaceIcon = computed(() => isHero.value || props.featured);
const compactMeta = computed(() => {
  if (!concert.value) {
    return '';
  }

  if (props.featured) {
    return formatVenueLine(concertStageName.value, concert.value.place);
  }

  if (stackDate.value) {
    return [formatVenueLine(concertStageName.value, concert.value.place), formatConcertClock(concert.value.time)]
      .filter(Boolean)
      .join(' · ');
  }

  return formatConcertMetaLine(concert.value, concertStageName.value);
});
const groupMeta = computed(() => {
  if (props.featured) {
    return formatVenueLine(sharedStageName.value, props.event.place);
  }

  const venueLine = formatVenueLine(sharedStageName.value, props.event.place);
  return stackDate.value
    ? venueLine
    : [formatEventDateLabel(props.event), venueLine].filter(Boolean).join(' · ');
});
const stackDateLabel = computed(() => {
  if (!stackDate.value) {
    return '';
  }

  return compact.value && concert.value
    ? formatEventDateLabel({ start_date: concert.value.date, end_date: concert.value.date })
    : formatEventDateLabel(props.event);
});
const titleClass = computed(() => {
  if (isHero.value) {
    return 'text-[28px] font-bold tracking-tight leading-[1.1] [overflow-wrap:anywhere]';
  }

  return props.featured
    ? 'text-2xl font-bold tracking-tight leading-[1.15] [overflow-wrap:anywhere]'
    : 'text-base font-semibold [overflow-wrap:anywhere]';
});
const metaClass = computed(() => {
  return showPlaceIcon.value
    ? 'flex items-start gap-1 text-[13px] text-muted'
    : 'text-[13px] text-muted';
});
const groups = computed(() => groupConcertsByDate(props.concerts));
const showDayHeaders = computed(() => {
  if (props.featured && isNight.value) {
    return false;
  }

  return shouldShowDayHeaders(props.event, props.concerts);
});
const showRowClock = computed(() => !(props.featured && isNight.value));
const eventPath = computed(() => `/e/${props.event.id}`);
</script>

<template>
  <section
    class="lm-card lm-card-interactive"
    :class="isHero ? 'lm-hero p-5' : 'p-3'"
    :data-event-card="compact ? 'compact' : 'group'"
    :data-featured="featured ? 'true' : 'false'"
    :data-variant="variant ?? 'default'"
  >
    <div :class="stackDate ? 'flex items-start gap-3' : ''">
      <a
        v-if="stackDate && readonly"
        :href="eventPath"
        class="flex shrink-0 flex-col items-center gap-1.5"
        :aria-label="`Open event, ${event.name}`"
      >
        <AppDateStack
          :date="stackDate"
          :end-date="stackEndDate"
          :size="isHero ? 'lg' : 'sm'"
        />
        <span
          class="sr-only"
          data-testid="event-card-date"
        >{{ stackDateLabel }}</span>
        <span
          v-if="stackClock"
          class="text-[13px] font-semibold tabular-nums text-muted"
          data-testid="event-card-time"
        >
          {{ stackClock }}
        </span>
      </a>
      <NuxtLink
        v-else-if="stackDate"
        :to="eventPath"
        class="flex shrink-0 flex-col items-center gap-1.5"
        :aria-label="`Open event, ${event.name}`"
      >
        <AppDateStack
          :date="stackDate"
          :end-date="stackEndDate"
          :size="isHero ? 'lg' : 'sm'"
        />
        <span
          class="sr-only"
          data-testid="event-card-date"
        >{{ stackDateLabel }}</span>
        <span
          v-if="stackClock"
          class="text-[13px] font-semibold tabular-nums text-muted"
          data-testid="event-card-time"
        >
          {{ stackClock }}
        </span>
      </NuxtLink>
      <div
        class="min-w-0 flex-1"
        :class="compact ? '' : 'space-y-3'"
      >
        <div
          v-if="compact && concert"
          class="flex items-start justify-between gap-3"
        >
          <a
            v-if="readonly"
            :href="eventPath"
            class="min-w-0 flex-1 space-y-1"
          >
            <AppConcertArtistLinks
              :artist="concert.artist"
              :artists="concert.artists"
              :title-class="titleClass"
              :link="false"
            />
            <p
              v-if="compactMeta"
              :class="metaClass"
              data-testid="event-card-meta"
            >
              <UIcon
                v-if="showPlaceIcon"
                name="i-lucide-map-pin"
                class="mt-0.5 size-3.5 shrink-0"
                aria-label="Venue"
              />
              <span>{{ compactMeta }}</span>
            </p>
          </a>
          <div
            v-else
            class="min-w-0 flex-1 space-y-1"
          >
            <AppConcertArtistLinks
              :artist="concert.artist"
              :artists="concert.artists"
              :title-class="titleClass"
            />
            <NuxtLink
              :to="eventPath"
              class="flex min-h-11 flex-col justify-center space-y-1"
              :aria-label="`Open event, ${event.name}`"
            >
              <p
                v-if="compactMeta"
                :class="metaClass"
                data-testid="event-card-meta"
              >
                <UIcon
                  v-if="showPlaceIcon"
                  name="i-lucide-map-pin"
                  class="mt-0.5 size-3.5 shrink-0"
                  aria-label="Venue"
                />
                <span>{{ compactMeta }}</span>
              </p>
              <p
                v-else
                class="text-[13px] text-muted"
              >
                Open event
              </p>
            </NuxtLink>
          </div>
          <AppSeenToggle
            v-if="showAttendance && eventsStore.concertIsPast(concert)"
            :seen="eventsStore.concertSeen(concert)"
            :artist="concert.artist"
            :disabled="eventsStore.isAttendanceBusy(concert.id)"
            @click="void eventsStore.toggleSeen(concert)"
          />
          <AppAttendanceChip
            v-else-if="showAttendance"
            :status="eventsStore.attendanceStatus(concert.id)"
            :is-past="eventsStore.concertIsPast(concert)"
            :disabled="eventsStore.isAttendanceBusy(concert.id)"
            @click="void eventsStore.cycleAttendance(concert)"
          />
        </div>
        <template v-else>
          <div class="flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-3">
            <a
              v-if="readonly"
              :href="eventPath"
              class="min-w-0 flex-1 space-y-1"
            >
              <p :class="titleClass">
                {{ event.name }}
              </p>
              <p
                v-if="groupMeta"
                :class="metaClass"
                data-testid="event-card-meta"
              >
                <UIcon
                  v-if="showPlaceIcon"
                  name="i-lucide-map-pin"
                  class="mt-0.5 size-3.5 shrink-0"
                  aria-label="Venue"
                />
                <span>{{ groupMeta }}</span>
              </p>
            </a>
            <NuxtLink
              v-else
              :to="eventPath"
              class="min-h-11 min-w-0 flex-1 space-y-1"
            >
              <p :class="titleClass">
                {{ event.name }}
              </p>
              <p
                v-if="groupMeta"
                :class="metaClass"
                data-testid="event-card-meta"
              >
                <UIcon
                  v-if="showPlaceIcon"
                  name="i-lucide-map-pin"
                  class="mt-0.5 size-3.5 shrink-0"
                  aria-label="Venue"
                />
                <span>{{ groupMeta }}</span>
              </p>
            </NuxtLink>
            <AppAttendanceChip
              v-if="showAttendance && event.kind === 'single_night' && concerts.length > 0 && !nightIsPast"
              :status="eventsStore.eventGoingStatus(event.id)"
              :is-past="false"
              :disabled="eventsStore.isEventGoingBusy(event.id)"
              @click="void eventsStore.cycleEventGoing(event.id)"
            />
          </div>
          <template v-if="concerts.length">
            <div
              v-for="(group, index) in groups"
              :key="group.date"
              :class="[index > 0 ? 'mt-3 border-t border-[var(--hairline)] pt-3' : '', 'space-y-2']"
            >
              <p
                v-if="showDayHeaders"
                class="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted"
              >
                {{ formatConcertDayLabel(group.date) }}
              </p>
              <div
                v-for="row in group.concerts"
                :key="row.id"
                class="lm-concert-row"
              >
                <div class="min-w-0 flex-1 overflow-hidden">
                  <AppConcertArtistLinks
                    v-if="!readonly"
                    :artist="row.artist"
                    :artists="row.artists"
                    title-class="block truncate text-base font-semibold leading-snug"
                  />
                  <AppConcertArtistLinks
                    v-else
                    :artist="row.artist"
                    :artists="row.artists"
                    title-class="block truncate text-base font-semibold leading-snug"
                    :link="false"
                  />
                </div>
                <div class="lm-concert-actions">
                  <span
                    v-if="showRowClock && row.time"
                    class="shrink-0 text-[13px] font-semibold tabular-nums text-muted"
                    data-testid="event-card-row-time"
                  >
                    {{ formatConcertClock(row.time) }}
                  </span>
                  <AppSeenToggle
                    v-if="showAttendance && eventsStore.concertIsPast(row)"
                    :seen="eventsStore.concertSeen(row)"
                    :artist="row.artist"
                    :disabled="eventsStore.isAttendanceBusy(row.id)"
                    @click="void eventsStore.toggleSeen(row)"
                  />
                  <AppAttendanceChip
                    v-else-if="showAttendance && event.kind === 'festival'"
                    :status="eventsStore.attendanceStatus(row.id)"
                    :is-past="eventsStore.concertIsPast(row)"
                    :disabled="eventsStore.isAttendanceBusy(row.id)"
                    @click="void eventsStore.cycleAttendance(row)"
                  />
                </div>
              </div>
            </div>
          </template>
        </template>
      </div>
    </div>
  </section>
</template>
