export type { PaginatedResponse } from '@/shared/types';

export const getTotalPages = (total: number, pageSize: number) =>
  Math.max(1, Math.ceil(total / pageSize));
