import { describe, expect, it } from 'vitest';
import { classifyHost, guestUrl, pathAllowed, slugProblem } from './hosts';

describe('classifyHost', () => {
  it('knows the four address types', () => {
    expect(classifyHost('restaurant.zaqsa.com')).toEqual({ kind: 'public' });
    expect(classifyHost('team.restaurants.zaqsa.com')).toEqual({ kind: 'team' });
    expect(classifyHost('spicehub.restaurant.zaqsa.com')).toEqual({ kind: 'staff', slug: 'spicehub' });
    expect(classifyHost('spicehub.menu.zaqsa.com')).toEqual({ kind: 'guest', slug: 'spicehub' });
  });
  it('ignores case, port and a trailing dot', () => {
    expect(classifyHost('SpiceHub.Menu.ZAQSA.com:443.')).toEqual({ kind: 'guest', slug: 'spicehub' });
  });
  it('never treats a reserved or malformed slug as a restaurant', () => {
    expect(classifyHost('admin.restaurant.zaqsa.com')).toEqual({ kind: 'other' });
    expect(classifyHost('team.menu.zaqsa.com')).toEqual({ kind: 'other' });
    expect(classifyHost('9lives.menu.zaqsa.com')).toEqual({ kind: 'other' });
    expect(classifyHost('a.b.restaurant.zaqsa.com')).toEqual({ kind: 'other' });
  });
  it('treats localhost and previews as other', () => {
    expect(classifyHost('localhost:3000')).toEqual({ kind: 'other' });
    expect(classifyHost('zaqsa-git-x.vercel.app')).toEqual({ kind: 'other' });
    expect(classifyHost('evil.com')).toEqual({ kind: 'other' });
    expect(classifyHost('restaurant.zaqsa.com.evil.com')).toEqual({ kind: 'other' });
  });
  it('honours another base domain', () => {
    expect(classifyHost('spicehub.menu.example.org', 'example.org')).toEqual({ kind: 'guest', slug: 'spicehub' });
    expect(classifyHost('spicehub.menu.zaqsa.com', 'example.org')).toEqual({ kind: 'other' });
  });
});

describe('pathAllowed', () => {
  const staff = classifyHost('spicehub.restaurant.zaqsa.com');
  const guest = classifyHost('spicehub.menu.zaqsa.com');
  const pub = classifyHost('restaurant.zaqsa.com');
  const team = classifyHost('team.restaurants.zaqsa.com');
  it('keeps staff pages off the guest address and the reverse', () => {
    expect(pathAllowed(guest, '/manager')).toBe(false);
    expect(pathAllowed(guest, '/sign-in')).toBe(false);
    expect(pathAllowed(guest, '/t/AbCdEfGhJkLmNpQrStUvWxYz')).toBe(true);
    expect(pathAllowed(guest, '/t/short')).toBe(false);
    expect(pathAllowed(staff, '/t/AbCdEfGhJkLmNpQrStUvWxYz')).toBe(false);
    expect(pathAllowed(staff, '/kitchen')).toBe(true);
  });
  it('limits the public and team addresses', () => {
    expect(pathAllowed(pub, '/features')).toBe(true);
    expect(pathAllowed(pub, '/demo/anything')).toBe(true);
    expect(pathAllowed(pub, '/manager')).toBe(false);
    expect(pathAllowed(team, '/platform/leads')).toBe(true);
    expect(pathAllowed(team, '/kitchen')).toBe(false);
  });
  it('ignores query strings and trailing slashes', () => {
    expect(pathAllowed(staff, '/sign-in/?next=/manager')).toBe(true);
  });
  it('leaves other hosts unrestricted', () => {
    expect(pathAllowed({ kind: 'other' }, '/anything')).toBe(true);
  });
});

describe('slugProblem and guestUrl', () => {
  it('checks slugs', () => {
    expect(slugProblem('spicehub')).toBeNull();
    expect(slugProblem('ab')).not.toBeNull();
    expect(slugProblem('Spice')).not.toBeNull();
    expect(slugProblem('spice-')).not.toBeNull();
    expect(slugProblem('demo')).not.toBeNull();
  });
  it('builds the QR address', () => {
    expect(guestUrl('spicehub', 'TOKEN')).toBe('https://spicehub.menu.zaqsa.com/t/TOKEN');
  });
});

describe('pages every address needs', () => {
  it('keeps the sign-in, invite and reset pages reachable', () => {
    for (const p of ['/', '/sign-in', '/owner-sign-in', '/setup-pin', '/setup-owner', '/forgot-password', '/reset-password', '/kitchen']) {
      expect(pathAllowed(classifyHost('asha.restaurant.zaqsa.com'), p)).toBe(true);
    }
    for (const p of ['/', '/setup-team', '/forgot-password', '/reset-password']) {
      expect(pathAllowed(classifyHost('team.restaurants.zaqsa.com'), p)).toBe(true);
    }
    expect(pathAllowed(classifyHost('asha.menu.zaqsa.com'), '/')).toBe(true);
    expect(pathAllowed(classifyHost('asha.menu.zaqsa.com'), '/forgot-password')).toBe(false);
  });
});
