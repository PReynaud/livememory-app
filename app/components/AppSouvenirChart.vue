<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Chart } from 'chart.js';
import type { SouvenirBar } from '#shared/domain/souvenirs';

const props = defineProps<{
  bars: SouvenirBar[];
}>();

const canvas = ref<HTMLCanvasElement | null>(null);
let chart: Chart | null = null;

const draw = async () => {
  if (!canvas.value) {
    return;
  }

  const { Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip } = await import('chart.js');
  Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  chart?.destroy();
  chart = new Chart(canvas.value, {
    type: 'bar',
    data: {
      labels: props.bars.map(bar => bar.label),
      datasets: [{
        data: props.bars.map(bar => bar.count),
        backgroundColor: '#FF4D8A',
        borderRadius: 3,
        maxBarThickness: 22
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : undefined,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#111827',
          titleColor: '#F9FAFB',
          bodyColor: '#F9FAFB',
          borderColor: '#263042',
          borderWidth: 1,
          displayColors: false,
          callbacks: {
            label: (item) => {
              const count = item.parsed.y ?? 0;
              return count === 1 ? '1 concert' : `${count} concerts`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            color: '#9CA3AF',
            font: { size: 10 },
            maxRotation: 0,
            autoSkip: false
          },
          grid: { display: false },
          border: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: '#9CA3AF',
            precision: 0,
            font: { size: 10 }
          },
          grid: { color: '#263042' },
          border: { display: false }
        }
      }
    }
  });
};

onMounted(() => {
  void draw();
});

watch(() => props.bars, () => {
  void draw();
});

onBeforeUnmount(() => {
  chart?.destroy();
  chart = null;
});
</script>

<template>
  <div class="h-44 w-full">
    <canvas
      ref="canvas"
      data-testid="souvenir-chart"
    />
  </div>
</template>
