import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useSupabaseClient } from '#imports';
import { getErrorMessage } from '@/utils/error-message';
import type { Database } from '@/types/database.types';
import {
  buildArtistPage,
  normalizeArtistPageKey,
  type ArtistPage,
  type ArtistPageAttendance
} from '#shared/domain/artist-page';
import {
  listArtistJournalConcerts,
  type ConcertsClient
} from '#shared/domain/concerts';
import {
  listMyAttendance,
  type AttendanceClient,
  type AttendanceStatus
} from '#shared/domain/attendance';

const attendanceMap = (
  rows: Array<{ concert_id: string; status: AttendanceStatus }>
): Record<string, ArtistPageAttendance> => {
  const map: Record<string, ArtistPageAttendance> = {};
  for (const row of rows) {
    map[row.concert_id] = row.status;
  }

  return map;
};

export const useArtistPageStore = defineStore('artistPage', () => {
  const supabase = useSupabaseClient<Database>();
  const concertsClient = () => supabase as unknown as ConcertsClient;
  const attendanceClient = () => supabase as unknown as AttendanceClient;

  const page = ref<ArtistPage | null>(null);
  const key = ref('');
  const loading = ref(false);
  const error = ref<string | null>(null);

  const load = async (rawKey: string) => {
    loading.value = true;
    error.value = null;

    const normalized = normalizeArtistPageKey(
      (() => {
        try {
          return decodeURIComponent(rawKey);
        } catch {
          return rawKey;
        }
      })()
    );
    key.value = normalized;

    if (!normalized) {
      page.value = null;
      error.value = 'Couldn\'t load.';
      loading.value = false;
      return { data: null, error: error.value };
    }

    try {
      const [concertsResult, attendanceResult] = await Promise.all([
        listArtistJournalConcerts(concertsClient()),
        listMyAttendance(attendanceClient())
      ]);

      if (concertsResult.error) {
        page.value = null;
        error.value = concertsResult.error.message;
        return { data: null, error: concertsResult.error.message };
      }

      if (attendanceResult.error) {
        page.value = null;
        error.value = attendanceResult.error.message;
        return { data: null, error: attendanceResult.error.message };
      }

      const built = buildArtistPage(
        concertsResult.data ?? [],
        attendanceMap(attendanceResult.data ?? []),
        normalized
      );
      page.value = built;
      return { data: built, error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Couldn\'t load.');
      page.value = null;
      error.value = errorMessage;
      return { data: null, error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const retry = async () => load(key.value);

  return {
    page,
    key,
    loading,
    error,
    load,
    retry
  };
});
