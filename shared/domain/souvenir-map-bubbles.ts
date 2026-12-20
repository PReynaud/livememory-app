import type { SouvenirBubble } from './souvenirs';

export type SouvenirBubbleFeatureCollection = {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: {
      label: string;
      count: number;
      countLabel: string;
      radius: number;
    };
    geometry: {
      type: 'Point';
      coordinates: [number, number];
    };
  }>;
};

export const souvenirBubbleDiameter = (count: number, largest: number) => {
  return Math.round(28 + 36 * Math.sqrt(count / Math.max(largest, 1)));
};

export const souvenirBubblesToGeoJSON = (
  bubbles: SouvenirBubble[]
): SouvenirBubbleFeatureCollection => {
  const largest = Math.max(...bubbles.map(bubble => bubble.count), 1);
  return {
    type: 'FeatureCollection',
    features: bubbles.map(bubble => ({
      type: 'Feature',
      properties: {
        label: bubble.label,
        count: bubble.count,
        countLabel: String(bubble.count),
        radius: souvenirBubbleDiameter(bubble.count, largest) / 2
      },
      geometry: {
        type: 'Point',
        coordinates: [bubble.longitude, bubble.latitude]
      }
    }))
  };
};
