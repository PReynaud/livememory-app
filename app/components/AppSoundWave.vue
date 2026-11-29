<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

const paused = ref(false);

let removeVisibilityListener: (() => void) | undefined;

onMounted(() => {
  const syncPaused = () => {
    paused.value = document.visibilityState === 'hidden';
  };

  syncPaused();
  document.addEventListener('visibilitychange', syncPaused);
  removeVisibilityListener = () => document.removeEventListener('visibilitychange', syncPaused);
});

onUnmounted(() => {
  removeVisibilityListener?.();
});
</script>

<template>
  <div
    class="lm-sound-wave"
    :class="{ 'lm-sound-wave--paused': paused }"
    aria-hidden="true"
    data-testid="sound-wave"
  >
    <div class="lm-sound-wave__glow lm-sound-wave__glow--cyan" />
    <div class="lm-sound-wave__glow lm-sound-wave__glow--pink" />
    <div class="lm-sound-wave__bands">
      <span
        v-for="index in 11"
        :key="index"
        class="lm-sound-wave__bar"
        :style="{ '--lm-wave-phase': String(index) }"
      />
    </div>
  </div>
</template>
