import { DocumentBuilder } from '@nestjs/swagger';

/**
 * Single source of truth for the OpenAPI document metadata.
 * Used by the HTTP bootstrap and by `npm run api:spec` so the committed
 * contract always matches what the running backend serves.
 */
export function buildSwaggerConfig(
  appRelease?: string,
  description = 'REST + WebSocket API surface for the JXBidding platform.',
) {
  return new DocumentBuilder()
    .setTitle('JXBidding API')
    .setDescription(description)
    .setVersion(appRelease ?? '0.0.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
    .build();
}
