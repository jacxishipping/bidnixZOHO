import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
  type Provider,
  type Type,
} from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';

import { Role } from '../common/enums/role.enum';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

type HttpTestAppOptions = {
  controllers: Array<Type<unknown>>;
  providers: Provider[];
  configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
};

export const createHeaderDrivenJwtGuard = () => ({
  canActivate: (context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      user?: { id: string; email: string; role: Role };
    }>();
    const roleHeader = request.headers['x-test-role'];
    const userIdHeader = request.headers['x-test-user-id'];
    const role = (Array.isArray(roleHeader) ? roleHeader[0] : roleHeader) as Role | undefined;

    if (!role) {
      throw new UnauthorizedException('Authentication required');
    }

    const userId = (Array.isArray(userIdHeader) ? userIdHeader[0] : userIdHeader) ?? 'user-1';

    request.user = {
      id: userId,
      email: `${userId}@example.com`,
      role,
    };

    return true;
  },
});

export async function createHttpTestApp(options: HttpTestAppOptions) {
  let builder = Test.createTestingModule({
    controllers: options.controllers,
    providers: options.providers,
  });

  builder = builder.overrideGuard(JwtAuthGuard).useValue(createHeaderDrivenJwtGuard());

  if (options.configure) {
    builder = options.configure(builder);
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  await app.listen(0);

  return {
    app,
    baseUrl: await app.getUrl(),
    close: async () => app.close(),
  } satisfies {
    app: INestApplication;
    baseUrl: string;
    close: () => Promise<void>;
  };
}
