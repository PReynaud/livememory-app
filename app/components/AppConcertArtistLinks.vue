<script setup lang="ts">
import { computed } from 'vue';
import { concertArtistsOrFallback, joinArtistDisplayLabel } from '#shared/domain/concert-artists';
import { artistPagePath } from '@/utils/artist-page';

const props = withDefaults(defineProps<{
  artist: string;
  artists?: string[] | null;
  titleClass?: string;
  link?: boolean;
}>(), {
  artists: null,
  titleClass: '',
  link: true
});

const names = computed(() => concertArtistsOrFallback({
  artist: props.artist,
  artists: props.artists
}));

const denseLabel = computed(() => joinArtistDisplayLabel(names.value));

const segments = computed(() => {
  const list = names.value;
  if (list.length <= 1) {
    return list.map(name => ({ kind: 'name' as const, name }));
  }

  if (list.length === 2) {
    return [
      { kind: 'name' as const, name: list[0]! },
      { kind: 'sep' as const, text: ' and ' },
      { kind: 'name' as const, name: list[1]! }
    ];
  }

  const parts: Array<{ kind: 'name'; name: string } | { kind: 'sep'; text: string }> = [];
  list.forEach((name, index) => {
    if (index > 0) {
      parts.push({
        kind: 'sep',
        text: index === list.length - 1 ? ', and ' : ', '
      });
    }
    parts.push({ kind: 'name', name });
  });
  return parts;
});
</script>

<template>
  <span
    v-if="!link || names.length === 0"
    :class="titleClass"
  >
    {{ denseLabel }}
  </span>
  <span
    v-else
    :class="titleClass"
  >
    <template
      v-for="(segment, index) in segments"
      :key="`${segment.kind}-${index}`"
    >
      <NuxtLink
        v-if="segment.kind === 'name'"
        :to="artistPagePath(segment.name)"
        class="inline-flex max-w-full min-h-11 items-center truncate underline-offset-2 hover:underline"
        :aria-label="`View ${segment.name}`"
        data-testid="artist-entry-link"
        @click.stop
      >
        {{ segment.name }}
      </NuxtLink>
      <span
        v-else
        aria-hidden="true"
      >{{ segment.text }}</span>
    </template>
  </span>
</template>
