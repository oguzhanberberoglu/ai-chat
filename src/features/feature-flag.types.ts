export const FEATURE_FLAGS = {
  STREAMING_ENABLED: 'STREAMING_ENABLED',
  PAGINATION_LIMIT: 'PAGINATION_LIMIT',
  AI_TOOLS_ENABLED: 'AI_TOOLS_ENABLED',
  CHAT_HISTORY_ENABLED: 'CHAT_HISTORY_ENABLED',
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
}

export const FEATURE_FLAG_DEFINITIONS: Record<FeatureFlagName, FeatureFlagDefinition> = {
  STREAMING_ENABLED: {
    name: 'STREAMING_ENABLED',
    description: 'Enable SSE streaming for completions',
    type: 'boolean',
    defaultValue: true,
  },
  PAGINATION_LIMIT: {
    name: 'PAGINATION_LIMIT',
    description: 'Maximum items per page in chat list',
    type: 'number',
    defaultValue: 20,
    validate: (v: unknown) => typeof v === 'number' && v >= 10 && v <= 100,
  },
  AI_TOOLS_ENABLED: {
    name: 'AI_TOOLS_ENABLED',
    description: 'Enable AI tool calling in completions',
    type: 'boolean',
    defaultValue: false,
  },
  CHAT_HISTORY_ENABLED: {
    name: 'CHAT_HISTORY_ENABLED',
    description: 'Enable full chat history retrieval',
    type: 'boolean',
    defaultValue: true,
  },
};
