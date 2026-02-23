export const FEATURE_FLAGS = {
  STREAMING_ENABLED: 'STREAMING_ENABLED',
  PAGINATION_LIMIT: 'PAGINATION_LIMIT',
  AI_TOOLS_ENABLED: 'AI_TOOLS_ENABLED',
  CHAT_HISTORY_ENABLED: 'CHAT_HISTORY_ENABLED',
  RATE_LIMIT_PER_MINUTE: 'RATE_LIMIT_PER_MINUTE',
} as const;

export type FeatureFlagName = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS];

export interface FeatureFlagDefinition<T = unknown> {
  name: FeatureFlagName;
  description: string;
  type: 'boolean' | 'number' | 'string';
  defaultValue: T;
  validate?: (value: T) => boolean;
}

export interface FeatureFlagMap {
  STREAMING_ENABLED: boolean;
  PAGINATION_LIMIT: number;
  AI_TOOLS_ENABLED: boolean;
  CHAT_HISTORY_ENABLED: boolean;
  RATE_LIMIT_PER_MINUTE: number;
}

export const FEATURE_FLAG_DEFINITIONS: Record<FeatureFlagName, FeatureFlagDefinition> = {
  STREAMING_ENABLED: {
    name: 'STREAMING_ENABLED',
    description: 'Enable SSE streaming for completions (true: SSE stream, false: regular JSON)',
    type: 'boolean',
    defaultValue: true,
  },
  PAGINATION_LIMIT: {
    name: 'PAGINATION_LIMIT',
    description: 'Maximum items per page in chat list (numeric feature flag)',
    type: 'number',
    defaultValue: 20,
    validate: (v: unknown) => typeof v === 'number' && v >= 10 && v <= 100,
  },
  AI_TOOLS_ENABLED: {
    name: 'AI_TOOLS_ENABLED',
    description: 'Enable AI tool calling in completions (conditional feature execution)',
    type: 'boolean',
    defaultValue: false,
  },
  CHAT_HISTORY_ENABLED: {
    name: 'CHAT_HISTORY_ENABLED',
    description: 'Enable full chat history (false: last N messages only, useful for mobile/free tier)',
    type: 'boolean',
    defaultValue: true,
  },
  RATE_LIMIT_PER_MINUTE: {
    name: 'RATE_LIMIT_PER_MINUTE',
    description: 'Maximum API requests per minute per user (controls rate limiting at runtime)',
    type: 'number',
    defaultValue: 30,
    validate: (v: unknown) => typeof v === 'number' && v >= 1 && v <= 1000,
  },
};
