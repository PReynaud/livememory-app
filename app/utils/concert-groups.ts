import type { BillDateGroup } from '#shared/domain/bill-catalog';
import type { ConcertRecord } from '#shared/domain/concerts';

export type ConcertDateGroup = BillDateGroup<ConcertRecord>;

export {
  dayConcertCountLabel,
  eachCivilDateInclusive,
  earliestConcertClock,
  eventNameDiffersFromArtist,
  formatConcertClock,
  formatConcertDayLabel,
  formatConcertMetaLine,
  formatDayChipParts,
  formatVenueLine,
  groupConcertsByDate,
  isCompactBill,
  shouldShowDayHeaders
} from '#shared/domain/bill-catalog';
