<script setup lang="ts">
import { computed } from 'vue';
import type { SouvenirBubble } from '#shared/domain/souvenirs';

const props = defineProps<{
  bubbles: SouvenirBubble[];
}>();

const WIDTH = 320;
const HEIGHT = 220;
const PAD_X = 58;
const PAD_TOP = 28;
const PAD_BOTTOM = 64;

const labelLines = (label: string) => {
  if (label.length <= 18) {
    return [label];
  }

  const hyphen = label.indexOf('-');
  if (hyphen > 0 && hyphen < label.length - 1) {
    return [label.slice(0, hyphen), label.slice(hyphen + 1)];
  }

  const space = label.lastIndexOf(' ');
  if (space > 0) {
    return [label.slice(0, space), label.slice(space + 1)];
  }

  return [label];
};

const labelX = (x: number, label: string) => {
  const widest = Math.max(...labelLines(label).map(line => line.length));
  const half = widest * 3.4;
  return Math.min(WIDTH - 8 - half, Math.max(8 + half, x));
};

const placed = computed(() => {
  const bubbles = props.bubbles;
  if (!bubbles.length) {
    return [];
  }

  const latitudes = bubbles.map(bubble => bubble.latitude);
  const longitudes = bubbles.map(bubble => bubble.longitude);
  let minLatitude = Math.min(...latitudes);
  let maxLatitude = Math.max(...latitudes);
  let minLongitude = Math.min(...longitudes);
  let maxLongitude = Math.max(...longitudes);

  if (maxLatitude - minLatitude < 6) {
    const middle = (minLatitude + maxLatitude) / 2;
    minLatitude = middle - 3;
    maxLatitude = middle + 3;
  }

  if (maxLongitude - minLongitude < 6) {
    const middle = (minLongitude + maxLongitude) / 2;
    minLongitude = middle - 3;
    maxLongitude = middle + 3;
  }

  const largest = Math.max(...bubbles.map(bubble => bubble.count));
  const plotWidth = WIDTH - PAD_X * 2;
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
  return bubbles
    .map((bubble) => {
      const x = PAD_X + ((bubble.longitude - minLongitude) / (maxLongitude - minLongitude)) * plotWidth;
      const y = PAD_TOP + ((maxLatitude - bubble.latitude) / (maxLatitude - minLatitude)) * plotHeight;
      const radius = 15 + 24 * Math.sqrt(bubble.count / largest);
      return { ...bubble, x, y, radius, labelX: labelX(x, bubble.label), lines: labelLines(bubble.label) };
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
      <text
        v-for="(line, index) in bubble.lines"
        :key="line"
        :x="bubble.labelX"
        :y="bubble.y + bubble.radius + 14 + index * 13"
        text-anchor="middle"
        fill="#9CA3AF"
        font-size="11"
      >
        {{ line }}
      </text>
    </g>
  </svg>
</template>
