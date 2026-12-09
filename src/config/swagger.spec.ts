import { buildSwaggerConfig } from './swagger';

describe('buildSwaggerConfig', () => {
  it('builds the documented metadata with a bearer scheme', () => {
    const config = buildSwaggerConfig('1.2.3', 'Custom description');

    expect(config.info).toMatchObject({
      title: 'JXBidding API',
      description: 'Custom description',
      version: '1.2.3',
    });
    expect(config.components?.securitySchemes).toEqual({
      jwt: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    });
  });

  it('falls back to a zero version and the default description', () => {
    const config = buildSwaggerConfig();

    expect(config.info.version).toBe('0.0.0');
    expect(config.info.description).toBe(
      'REST + WebSocket API surface for the JXBidding platform.',
    );
  });
});
