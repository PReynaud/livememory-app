<script setup lang="ts">
import { computed } from 'vue';
import type { SouvenirBubble } from '#shared/domain/souvenirs';
import land from '#shared/domain/data/map-land.json';

// World coasts are Natural Earth. Metropolitan France is drawn as régions so a bubble sits on its region.

type Ring = [number, number][];
type Polygon = Ring[];
type LandFile = {
  world: Polygon[];
  france: Polygon[];
};

const outlines = land as unknown as LandFile;

const props = defineProps<{
  bubbles: SouvenirBubble[];
}>();

const WIDTH = 320;
const HEIGHT = 220;

const frame = computed(() => {
  const latitudes = props.bubbles.map(bubble => bubble.latitude);
  const longitudes = props.bubbles.map(bubble => bubble.longitude);
  let minLatitude = Math.min(...latitudes);
  let maxLatitude = Math.max(...latitudes);
  let minLongitude = Math.min(...longitudes);
  let maxLongitude = Math.max(...longitudes);

  if (maxLatitude - minLatitude < 8) {
    const middle = (minLatitude + maxLatitude) / 2;
    minLatitude = middle - 4;
    maxLatitude = middle + 4;
  }

  if (maxLongitude - minLongitude < 8) {
    const middle = (minLongitude + maxLongitude) / 2;
    minLongitude = middle - 4;
    maxLongitude = middle + 4;
  }

  const latitudePad = (maxLatitude - minLatitude) * 0.12;
  const longitudePad = (maxLongitude - minLongitude) * 0.12;
  return {
    minLatitude: minLatitude - latitudePad,
    maxLatitude: maxLatitude + latitudePad,
    minLongitude: minLongitude - longitudePad,
    maxLongitude: maxLongitude + longitudePad
  };
});

const project = (longitude: number, latitude: number) => {
  const bounds = frame.value;
  const x = ((longitude - bounds.minLongitude) / (bounds.maxLongitude - bounds.minLongitude)) * WIDTH;
  const y = ((bounds.maxLatitude - latitude) / (bounds.maxLatitude - bounds.minLatitude)) * HEIGHT;
  return [x, y] as const;
};

const overlaps = (polygon: Polygon) => {
  const bounds = frame.value;
  let minLongitude = Infinity;
  let maxLongitude = -Infinity;
  let minLatitude = Infinity;
  let maxLatitude = -Infinity;
  for (const [longitude, latitude] of polygon[0] ?? []) {
    minLongitude = Math.min(minLongitude, longitude);
    maxLongitude = Math.max(maxLongitude, longitude);
    minLatitude = Math.min(minLatitude, latitude);
    maxLatitude = Math.max(maxLatitude, latitude);
  }

  return maxLongitude >= bounds.minLongitude
    && minLongitude <= bounds.maxLongitude
    && maxLatitude >= bounds.minLatitude
    && minLatitude <= bounds.maxLatitude;
};

const toPath = (polygons: Polygon[]) => {
  const parts: string[] = [];
  for (const polygon of polygons) {
    if (!overlaps(polygon)) {
      continue;
    }

    for (const ring of polygon) {
      const commands = ring.map(([longitude, latitude], index) => {
        const [x, y] = project(longitude, latitude);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      });
      parts.push(`${commands.join('')}Z`);
    }
  }

  return parts.join('');
};

const worldPath = computed(() => toPath(outlines.world));
const francePath = computed(() => toPath(outlines.france));

const placed = computed(() => {
  const largest = Math.max(...props.bubbles.map(bubble => bubble.count));
  return [...props.bubbles]
    .map((bubble) => {
      const [x, y] = project(bubble.longitude, bubble.latitude);
      const radius = 11 + 18 * Math.sqrt(bubble.count / largest);
      return { ...bubble, x, y, radius };
    })
    .sort((left, right) => right.radius - left.radius);
});

const label = computed(() => {
  return `Regions by shows. ${props.bubbles.map(bubble => `${bubble.label}, ${bubble.count}`).join('. ')}.`;
});
</script>

<template>
  <svg
    data-testid="souvenir-map"
    class="w-full"
    :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
    role="img"
    :aria-label="label"
  >
    <rect
      width="100%"
      height="100%"
      fill="#0b1220"
    />
    <path
      :d="worldPath"
      fill="#1a2744"
      stroke="#3d5270"
      stroke-width="0.7"
      fill-rule="evenodd"
    />
    <path
      :d="francePath"
      fill="#1e3052"
      stroke="#6d84a8"
      stroke-width="0.8"
      fill-rule="evenodd"
    />
    <g
      v-for="bubble in placed"
      :key="bubble.label"
    >
      <circle
        :cx="bubble.x"
        :cy="bubble.y"
        :r="bubble.radius"
        fill="#FF4D8A"
        fill-opacity="0.92"
      />
      <text
        :x="bubble.x"
        :y="bubble.y"
        text-anchor="middle"
        dominant-baseline="central"
        fill="#081020"
        font-size="12"
        font-weight="700"
      >
        {{ bubble.count }}
      </text>
    </g>
  </svg>
</template>
