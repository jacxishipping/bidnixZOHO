export const ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS = 35 * 24 * 60 * 60;

export const getAccessTokenInvalidAfterKey = (userId: string) =>
  `auth:access-token-invalid-after:${userId}`;
