import { defineNuxtRouteMiddleware, navigateTo, useSupabaseClient, useSupabaseUser } from '#imports';

export default defineNuxtRouteMiddleware(async () => {
  const user = useSupabaseUser();

  if (user.value) {
    return navigateTo('/home');
  }

  const supabase = useSupabaseClient();
  const { data } = await supabase.auth.getSession();

  if (data.session) {
    return navigateTo('/home');
  }
});
