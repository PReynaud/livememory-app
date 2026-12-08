import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useSupabaseClient } from '#imports';
import { getErrorMessage } from '@/utils/error-message';
import type { Database } from '@/types/database.types';
import {
  searchCities as findCities,
  searchVenuesInCity as findVenuesInCity,
  type PlacesClient
} from '#shared/domain/places';

export const usePlacesStore = defineStore('places', () => {
  const loading = ref(false);
  const error = ref<string | null>(null);

  const placesClient = (): PlacesClient => {
    return useSupabaseClient<Database>() as unknown as PlacesClient;
  };

  const searchCities = async (query: string) => {
    loading.value = true;
    error.value = null;

    try {
      const result = await findCities(placesClient(), query);
      if (result.error) {
        error.value = result.error;
        return { data: [] as string[], error: result.error };
      }

      return { data: result.data.map(city => city.name), error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to search cities');
      error.value = errorMessage;
      return { data: [] as string[], error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  const searchVenues = async (cityName: string, query = '') => {
    loading.value = true;
    error.value = null;

    try {
      const result = await findVenuesInCity(placesClient(), cityName, query);
      if (result.error) {
        error.value = result.error;
        return { data: [] as string[], error: result.error };
      }

      return { data: result.data.map(venue => venue.name), error: null };
    } catch (err: unknown) {
      const errorMessage = getErrorMessage(err, 'Failed to search venues');
      error.value = errorMessage;
      return { data: [] as string[], error: errorMessage };
    } finally {
      loading.value = false;
    }
  };

  return {
    loading,
    error,
    searchCities,
    searchVenues
  };
});
