import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';

import { AppConfigService } from '../../config/app-config.service';

import { SentryExceptionFilter } from '../sentry/sentry-exception.filter';

import { API_ALLOWED_HEADERS, VIEWER_ALLOWED_HEADERS, configureHttpApp } from './http-bootstrap';

jest.mock('@nestjs/swagger', () => {
  const actual = jest.requireActual('@nestjs/swagger');
  return {
    ...actual,
    SwaggerModule: { createDocument: jest.fn(() => ({})), setup: jest.fn() },
  };
});

describe('configureHttpApp', () => {
  let app: {
    enableCors: jest.Mock;
    use: jest.Mock;
    getHttpAdapter: jest.Mock;
    setGlobalPrefix: jest.Mock;
    useGlobalPipes: jest.Mock;
    useGlobalFilters: jest.Mock;
  };
  let httpInstance: { disable: jest.Mock; set: jest.Mock };
  let configService: {
    corsOrigins: unknown;
    trustProxy: unknown;
    appRelease: string;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.DISABLE_SWAGGER;
    httpInstance = { disable: jest.fn(), set: jest.fn() };
    app = {
      enableCors: jest.fn(),
      use: jest.fn(),
      getHttpAdapter: jest.fn(() => ({ getInstance: () => httpInstance })),
      setGlobalPrefix: jest.fn(),
      useGlobalPipes: jest.fn(),
      useGlobalFilters: jest.fn(),
    };
    configService = {
      corsOrigins: ['https://app.example.com'],
      trustProxy: 1,
      appRelease: '1.2.3',
    };
  });

  const run = (options: Partial<Parameters<typeof configureHttpApp>[2]> = {}) =>
    configureHttpApp(
      app as unknown as INestApplication,
      configService as unknown as AppConfigService,
      { securityMode: 'api', ...options },
    );

  it('enables credentialed CORS with the API header allow-list', () => {
    run();

    expect(app.enableCors).toHaveBeenCalledWith({
      origin: ['https://app.example.com'],
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: API_ALLOWED_HEADERS,
      exposedHeaders: ['X-Request-Id'],
      credentials: true,
    });
  });

  it('uses the viewer header allow-list when supplied', () => {
    run({ securityMode: 'viewer-proxy', allowedHeaders: VIEWER_ALLOWED_HEADERS });

    expect(app.enableCors.mock.calls[0][0].allowedHeaders).toEqual(VIEWER_ALLOWED_HEADERS);
  });

  it('registers body parsers, proxy trust, global prefix, pipes and filters', () => {
    run();

    expect(app.use.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(httpInstance.disable).toHaveBeenCalledWith('x-powered-by');
    expect(httpInstance.set).toHaveBeenCalledWith('trust proxy', 1);
    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api');
    expect(app.useGlobalPipes).toHaveBeenCalledWith(expect.any(ValidationPipe));
    expect(app.useGlobalFilters).toHaveBeenCalledWith(expect.any(SentryExceptionFilter));
  });

  it('configures the validation pipe to whitelist and reject unknown fields', () => {
    run();

    const pipe = app.useGlobalPipes.mock.calls[0][0] as ValidationPipe & {
      validatorOptions: { whitelist?: boolean; forbidNonWhitelisted?: boolean };
      isTransformEnabled?: boolean;
    };
    expect(pipe.validatorOptions.whitelist).toBe(true);
    expect(pipe.validatorOptions.forbidNonWhitelisted).toBe(true);
    expect(pipe.isTransformEnabled).toBe(true);
  });

  it('does not mount Swagger unless requested', () => {
    run();

    expect(SwaggerModule.createDocument).not.toHaveBeenCalled();
    expect(SwaggerModule.setup).not.toHaveBeenCalled();
  });

  it('mounts Swagger with the release version and custom description', () => {
    run({ enableSwagger: true, swaggerDescription: 'Custom description' });

    expect(SwaggerModule.createDocument).toHaveBeenCalledTimes(1);
    const [, documentConfig] = (SwaggerModule.createDocument as jest.Mock).mock.calls[0];
    expect(documentConfig.info.version).toBe('1.2.3');
    expect(documentConfig.info.description).toBe('Custom description');
    expect(SwaggerModule.setup).toHaveBeenCalledWith(
      'api/docs',
      app,
      {},
      expect.objectContaining({
        jsonDocumentUrl: 'api/docs-json',
        swaggerOptions: { persistAuthorization: true },
      }),
    );
  });

  it('honours DISABLE_SWAGGER=true even when Swagger is requested', () => {
    process.env.DISABLE_SWAGGER = 'true';

    run({ enableSwagger: true });

    expect(SwaggerModule.createDocument).not.toHaveBeenCalled();
  });
});
