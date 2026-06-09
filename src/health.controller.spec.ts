import { HttpStatus } from '@nestjs/common';

import { HealthController } from './health.controller';

describe('HealthController', () => {
  const createController = (redisOk: boolean) => {
    const redisCache = {
      ping: jest.fn().mockResolvedValue(redisOk),
    };
    const config = {
      nodeEnv: 'test',
      appRelease: 'test-release',
      appGitSha: undefined,
      appBuildTimestamp: undefined,
      browserlessUrl: 'ws://browserless.example.test:3000',
      browserlessToken: 'test-token',
    };
    const response = {
      status: jest.fn().mockReturnThis(),
    };

    return {
      controller: new HealthController(redisCache as never, config as never),
      response,
    };
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not gate readiness on Browserless health', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('browserless unavailable'));
    const { controller, response } = createController(true);

    const result = await controller.ready(response as never);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(result.status).toBe('ok');
    expect(result.dependencies).toEqual({
      redis: expect.objectContaining({ status: 'ok' }),
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the root health check as a full dependency check', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('browserless unavailable'));
    const { controller, response } = createController(true);

    const result = await controller.check(response as never);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(result.status).toBe('degraded');
    expect(result.dependencies).toEqual({
      redis: expect.objectContaining({ status: 'ok' }),
      browserless: { status: 'error' },
    });
  });
});
