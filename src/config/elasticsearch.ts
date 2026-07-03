// backend/src/config/elasticsearch.ts
// Elasticsearch 8 client and index definitions.
// Indices are created lazily on first use.

import { Client } from '@elastic/elasticsearch';
import { env } from './env';

const clientConfig: ConstructorParameters<typeof Client>[0] = {
  node: env.ELASTICSEARCH_URL,
  ...(env.ELASTICSEARCH_USERNAME && env.ELASTICSEARCH_PASSWORD
    ? {
        auth: {
          username: env.ELASTICSEARCH_USERNAME,
          password: env.ELASTICSEARCH_PASSWORD,
        },
      }
    : {}),
  // Retry configuration
  maxRetries: 3,
  requestTimeout: 10000,
  sniffOnStart: false,
};

export const esClient = new Client(clientConfig);

// Index names — single source of truth
export const ES_INDICES = {
  USERS: 'blendify_users',
  POSTS: 'blendify_posts',
  HASHTAGS: 'blendify_hashtags',
} as const;

export type EsIndex = (typeof ES_INDICES)[keyof typeof ES_INDICES];

/**
 * Index mappings for each entity.
 * Explicit mappings prevent field type conflicts and enable better search.
 */
export const INDEX_MAPPINGS = {
  [ES_INDICES.USERS]: {
    mappings: {
      properties: {
        id: { type: 'keyword' as const },
        username: {
          type: 'text' as const,
          fields: { keyword: { type: 'keyword' as const } },
          analyzer: 'standard',
        },
        displayName: {
          type: 'text' as const,
          fields: { keyword: { type: 'keyword' as const } },
        },
        bio: { type: 'text' as const },
        isPrivate: { type: 'boolean' as const },
        isVerified: { type: 'boolean' as const },
        followersCount: { type: 'integer' as const },
        createdAt: { type: 'date' as const },
      },
    },
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0, // increase for production
    },
  },
  [ES_INDICES.POSTS]: {
    mappings: {
      properties: {
        id: { type: 'keyword' as const },
        authorId: { type: 'keyword' as const },
        caption: { type: 'text' as const, analyzer: 'standard' },
        type: { type: 'keyword' as const },
        audience: { type: 'keyword' as const },
        hashtags: { type: 'keyword' as const },
        likesCount: { type: 'integer' as const },
        createdAt: { type: 'date' as const },
      },
    },
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
    },
  },
  [ES_INDICES.HASHTAGS]: {
    mappings: {
      properties: {
        id: { type: 'keyword' as const },
        tag: {
          type: 'text' as const,
          fields: { keyword: { type: 'keyword' as const } },
        },
        postsCount: { type: 'integer' as const },
        createdAt: { type: 'date' as const },
      },
    },
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
    },
  },
} as const;

/**
 * Ensure all indices exist with correct mappings.
 * Safe to call multiple times (uses create if not exists pattern).
 */
export const ensureIndices = async (): Promise<void> => {
  for (const [indexName, config] of Object.entries(INDEX_MAPPINGS)) {
    const exists = await esClient.indices.exists({ index: indexName });
    if (!exists) {
      await esClient.indices.create({
        index: indexName,
        body: config,
      });
      process.stdout.write(`Elasticsearch: created index '${indexName}'\n`);
    }
  }
};

export default esClient;
