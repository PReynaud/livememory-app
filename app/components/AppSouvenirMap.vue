<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Map as MaplibreMap, Marker } from 'maplibre-gl';
import type { SouvenirBubble } from '#shared/domain/souvenirs';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

// CARTO Dark Matter through MapLibre. Raster CARTO tiles need a key; this vector style does not.
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const props = defineProps<{
  bubbles: SouvenirBubble[];
}>();

const root = ref<HTMLElement | null>(null);
let map: MaplibreMap | null = null;
let markers: Marker[] = [];

const bubbleSize = (count: number, largest: number) => {
  return Math.round(28 + 36 * Math.sqrt(count / largest));
};

const draw = async () => {
  if (!root.value || props.bubbles.length === 0) {
    return;
  }

  const maplibre = await import('maplibre-gl');
  maplibre.setWorkerUrl(maplibreWorkerUrl);
  if (!map) {
    map = new maplibre.Map({
      container: root.value,
      style: MAP_STYLE,
      scrollZoom: false,
      dragRotate: false,
      pitchWithRotate: false
    });
    map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
    map.touchZoomRotate.disableRotation();
  }

  for (const marker of markers) {
    marker.remove();
  }

  const largest = Math.max(...props.bubbles.map(bubble => bubble.count));
  const bounds = new maplibre.LngLatBounds();
  markers = props.bubbles.map((bubble) => {
    const size = bubbleSize(bubble.count, largest);
    const element = document.createElement('div');
    element.textContent = String(bubble.count);
    element.setAttribute('aria-label', `${bubble.label}, ${bubble.count}`);
    element.style.width = `${size}px`;
    element.style.height = `${size}px`;
    element.style.borderRadius = '999px';
    element.style.background = '#FF4D8A';
    element.style.color = '#081020';
    element.style.display = 'flex';
    element.style.alignItems = 'center';
    element.style.justifyContent = 'center';
    element.style.fontWeight = '700';
    element.style.fontSize = '13px';
    element.style.lineHeight = '1';
    const marker = new maplibre.Marker({ element, anchor: 'center' })
      .setLngLat([bubble.longitude, bubble.latitude])
      .addTo(map as MaplibreMap);
    bounds.extend([bubble.longitude, bubble.latitude]);
    return marker;
  });

  map.fitBounds(bounds, { padding: 64, maxZoom: 5, duration: 0 });
  map.resize();
};

onMounted(() => {
  void draw();
});

watch(() => props.bubbles, () => {
  void draw();
});

onBeforeUnmount(() => {
  map?.remove();
  map = null;
  markers = [];
});
</script>

<template>
  <div
    ref="root"
    data-testid="souvenir-map"
    class="souvenir-map h-72 w-full overflow-hidden rounded-xl"
    role="region"
    aria-label="Regions by shows"
  />
</template>

<style>
.souvenir-map .maplibregl-ctrl-group {
  background: #111827;
  border: 1px solid #263042;
}

.souvenir-map .maplibregl-ctrl-group button {
  background-color: #111827;
  color: #f9fafb;
}

.souvenir-map .maplibregl-ctrl-attrib {
  background: rgb(8 16 32 / 72%);
  color: #9ca3af;
  font-size: 10px;
}

.souvenir-map .maplibregl-ctrl-attrib a {
  color: #9ca3af;
}
</style>
