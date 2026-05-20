import { SetMetadata } from '@nestjs/common';

export const IDEMPOTENT_KEY = 'idempotent';

/**
 * Marks a handler as requiring idempotent treatment. The global
 * IdempotencyInterceptor already keys on any POST/PATCH/PUT/DELETE that
 * carries an Idempotency-Key header; @Idempotent() additionally changes
 * the in-flight collision response from "duplicate request" to
 * "retry shortly".
 */
export const Idempotent = (): MethodDecorator & ClassDecorator => SetMetadata(IDEMPOTENT_KEY, true);
