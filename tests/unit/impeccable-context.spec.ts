import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (relative: string) => readFileSync(resolve(root, relative), 'utf8');

describe('Impeccable Live Pulse context', () => {
  it('keeps PRODUCT.md and DESIGN.md at the repo root for workers', () => {
    expect(existsSync(resolve(root, 'PRODUCT.md'))).toBe(true);
    expect(existsSync(resolve(root, 'DESIGN.md'))).toBe(true);
    expect(existsSync(resolve(root, '.cursor/skills/impeccable/SKILL.md'))).toBe(true);
    expect(existsSync(resolve(root, '.impeccable/design.json'))).toBe(true);
  });

  it('documents Live Pulse navy, cyan focus, and pink Going', () => {
    const product = read('PRODUCT.md');
    const design = read('DESIGN.md');

    expect(product).toMatch(/Live Pulse/);
    expect(product).toMatch(/lm-\*/);
    expect(design).toMatch(/#081020/);
    expect(design).toMatch(/#00D4FF/);
    expect(design).toMatch(/#FF4D8A/);
    expect(design).toMatch(/Public Sans/);
    expect(design).toMatch(/The Two Hues Rule/);
  });
});
