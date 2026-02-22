import { z } from 'zod/v4';

export const uuidParam = z.string().uuid('Invalid UUID format');

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
