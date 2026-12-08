<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { navigateTo, useToast } from '#imports';
import { storeToRefs } from 'pinia';
import { useEditEventSheetStore } from '@/stores/edit-event-sheet';
import { useAddConcertSheetStore } from '@/stores/add-concert-sheet';
import { useEventsStore } from '@/stores/events';
import { usePlacesStore } from '@/stores/places';
import { EVENT_RULE_MESSAGE, newStageId } from '#shared/domain/events';
import { JOINER_IMPACT_COPY } from '#shared/domain/membership';
import { hasPlaceName, placeNameKey } from '#shared/domain/places';

type StageDraft = { id?: string; name: string };

const sheet = useEditEventSheetStore();
const addConcertSheet = useAddConcertSheetStore();
const eventsStore = useEventsStore();
const placesStore = usePlacesStore();
const toast = useToast();
const { currentEvent, currentConcerts, currentStages } = storeToRefs(eventsStore);

const name = ref('');
const startDate = ref('');
const endDate = ref('');
const place = ref('');
const venue = ref('');
const citySuggestions = ref<string[]>([]);
const venueSuggestions = ref<string[]>([]);
const stages = ref<StageDraft[]>([]);
const concertDates = ref<Record<string, string>>({});
const concertStages = ref<Record<string, string>>({});
const formError = ref('');
const saving = ref(false);
const confirmDelete = ref(false);
const deleteHasJoiners = ref(false);
let cityTimer: ReturnType<typeof setTimeout> | null = null;
let venueLookup = 0;
let filling = false;

const sheetOpen = computed({
  get: () => sheet.open,
  set: (value: boolean) => {
    if (!value) {
      sheet.closeSheet();
    }
  }
});

watch(() => sheet.open, (isOpen) => {
  if (isOpen) {
    addConcertSheet.closeSheet();
  }
});

const isFestival = computed(() => currentEvent.value?.kind === 'festival');
const placeFieldInvalid = computed(() => formError.value === EVENT_RULE_MESSAGE.requiredPlace);
const venueFieldInvalid = computed(() => formError.value === EVENT_RULE_MESSAGE.requiredVenue);
const hasConcerts = computed(() => currentConcerts.value.length > 0);
const eventDeleteCopy = computed(() => {
  if (deleteHasJoiners.value && hasConcerts.value) {
    return JOINER_IMPACT_COPY.deleteEvent;
  }

  if (deleteHasJoiners.value) {
    return JOINER_IMPACT_COPY.deleteEmptyEvent;
  }

  return 'This Event and all its Concerts will be deleted.';
});
const namedStages = computed(() => stages.value.filter(stage => stage.name.trim() && stage.id));
const showConcertStages = computed(() => isFestival.value && hasConcerts.value && namedStages.value.length > 0);
const stageItems = computed(() => namedStages.value.map(stage => ({
  label: stage.name.trim(),
  value: stage.id as string
})));

const fillFromEvent = () => {
  const event = currentEvent.value;
  if (!event) {
    return;
  }

  filling = true;
  name.value = event.name;
  startDate.value = event.start_date;
  endDate.value = event.end_date;
  place.value = event.place;
  venue.value = event.kind === 'single_night' ? currentStages.value[0]?.name ?? '' : '';
  stages.value = currentStages.value.map(stage => ({ id: stage.id, name: stage.name }));
  citySuggestions.value = [];
  void loadVenues();
  void nextTick(() => {
    filling = false;
  });
  concertDates.value = Object.fromEntries(
    currentConcerts.value.map(concert => [concert.id, concert.date])
  );
  concertStages.value = Object.fromEntries(
    currentConcerts.value.map(concert => [concert.id, concert.stage_id ?? ''])
  );
  formError.value = '';
  confirmDelete.value = false;
  deleteHasJoiners.value = false;
};

watch(() => sheet.open, async (isOpen) => {
  if (!isOpen || !sheet.eventId) {
    return;
  }

  if (currentEvent.value?.id !== sheet.eventId) {
    await eventsStore.fetchEvent(sheet.eventId);
  }

  fillFromEvent();
});

const onCitySearch = (term: string) => {
  if (cityTimer) {
    clearTimeout(cityTimer);
  }

  cityTimer = setTimeout(() => {
    void placesStore.searchCities(term).then((result) => {
      citySuggestions.value = result.data;
    });
  }, 200);
};

const loadVenues = async (term = '') => {
  const lookup = ++venueLookup;
  const result = await placesStore.searchVenues(place.value, term);
  if (lookup === venueLookup) {
    venueSuggestions.value = result.data;
  }

  return result.data;
};

const onVenueSearch = (term: string) => {
  void loadVenues(term);
};

watch(place, async (next, previous) => {
  if (filling || placeNameKey(next) === placeNameKey(previous)) {
    return;
  }

  const venueAtChange = venue.value;
  const venues = await loadVenues();
  if (isFestival.value || placeNameKey(place.value) !== placeNameKey(next) || venue.value !== venueAtChange) {
    return;
  }

  if (venueAtChange.trim() && !hasPlaceName(venues, venueAtChange)) {
    venue.value = '';
  }
});

const addStage = () => {
  stages.value = [...stages.value, { id: newStageId(), name: '' }];
};

const removeStage = (index: number) => {
  stages.value = stages.value.filter((_, stageIndex) => stageIndex !== index);
};

const persist = async () => {
  if (!sheet.eventId || saving.value) {
    return;
  }

  saving.value = true;
  formError.value = '';

  try {
    const event = currentEvent.value;
    const movedNight = event?.kind === 'single_night' && startDate.value !== event.start_date;
    const namedStageIds = new Set(
      isFestival.value ? namedStages.value.flatMap(stage => (stage.id ? [stage.id] : [])) : []
    );
    const datePatches = currentConcerts.value
      .map((concert) => {
        const nextDate = movedNight
          ? startDate.value
          : (concertDates.value[concert.id] ?? concert.date);
        const selectedStage = concertStages.value[concert.id] ?? '';
        const nextStage = namedStageIds.size > 0
          ? (namedStageIds.has(selectedStage) ? selectedStage : null)
          : undefined;
        return {
          concertId: concert.id,
          date: nextDate,
          stageId: nextStage
        };
      })
      .filter((patch) => {
        const original = currentConcerts.value.find(concert => concert.id === patch.concertId);
        if (!original) {
          return false;
        }

        const dateChanged = patch.date !== original.date;
        const stageChanged = patch.stageId !== undefined && patch.stageId !== original.stage_id;
        return dateChanged || stageChanged;
      });

    const result = await eventsStore.updateOwnedEvent({
      eventId: sheet.eventId,
      name: name.value,
      startDate: startDate.value,
      endDate: isFestival.value ? endDate.value : startDate.value,
      place: place.value,
      ...(isFestival.value ? { stages: stages.value } : { venue: venue.value }),
      concertDates: datePatches.length > 0 ? datePatches : undefined
    });

    if (result.error) {
      formError.value = result.error;
      return;
    }

    toast.add({ title: 'Event saved.' });
    sheet.closeSheet();
  } finally {
    saving.value = false;
  }
};

const requestDelete = async () => {
  if (!sheet.eventId || saving.value) {
    return;
  }

  const joiners = await eventsStore.eventHasJoiners(sheet.eventId);
  if (joiners.error) {
    formError.value = joiners.error;
    return;
  }

  deleteHasJoiners.value = Boolean(joiners.data);
  if (!hasConcerts.value && !deleteHasJoiners.value) {
    void removeEvent();
    return;
  }

  confirmDelete.value = true;
};

const cancelDelete = () => {
  confirmDelete.value = false;
};

const removeEvent = async () => {
  if (!sheet.eventId || saving.value) {
    return;
  }

  saving.value = true;
  formError.value = '';

  try {
    const result = await eventsStore.deleteOwnedEvent(sheet.eventId);
    if (result.error) {
      formError.value = result.error;
      return;
    }

    toast.add({ title: 'Event deleted.' });
    sheet.closeSheet();
    await navigateTo('/concerts');
  } finally {
    saving.value = false;
  }
};

const slideoverUi = {
  overlay: 'bg-elevated/0',
  content: 'lm-chrome bg-default/50 backdrop-blur-[24px] divide-y-0 ring-0 shadow-none rounded-t-3xl inset-x-3 mx-auto max-w-[calc(var(--max-w)-24px)] bottom-[4.75rem] lg:bottom-8 lg:inset-x-auto lg:left-[calc(50%-14rem)] lg:mx-0 lg:max-w-none lg:w-[28rem] max-h-[min(85dvh,36rem)]',
  header: 'px-4 pt-4 pb-0 sm:px-4',
  body: 'px-4 py-3 sm:px-4 sm:py-3',
  footer: 'px-4 pb-4 sm:px-4',
  title: 'text-base font-semibold'
};
</script>

<template>
  <USlideover
    v-model:open="sheetOpen"
    side="bottom"
    title="Edit event"
    :close="false"
    :ui="slideoverUi"
  >
    <template #body>
      <form
        class="space-y-3"
        novalidate
        @submit.prevent="persist"
      >
        <UFormField
          label="Name"
          name="name"
        >
          <UInput
            v-model="name"
            class="w-full"
          />
        </UFormField>

        <UFormField
          v-if="!isFestival"
          label="Date"
          name="date"
        >
          <UInput
            v-model="startDate"
            type="date"
            class="w-full"
          />
        </UFormField>

        <template v-else>
          <UFormField
            label="Start date"
            name="startDate"
          >
            <UInput
              v-model="startDate"
              type="date"
              class="w-full"
            />
          </UFormField>
          <UFormField
            label="End date"
            name="endDate"
          >
            <UInput
              v-model="endDate"
              type="date"
              class="w-full"
            />
          </UFormField>
        </template>

        <UFormField
          label="City"
          name="place"
          required
          description="The town or city only."
          :error="placeFieldInvalid"
        >
          <UInputMenu
            id="edit-event-city"
            v-model="place"
            mode="autocomplete"
            :items="citySuggestions"
            placeholder="City"
            :content="{ hideWhenEmpty: true }"
            class="w-full"
            :aria-invalid="placeFieldInvalid || undefined"
            @update:search-term="onCitySearch"
          />
        </UFormField>

        <UFormField
          v-if="!isFestival"
          label="Venue"
          name="venue"
          required
          description="A venue in this City. Type a new name to add it."
          :error="venueFieldInvalid"
        >
          <UInputMenu
            id="edit-event-venue"
            v-model="venue"
            mode="autocomplete"
            :items="venueSuggestions"
            placeholder="Venue"
            :disabled="!place.trim()"
            :content="{ hideWhenEmpty: true }"
            class="w-full"
            :aria-invalid="venueFieldInvalid || undefined"
            @update:search-term="onVenueSearch"
          />
        </UFormField>

        <div
          v-else
          class="space-y-2"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-[13px] text-muted">
              Stages
            </p>
            <UButton
              type="button"
              label="Add stage"
              color="neutral"
              variant="link"
              class="px-0 font-semibold text-[var(--fg)]"
              @click="addStage"
            />
          </div>
          <UFormField
            v-for="(stage, index) in stages"
            :key="stage.id ?? `new-${index}`"
            :label="`Stage ${index + 1}`"
            :name="`stage-${index}`"
          >
            <div class="flex items-center gap-2">
              <UInputMenu
                v-model="stage.name"
                mode="autocomplete"
                :items="venueSuggestions"
                placeholder="Venue in this City"
                :content="{ hideWhenEmpty: true }"
                class="w-full"
              />
              <UButton
                type="button"
                label="Remove"
                color="neutral"
                variant="link"
                class="px-0 font-semibold text-[var(--fg)]"
                @click="removeStage(index)"
              />
            </div>
          </UFormField>
        </div>

        <div
          v-if="hasConcerts && isFestival"
          class="space-y-2"
        >
          <p class="text-[13px] text-muted">
            Concert dates
          </p>
          <UFormField
            v-for="concert in currentConcerts"
            :key="concert.id"
            :label="concert.artist"
            :name="`concert-date-${concert.id}`"
          >
            <UInput
              v-model="concertDates[concert.id]"
              type="date"
              class="w-full"
            />
          </UFormField>
        </div>

        <div
          v-if="showConcertStages"
          class="space-y-2"
        >
          <p class="text-[13px] text-muted">
            Concert stages
          </p>
          <UFormField
            v-for="concert in currentConcerts"
            :key="`stage-${concert.id}`"
            :label="concert.artist"
            :name="`concert-stage-${concert.id}`"
          >
            <USelect
              v-model="concertStages[concert.id]"
              :items="stageItems"
              placeholder="Select a Stage"
              class="w-full"
            />
          </UFormField>
        </div>

        <UAlert
          v-if="formError"
          color="error"
          variant="subtle"
          :title="formError"
        />

        <div class="flex flex-col gap-3 pt-1">
          <div class="flex items-center gap-4">
            <UButton
              type="submit"
              label="Save"
              color="primary"
              variant="outline"
              class="h-11 flex-1 justify-center rounded-full ring-2"
              :loading="saving"
              :disabled="saving"
            />
            <UButton
              v-if="!confirmDelete"
              type="button"
              label="Delete"
              color="error"
              variant="link"
              class="px-0 font-semibold"
              :disabled="saving"
              @click="requestDelete"
            />
          </div>
          <div
            v-if="confirmDelete"
            class="flex items-center gap-4"
          >
            <p class="flex-1 text-[15px] text-muted">
              {{ eventDeleteCopy }}
            </p>
            <UButton
              type="button"
              label="Delete event"
              color="error"
              variant="outline"
              class="h-11 rounded-full"
              :loading="saving"
              @click="removeEvent"
            />
            <UButton
              type="button"
              label="Cancel"
              color="neutral"
              variant="link"
              class="px-0 font-semibold text-[var(--fg)]"
              :disabled="saving"
              @click="cancelDelete"
            />
          </div>
        </div>
      </form>
    </template>
  </USlideover>
</template>
