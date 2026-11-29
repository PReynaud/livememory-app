import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8');

describe('site-wide sound wave background', () => {
  it('mounts once in the app shell for signed-in and signed-out routes', () => {
    const app = read('app/app.vue');
    expect(app).toMatch(/<AppSoundWave\s*\/>/);
    expect(app).toMatch(/v-if="showAppChrome"/);
    expect(app).toMatch(/v-else/);
    expect(app).not.toMatch(/bg-default/);

    const wave = read('app/components/AppSoundWave.vue');
    expect(wave).toMatch(/data-testid="sound-wave"/);
    expect(wave).toMatch(/visibilitychange/);
    expect(wave).toMatch(/lm-sound-wave--paused/);
    expect(wave).toMatch(/aria-hidden="true"/);
  });

  it('drops the hero-only atmosphere layer from featured cards', () => {
    const card = read('app/components/AppEventCard.vue');
    expect(card).not.toMatch(/lm-hero-atmosphere/);
    expect(card).toMatch(/lm-hero/);
  });

  it('styles the wave on the navy canvas and silences motion under reduced motion', () => {
    const css = read('app/assets/css/main.css');
    expect(css).toMatch(/\.lm-sound-wave\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.lm-sound-wave\s*\{[^}]*background-color:\s*var\(--bg\)/);
    expect(css).toMatch(/#FF4D8A/);
    expect(css).toMatch(/var\(--focus\)/);
    expect(css).toMatch(/@keyframes lm-sound-wave-bar/);
    expect(css).toMatch(/animation-play-state:\s*paused/);

    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.lm-sound-wave__bar,\s*\n\s*\.lm-sound-wave__glow\s*\{\s*animation:\s*none;/);
    expect(reduced).not.toMatch(/lm-hero-atmosphere/);
  });
});
