import { Logger } from '@nestjs/common';

import type { AppConfigService } from '../../config/app-config.service';

import { OxylabsScraperService } from './oxylabs-scraper.service';

describe('OxylabsScraperService', () => {
  let config: { oxylabsUsername?: string; oxylabsPassword?: string };
  let service: OxylabsScraperService;
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    config = { oxylabsUsername: 'user', oxylabsPassword: 'pass' };
    service = new OxylabsScraperService(config as unknown as AppConfigService);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const okResponse = (body: unknown) => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: jest.fn().mockResolvedValue(body),
    text: jest.fn().mockResolvedValue(''),
  });

  describe('scrapeCopartUrl', () => {
    it('refuses to run without credentials', async () => {
      config.oxylabsUsername = undefined;

      await expect(service.scrapeCopartUrl('https://copart.com/x')).rejects.toThrow(
        'Oxylabs credentials are not configured',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('posts the Copart preset payload with basic auth', async () => {
      fetchMock.mockResolvedValue(okResponse({ results: [] }));

      await service.scrapeCopartUrl('https://copart.com/x');

      const [endpoint, init] = fetchMock.mock.calls[0];
      expect(endpoint).toBe('https://data.oxylabs.io/v1/queries');
      expect(init.method).toBe('POST');
      expect(init.headers.Authorization).toBe(
        `Basic ${Buffer.from('user:pass').toString('base64')}`,
      );
      expect(JSON.parse(init.body)).toEqual({
        source: 'universal',
        url: 'https://copart.com/x',
        user_agent_type: 'desktop_edge',
        geo_location: 'United States',
        render: 'html',
        parse: true,
        parser_preset: 'shkrcopart',
      });
    });

    it('lets callers override payload options', async () => {
      fetchMock.mockResolvedValue(okResponse({ results: [] }));

      await service.scrapeCopartUrl('https://copart.com/x', { render: 'png', session_id: 's1' });

      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload).toMatchObject({
        render: 'png',
        session_id: 's1',
        parser_preset: 'shkrcopart',
      });
    });

    it('returns the parsed JSON response', async () => {
      const body = { results: [{ cookies: { a: 'b' }, access_token: 'token' }] };
      fetchMock.mockResolvedValue(okResponse(body));

      await expect(service.scrapeCopartUrl('https://copart.com/x')).resolves.toEqual(body);
    });

    it('throws and logs the body when Oxylabs rejects the request', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: jest.fn().mockResolvedValue('bad credentials'),
        json: jest.fn(),
      });

      await expect(service.scrapeCopartUrl('https://copart.com/x')).rejects.toThrow(
        'Oxylabs scrape failed: Unauthorized',
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Oxylabs request failed with status: 401 - bad credentials',
      );
    });

    it('rethrows network errors after logging them', async () => {
      fetchMock.mockRejectedValue(new Error('socket hang up'));

      await expect(service.scrapeCopartUrl('https://copart.com/x')).rejects.toThrow(
        'socket hang up',
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to execute Oxylabs query: socket hang up',
      );
    });

    it('stringifies non-Error rejections in the log', async () => {
      fetchMock.mockRejectedValue('timeout');

      await expect(service.scrapeCopartUrl('https://copart.com/x')).rejects.toBe('timeout');
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Failed to execute Oxylabs query: timeout',
      );
    });
  });

  describe('getLiveLaneSessionCredentials', () => {
    it('maps cookies and access token from the first result', async () => {
      fetchMock.mockResolvedValue(
        okResponse({ results: [{ cookies: { JSESSIONID: 'abc' }, access_token: 'tok' }] }),
      );

      await expect(
        service.getLiveLaneSessionCredentials('https://copart.com/lane', 'copart-user'),
      ).resolves.toEqual({ cookies: { JSESSIONID: 'abc' }, accessToken: 'tok' });
    });

    it('defaults to empty cookies and a null token when nothing is returned', async () => {
      fetchMock.mockResolvedValue(okResponse({}));

      await expect(
        service.getLiveLaneSessionCredentials('https://copart.com/lane', 'copart-user'),
      ).resolves.toEqual({ cookies: {}, accessToken: null });
    });
  });
});
