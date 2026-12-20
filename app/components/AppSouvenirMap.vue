<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { GeoJSONSource, Map as MaplibreMap } from 'maplibre-gl';
import type { SouvenirBubble } from '#shared/domain/souvenirs';
import { souvenirBubblesToGeoJSON } from '#shared/domain/souvenir-map-bubbles';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

// CARTO Dark Matter through MapLibre. Raster CARTO tiles need a key; this vector style does not.
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const SOURCE_ID = 'souvenir-bubbles';
const CIRCLE_LAYER_ID = 'souvenir-bubbles-circle';
const LABEL_LAYER_ID = 'souvenir-bubbles-label';

const props = defineProps<{
  bubbles: SouvenirBubble[];
}>();

const root = ref<HTMLElement | null>(null);
let map: MaplibreMap | null = null;
let resizeObserver: ResizeObserver | null = null;
let styleReady = false;

const ariaSummary = computed(() => {
  if (props.bubbles.length === 0) {
    return 'Regions by shows';
  }

  const parts = props.bubbles.map(bubble => `${bubble.label}, ${bubble.count}`);
  return `Regions by shows. ${parts.join('. ')}.`;
});

const ensureLayers = () => {
  if (!map || map.getSource(SOURCE_ID)) {
    return;
  }

  map.addSource(SOURCE_ID, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] }
  });

  map.addLayer({
    id: CIRCLE_LAYER_ID,
    type: 'circle',
    source: SOURCE_ID,
    paint: {
      'circle-radius': ['get', 'radius'],
      'circle-color': '#FF4D8A',
      'circle-opacity': 0.95,
      'circle-stroke-width': 0
    }
  });

  map.addLayer({
    id: LABEL_LAYER_ID,
    type: 'symbol',
    source: SOURCE_ID,
    layout: {
      'text-field': ['get', 'countLabel'],
      'text-size': 13,
      'text-font': ['Open Sans Bold', 'Noto Sans Regular', 'Noto Sans CJK JP Regular'],
      'text-allow-overlap': true,
      'text-ignore-placement': true
    },
    paint: {
      'text-color': '#081020'
    }
  });
};

const fitToBubbles = (maplibre: typeof import('maplibre-gl'), bubbles: SouvenirBubble[]) => {
  if (!map || bubbles.length === 0) {
    return;
  }

  const bounds = new maplibre.LngLatBounds();
  for (const bubble of bubbles) {
    bounds.extend([bubble.longitude, bubble.latitude]);
  }

  map.fitBounds(bounds, { padding: 64, maxZoom: 5, duration: 0 });
};

const syncBubbles = (maplibre: typeof import('maplibre-gl')) => {
  if (!map || !styleReady) {
    return;
  }

  ensureLayers();
  const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
  if (!source) {
    return;
  }

  if (props.bubbles.length === 0) {
    source.setData({ type: 'FeatureCollection', features: [] });
    return;
  }

  source.setData(souvenirBubblesToGeoJSON(props.bubbles));
  fitToBubbles(maplibre, props.bubbles);
};

const draw = async () => {
  if (!root.value) {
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

    map.on('load', () => {
      styleReady = true;
      map?.resize();
      syncBubbles(maplibre);
    });

    resizeObserver = new ResizeObserver(() => {
      map?.resize();
    });
    resizeObserver.observe(root.value);
    return;
  }

  syncBubbles(maplibre);
};

onMounted(() => {
  void draw();
});

watch(() => props.bubbles, () => {
  void draw();
}, { deep: true });

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  styleReady = false;
  map?.remove();
  map = null;
});
</script>

<template>
  <div
    ref="root"
    data-testid="souvenir-map"
    class="souvenir-map h-72 w-full overflow-hidden rounded-xl"
    role="region"
    :aria-label="ariaSummary"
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
