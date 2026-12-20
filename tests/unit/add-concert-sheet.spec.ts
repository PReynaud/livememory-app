import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  closedAddConcertSheetState,
  openAddConcertSheetState
} from '../../app/utils/add-concert-sheet-state';

describe('add concert sheet open/close state', () => {
  it('keeps a locked Bill when openSheet is called without options while already open', () => {
    const locked = openAddConcertSheetState(
      { open: false, eventId: null, lockEvent: false, concertId: null },
      { eventId: 'event-1', lockEvent: true }
    );

    expect(locked).toEqual({
      open: true,
      eventId: 'event-1',
      lockEvent: true,
      concertId: null
    });

    expect(openAddConcertSheetState(locked)).toEqual({
      open: true,
      eventId: 'event-1',
      lockEvent: true,
      concertId: null
    });
  });

  it('clears lock when opening from closed without options, and closeSheet clears lock', () => {
    const locked = openAddConcertSheetState(
      { open: false, eventId: null, lockEvent: false, concertId: null },
      { eventId: 'event-1', lockEvent: true }
    );
    const closed = closedAddConcertSheetState();

    expect(closed).toEqual({
      open: false,
      eventId: null,
      lockEvent: false,
      concertId: null
    });
    expect(closed.eventId).not.toBe(locked.eventId);

    expect(openAddConcertSheetState(closed)).toEqual({
      open: true,
      eventId: null,
      lockEvent: false,
      concertId: null
    });
  });

  it('opens edit mode with a concertId and closeSheet clears it', () => {
    const editing = openAddConcertSheetState(
      { open: false, eventId: null, lockEvent: false, concertId: null },
      { eventId: 'event-1', lockEvent: true, concertId: 'concert-1' }
    );

    expect(editing).toEqual({
      open: true,
      eventId: 'event-1',
      lockEvent: true,
      concertId: 'concert-1'
    });
    expect(closedAddConcertSheetState().concertId).toBeNull();
  });

  it('wires the store to the open/close helpers', () => {
    const store = readFileSync(resolve(process.cwd(), 'app/stores/add-concert-sheet.ts'), 'utf8');
    expect(store).toMatch(/openAddConcertSheetState/);
    expect(store).toMatch(/closedAddConcertSheetState/);
    expect(store).toMatch(/concertId/);
  });

  it('keeps the Add draft when choice cancel does not close the sheet', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet).toMatch(/pendingChoice/);
    expect(sheet).toMatch(/label="Cancel"|label='Cancel'/);
    expect(sheet).toMatch(/pendingChoice\.value = false/);
    expect(sheet).toMatch(/onDocumentKeydown/);
    expect(sheet).not.toMatch(/dismissChoice[\s\S]{0,80}closeSheet/);
  });

  it('requires an Event on nav Add and no longer has a naked transparent path', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet).not.toMatch(/isTransparent/);
    expect(sheet).toMatch(/requiredEvent/);
    expect(sheet).toMatch(/What is an Event\?/);
    expect(sheet).toMatch(/Add collaborator/);
    expect(sheet).toMatch(/Same performance — one attendance\./);
    expect(sheet).toMatch(/Add another artist/);
    expect(sheet).toMatch(/Separate set — another concert on this night\./);
    expect(sheet).toMatch(/CONCERT_RULE_MESSAGE\.duplicateArtists|Artists must be different/);
    expect(sheet).toMatch(/transparentSingleNightName/);
    expect(sheet).toMatch(/picker\.value = sheet\.eventId/);
    expect(sheet).toMatch(/if \(!picker\.value && !sheet\.eventId\)/);
    expect(sheet).toMatch(/createdEventId/);
    expect(sheet).toMatch(/eventId: createdEventId/);
    expect(sheet).not.toMatch(/mode: 'save' \| 'another'/);
  });

  it('reuses the glass sheet for edit, notes, and joiner-aware delete copy', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet).toMatch(/Edit concert/);
    expect(sheet).toMatch(/Private\. Never on your public profile\./);
    expect(sheet).toMatch(/updateOwnedConcert/);
    expect(sheet).toMatch(/deleteOwnedConcert/);
    expect(sheet).toMatch(/Delete this concert\?/);
    expect(sheet).toMatch(/JOINER_IMPACT_COPY\.deleteConcert/);
    expect(sheet).toMatch(/eventHasJoiners/);
    expect(sheet).not.toMatch(/username|user_id/);
  });

  it('runs the Add-Concert protocol on edit and keeps the draft for needs_choice', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    const persist = sheet.slice(sheet.indexOf('const persist ='), sheet.indexOf('const dismissChoice ='));
    const editBlock = persist.slice(
      persist.indexOf('updateOwnedConcert'),
      persist.indexOf('createOwnedConcert')
    );
    const settle = sheet.slice(
      sheet.indexOf('const settleAddConcertStep'),
      sheet.indexOf('const persist =')
    );

    expect(editBlock).toMatch(/confirm/);
    expect(editBlock).toMatch(/decideAddConcertOutcome/);
    expect(editBlock).toMatch(/mode: 'edit'/);
    expect(editBlock).toMatch(/draftingNewEvent: picker\.value === NEW_NIGHT \|\| picker\.value === NEW_FESTIVAL/);
    expect(settle).toMatch(/step\.kind === 'needs_choice'/);
    expect(settle).toMatch(/pendingChoice\.value = true/);
    expect(settle.indexOf('needs_choice')).toBeLessThan(settle.indexOf('closeSheet'));
    expect(persist).toMatch(/draftingNewEvent: openingNewEvent/);
    expect(persist).not.toMatch(/dismissChoice[\s\S]{0,80}closeSheet/);
  });

  it('unlocks the owned Event picker in edit so a Concert can move without New night', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet).toMatch(/eventLocked/);
    expect(sheet).toMatch(/!isEdit\.value/);
    expect(sheet).toMatch(/eventId: targetEventId/);
    expect(sheet).not.toMatch(/moveOwnedConcert/);
    expect(sheet).toMatch(/originalEventId/);
    expect(sheet).toMatch(/editLoaded/);
    expect(sheet).toMatch(/if \(isEdit\.value\) \{[\s\S]*return owned/);
    expect(sheet).toMatch(/concertMoveWouldLoseJoiners/);
    expect(sheet).toMatch(/JOINER_IMPACT_COPY\.moveConcert/);
    expect(sheet).toMatch(/confirmMove/);
  });

  it('asks for City then a Venue of that City on nights, and a Stage on festivals', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    const buildInput = sheet.slice(sheet.indexOf('const buildInput ='), sheet.indexOf('const persist ='));
    const festivalBlock = buildInput.slice(
      buildInput.indexOf('if (isNewFestival.value)'),
      buildInput.lastIndexOf('return {')
    );
    const persist = sheet.slice(sheet.indexOf('const persist ='), sheet.indexOf('const dismissChoice ='));
    const stageItems = sheet.slice(sheet.indexOf('const stageItems ='), sheet.indexOf('const eventItems ='));
    const placeWatch = sheet.slice(sheet.indexOf('watch(place,'), sheet.indexOf('watch(festivalDays'));

    expect(sheet).toMatch(/label="City"/);
    expect(sheet).toMatch(/placeholder="City"/);
    expect(sheet).toMatch(/:items="citySuggestions"/);
    expect(sheet).toMatch(/placesStore\.searchCities/);
    expect(sheet).toMatch(/placesStore\.searchVenues\(place\.value/);
    expect(sheet).toMatch(/v-if="showVenueField"[\s\S]{0,40}label="Venue"[\s\S]{0,40}required/);
    expect(sheet).toMatch(/v-else-if="isExistingFestival"[\s\S]{0,40}label="Stage"/);
    expect(sheet).toMatch(/const placeLocked = computed\(\(\) => Boolean\(selectedEvent\.value\)\)/);
    expect(sheet).not.toMatch(/eventAllowsPlaceOverride/);
    expect(sheet).not.toMatch(/CATALOG_KIND\.(place|stage)/);
    expect(sheet).not.toMatch(/Stage or Scene/);
    expect(placeWatch).toMatch(/const venueAtChange = stageName\.value;/);
    expect(placeWatch).toMatch(/stageName\.value !== venueAtChange/);
    expect(placeWatch).toMatch(/hasPlaceName\(venues, venueAtChange\)/);
    expect(placeWatch).toMatch(/stageName\.value = ''/);
    expect(stageItems).toMatch(/eventStages\.value\.map/);
    expect(stageItems).toMatch(/venueSuggestions/);
    expect(buildInput).toMatch(/venue: stage \?\? ''/);
    expect(festivalBlock).not.toMatch(/stageName/);
    expect(persist).toMatch(/isNewFestival\.value \? null/);
  });

  it('lays out three glass panels, date/time grid, Saving…, and aria-invalid', () => {
    const sheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(sheet.match(/lm-form-panel/g)?.length).toBeGreaterThanOrEqual(3);
    expect(sheet).toMatch(/lm-form-panel-artist/);
    expect(sheet).toMatch(/sheet-eyebrow/);
    expect(sheet).toMatch(/isEdit \? undefined : 'New'/);
    expect(sheet).toMatch(/field-row/);
    expect(sheet).toMatch(/timeOnly/);
    expect(sheet).toMatch(/time-only/);
    expect(sheet).toMatch(/id="add-concert-form"/);
    expect(sheet).toMatch(/#footer|name="footer"/);
    expect(sheet).toMatch(/role="alert"/);
    expect(sheet).toMatch(/Saving…/);
    expect(sheet).toMatch(/aria-busy|ariaBusy/);
    expect(sheet).toMatch(/aria-invalid|:error=/);
    expect(sheet).toMatch(/lm-event-context/);
    expect(sheet).toMatch(/overflow-y-auto/);
    expect(sheet).toMatch(/persist\(/);

    const artistPanel = sheet.slice(
      sheet.indexOf('lm-form-panel-artist'),
      sheet.indexOf('Details')
    );
    expect(artistPanel).not.toMatch(/#FF4D8A|border-primary|border-going/);
  });

  it('centers flex-1 outline actions and uses translucent frost without a dim overlay', () => {
    const addSheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    const editSheet = readFileSync(resolve(process.cwd(), 'app/components/AppEditEventSheet.vue'), 'utf8');
    const addUi = addSheet.slice(addSheet.indexOf('const slideoverUi ='), addSheet.indexOf('</script>'));
    const editUi = editSheet.slice(editSheet.indexOf('const slideoverUi ='), editSheet.indexOf('</script>'));

    expect(addSheet).toMatch(/:label="saveLabel"[\s\S]*?class="h-11 w-full flex-1 justify-center rounded-full ring-2"/);
    expect(addSheet).toMatch(/flex w-full flex-col gap-3 sm:flex-row sm:items-center/);
    expect(addSheet).toMatch(/label="Attach"[\s\S]*?justify-center/);
    expect(addSheet).toMatch(/label="Create"[\s\S]*?justify-center/);
    expect(addUi).toMatch(/overlay: 'bg-elevated\/0'/);
    expect(addUi).toMatch(/bg-default\/50/);
    expect(addUi).toMatch(/backdrop-blur-\[24px\]/);
    expect(addUi).not.toMatch(/bg-elevated\/75/);
    expect(addUi).not.toMatch(/-translate-x-1\/2/);
    expect(addUi).toMatch(/max-w-\[calc\(var\(--max-w\)-24px\)\]/);
    expect(addUi).toMatch(/lg:left-\[calc\(50%-14rem\)\]/);
    expect(addUi).toMatch(/lg:w-\[28rem\]/);
    expect(editUi).toMatch(/overlay: 'bg-elevated\/0'/);
    expect(editUi).toMatch(/bg-default\/50/);
    expect(editUi).toMatch(/backdrop-blur-\[24px\]/);
    expect(editUi).not.toMatch(/bg-elevated\/75/);
    expect(editUi).not.toMatch(/-translate-x-1\/2/);
    expect(editUi).toMatch(/max-w-\[calc\(var\(--max-w\)-24px\)\]/);
    expect(editUi).toMatch(/lg:left-\[calc\(50%-14rem\)\]/);
    expect(editUi).toMatch(/lg:w-\[28rem\]/);
  });
});

describe('Live Pulse sheets', () => {
  const css = readFileSync(resolve(process.cwd(), 'app/assets/css/main.css'), 'utf8');
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    return css.slice(start, css.indexOf('}', start));
  };

  it('uses token text instead of white literals', () => {
    for (const file of ['app/components/AppAddConcertSheet.vue', 'app/components/AppEditEventSheet.vue']) {
      const sheet = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(sheet, file).not.toMatch(/text-white/);
      expect(sheet, file).toMatch(/text-\[var\(--fg\)\]/);
    }
  });

  it('builds sheet, panels, and wells on navy surfaces with the border token', () => {
    expect(css).toMatch(/--sheet-glass:\s*color-mix\(in oklch, var\(--surface\)/);
    expect(css).toMatch(/--panel-glass:\s*color-mix\(in oklch, var\(--surface-alt\)/);
    expect(css).toMatch(/--well-border:\s*var\(--border\)/);
    expect(rule('.lm-sheet-shell')).toMatch(/border: 1px solid var\(--border\)/);
    expect(rule('.lm-form-panel')).toMatch(/border: 1px solid var\(--border\)/);
    expect(rule('.lm-form-panel-artist')).toMatch(/var\(--surface-alt\)/);
  });

  it('gives sheet fields the cyan focus ring instead of the pink primary ring', () => {
    const appConfig = readFileSync(resolve(process.cwd(), 'app/app.config.ts'), 'utf8');
    for (const component of ['input', 'inputMenu', 'select', 'textarea']) {
      expect(appConfig, component).toMatch(new RegExp(`${component}: fieldFocus`));
    }
    expect(appConfig).toMatch(/focus-visible:ring-\(color:--focus\)/);
    expect(appConfig).toMatch(/outline-\(color:--focus\)\/25/);
  });

  it('fills the selected option chip and festival day pink with black text', () => {
    const pressed = rule('.lm-option-chip[aria-pressed="true"]');
    expect(pressed).toMatch(/background: #FF4D8A/);
    expect(pressed).toMatch(/color: #000/);

    const addSheet = readFileSync(resolve(process.cwd(), 'app/components/AppAddConcertSheet.vue'), 'utf8');
    expect(addSheet).toMatch(/concertDate === day\s*\n\s*\? 'border-primary bg-primary text-black'/);
  });
});
