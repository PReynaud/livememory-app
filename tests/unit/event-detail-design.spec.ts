import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8');
const page = read('app/pages/e/[id].vue');
const header = page.slice(page.indexOf('<header'), page.indexOf('</header>'));

describe('Event page Live Pulse header', () => {
  it('leads the header with a date stack, the display title, and a pinned place line', () => {
    expect(header).toMatch(/<AppDateStack[\s\S]*:date="currentEvent\.start_date"[\s\S]*:end-date="currentEvent\.end_date"[\s\S]*size="lg"/);
    expect(header).toMatch(/<h1[\s\S]*currentEvent\.name/);
    expect(header).toMatch(/i-lucide-map-pin/);
    expect(header).toMatch(/\{\{ headerPlace \}\}/);
    expect(page).toMatch(/formatVenueLine\(venue, currentEvent\.value\.place\)/);
    expect(header).toMatch(/sr-only/);
    expect(header).toMatch(/formatEventDateLabel\(currentEvent\)/);
    expect(header).not.toMatch(/\{\{ eventLead \}\}/);
    expect(header).toMatch(/Edit event/);
    expect(header).toMatch(/Share event/);
  });

  it('moves the single-night Going chip into the header for every member', () => {
    expect(header).toMatch(/v-if="showNightGoingChip"/);
    expect(header).toMatch(/cycleEventGoing/);
    const bill = page.slice(page.indexOf('aria-labelledby="event-bill-heading"'));
    expect(bill).not.toMatch(/showNightGoingChip/);
  });

  it('styles the header icon actions as 44px targets', () => {
    const css = read('app/assets/css/main.css');
    expect(css).toMatch(/\.lm-header-icon\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
  });
});

describe('Event bill concert-row Edit (Composition B)', () => {
  const bill = page.slice(page.indexOf('aria-labelledby="event-bill-heading"'));
  const row = bill.slice(bill.indexOf('lm-concert-row'), bill.indexOf('</section>'));

  it('keeps the artist name on the left and a trailing actions cluster with pencil Edit then Seen', () => {
    const mainStart = row.indexOf('concert-main');
    const actionsStart = row.indexOf('lm-concert-actions');
    const main = row.slice(mainStart, actionsStart);
    const actions = row.slice(actionsStart);

    expect(mainStart).toBeGreaterThan(-1);
    expect(actionsStart).toBeGreaterThan(mainStart);
    expect(main).toMatch(/AppConcertArtistLinks/);
    expect(main).not.toMatch(/event-row-edit|i-lucide-pencil/);
    expect(actions).toMatch(/data-testid="event-row-edit"/);
    expect(actions).toMatch(/i-lucide-pencil/);
    expect(actions).toMatch(/:aria-label="`Edit \$\{concert\.artist\}`"/);
    expect(actions).toMatch(/event-row-edit[\s\S]*AppSeenToggle/);
    expect(row).not.toMatch(/>\s*Edit\s*</);
  });

  it('spaces name→actions at least 16px and Edit→Seen at 8px, with a 44px Edit hit target', () => {
    const css = read('app/assets/css/main.css');
    expect(css).toMatch(/\.lm-concert-row\s*\{[^}]*gap:\s*16px;/);
    expect(css).toMatch(/\.lm-concert-actions\s*\{[^}]*gap:\s*8px;/);
    expect(row).toMatch(/lm-concert-edit/);
    expect(css).toMatch(/\.lm-concert-edit\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
  });

  it('truncates long artist names so trailing actions stay visible', () => {
    expect(row).toMatch(/AppConcertArtistLinks[\s\S]*truncate|truncate[\s\S]*AppConcertArtistLinks/);
    expect(row).toMatch(/concert-main[^\n]*min-w-0/);
  });

  it('keeps Composition A flat rows with trailing clock and no nested well chrome', () => {
    const css = read('app/assets/css/main.css');
    expect(css).toMatch(/\.lm-concert-row\s*\{[^}]*min-height:\s*44px;/);
    expect(css).toMatch(/\.lm-concert-row\s*\{[^}]*background:\s*transparent;/);
    expect(row).toMatch(/data-testid="event-row-time"/);
    expect(bill).toMatch(/class="lm-card p-3 space-y-0"/);
    expect(bill).toMatch(/class="space-y-2"/);
  });
});

describe('Event page owner notes', () => {
  it('shows notes only to the owner', () => {
    expect(page).toMatch(/const ownerNotes = computed\(\(\) => \{\s*if \(!isOwner\.value\)/);
    expect(page).toMatch(/v-if="isOwner && compactNote"/);
    expect(page).toMatch(/v-if="isOwner && concert\.notes/);
    expect(page).toMatch(/data-testid="event-notes"/);
    expect(page).toMatch(/My notes/);
  });

  it('collapses festival days and leaves a one-day bill without that control', () => {
    expect(page).toMatch(/canCollapseDays/);
    expect(page).toMatch(/currentEvent\.value\?\.kind === 'festival' && billGroups\.value\.length > 1/);
    expect(page).toMatch(/aria-expanded/);
    expect(page).toMatch(/i-lucide-chevron-up/);
    expect(page).toMatch(/i-lucide-chevron-down/);
    expect(page).toMatch(/dayConcertCountLabel/);
    expect(page).toMatch(/v-show="!canCollapseDays \|\| isDayOpen\(group\.date\)"/);
    expect(page).toMatch(/collapsedDays\.value = new Set\(\)/);
    expect(page).toMatch(/collapsedDays = ref\(new Set/);
  });

  it('does not draw held Live Pulse items', () => {
    expect(page).not.toMatch(/Photos|Setlist|friends|Favorite|i-lucide-heart/i);
  });
});
