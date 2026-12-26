import { describe, expect, it } from 'vitest';
import { getSafeInternalPath } from '../../app/utils/safe-redirect';

describe('getSafeInternalPath', () => {
  it('allows in-app paths and rejects protocol-relative or encoded external URLs', () => {
    expect(getSafeInternalPath('/home')).toBe('/home');
    expect(getSafeInternalPath('/e/abc')).toBe('/e/abc');
    expect(getSafeInternalPath('//evil.example')).toBe('/home');
    expect(getSafeInternalPath('/%2F%2Fevil.example')).toBe('/home');
    expect(getSafeInternalPath('https://evil.example')).toBe('/home');
    expect(getSafeInternalPath('/oauth/authorize?redirect_uri=http://127.0.0.1/oauth/callback'))
      .toBe('/oauth/authorize?redirect_uri=http://127.0.0.1/oauth/callback');
    expect(getSafeInternalPath('/oauth/authorize/http://evil.example')).toBe('/home');
  });

  it('maps guest-only destinations to Home so post-auth land is never the public landing', () => {
    expect(getSafeInternalPath('/')).toBe('/home');
    expect(getSafeInternalPath('/?from=landing')).toBe('/home');
    expect(getSafeInternalPath('/login')).toBe('/home');
    expect(getSafeInternalPath('/confirm')).toBe('/home');
    expect(getSafeInternalPath('/signup')).toBe('/home');
    expect(getSafeInternalPath('/register')).toBe('/home');
    expect(getSafeInternalPath('/u/ada')).toBe('/u/ada');
    expect(getSafeInternalPath('/concerts')).toBe('/concerts');
  });
});
