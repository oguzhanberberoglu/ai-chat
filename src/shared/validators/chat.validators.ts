import { z } from 'zod/v4';
import { uuidParam, paginationQuery } from './common.validators';
import { APP_CONSTANTS } from '../../config/constants';

export const listChatsSchema = {
  query: paginationQuery,
};

export const chatHistorySchema = {
  params: z.object({
    chatId: uuidParam,
  }),
};

export const completionSchema = {
  params: z.object({
    chatId: uuidParam,
  }),
  body: z.object({
    message: z
      .string()
      .min(1, 'Message cannot be empty')
      .max(APP_CONSTANTS.MAX_MESSAGE_LENGTH, `Message exceeds maximum length of ${APP_CONSTANTS.MAX_MESSAGE_LENGTH}`),
  }),
};
