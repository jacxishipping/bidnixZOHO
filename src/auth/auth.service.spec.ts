import { AuthService } from './auth.service';

describe('AuthService', () => {
  it('revokes refresh sessions and marks access tokens invalid', async () => {
    const refreshTokenService = {
      revokeAllForUser: jest.fn().mockResolvedValue([]),
    };
    const activityService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    const redisCache = {
      set: jest.fn().mockResolvedValue(undefined),
    };

    const service = new AuthService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      refreshTokenService as never,
      activityService as never,
      redisCache as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.revokeAllSessions('user-1');

    expect(refreshTokenService.revokeAllForUser).toHaveBeenCalledWith('user-1');
    expect(redisCache.set).toHaveBeenCalledWith(
      'auth:access-token-invalid-after:user-1',
      expect.any(String),
      35 * 24 * 60 * 60,
    );
  });
});
