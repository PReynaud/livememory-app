export const surfaceNameForRoute = (
  path: string,
  eventName?: string | null,
  artistName?: string | null
): string => {
  if (path === '/home' || path.startsWith('/home/')) {
    return 'Home';
  }

  if (path === '/concerts' || path.startsWith('/concerts/')) {
    return 'Concerts';
  }

  if (path === '/profile' || path.startsWith('/profile/')) {
    return 'Profile';
  }

  if (path === '/souvenirs/returning' || path.startsWith('/souvenirs/returning/')) {
    return 'You went back';
  }

  if (path === '/souvenirs' || path.startsWith('/souvenirs/')) {
    return 'Your souvenirs';
  }

  if (path === '/artists' || path.startsWith('/artists/')) {
    const name = (artistName ?? '').trim();
    return name || 'Artist';
  }

  if (path.startsWith('/e/')) {
    const name = (eventName ?? '').trim();
    return name ? `Event: ${name}` : '';
  }

  if (path.startsWith('/u/')) {
    const handle = path.slice(3).split('/').filter(Boolean)[0] ?? '';
    return handle ? `Shared list for ${handle}` : '';
  }

  return '';
};
