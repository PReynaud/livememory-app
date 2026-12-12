import { expect, test } from './fixtures/auth.fixture';
import { waitForNuxtHydration } from './helpers/wait-for-hydration';

test('marks only the current destination and keeps Home, Souvenirs, Concerts, Add, and Profile', async ({ authenticatedPage }) => {
  await authenticatedPage.goto('/concerts');
  await waitForNuxtHydration(authenticatedPage);

  const nav = authenticatedPage.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  await expect(nav.getByRole('button')).toHaveCount(1);

  await expect(nav.getByRole('link', { name: 'Concerts' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', /.+/);
  await expect(nav.getByRole('link', { name: 'Souvenirs', exact: true })).not.toHaveAttribute('aria-current', /.+/);
  await expect(nav.getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current', /.+/);

  await nav.getByRole('link', { name: 'Souvenirs', exact: true }).click();
  await authenticatedPage.waitForURL(/\/souvenirs/);
  await expect(nav.getByRole('link', { name: 'Souvenirs', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', /.+/);
  await expect(nav.getByRole('link', { name: 'Concerts' })).not.toHaveAttribute('aria-current', /.+/);

  await nav.getByRole('link', { name: 'Profile' }).click();
  await authenticatedPage.waitForURL(/\/profile/);
  await expect(nav.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Concerts' })).not.toHaveAttribute('aria-current', /.+/);
  await expect(nav.getByRole('link', { name: 'Souvenirs', exact: true })).not.toHaveAttribute('aria-current', /.+/);

  await nav.getByRole('button', { name: 'Add concert' }).click();
  await expect(authenticatedPage.getByRole('dialog')).toBeVisible();
});
