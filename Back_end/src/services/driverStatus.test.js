import { assertDriverCanGoOnline } from './driverStatus.js';

describe('driver online status guard', () => {
  const now = new Date('2026-12-01T12:00:00.000Z');

  test('rejects drivers whose account is pending review', () => {
    expect(() => assertDriverCanGoOnline({ accountStatus: 'PENDING' }, now)).toThrow('لا يمكنك الاتصال الآن');
  });

  test.each([
    { isBanned: true },
    { reputationBanEndAt: new Date(now.getTime() + 60_000) },
    { rapidCancelBanEndAt: new Date(now.getTime() + 60_000) },
  ])('rejects a temporarily banned driver: %o', ban => {
    expect(() => assertDriverCanGoOnline({ accountStatus: 'ACTIVE', ...ban }, now)).toThrow('لا يمكنك الاتصال الآن');
  });
});
