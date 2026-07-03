// backend/src/modules/search/search.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/elasticsearch', () => ({
  esClient: {
    search: vi.fn(),
  },
  ES_INDICES: {
    USERS: 'blendify_users',
    POSTS: 'blendify_posts',
    HASHTAGS: 'blendify_hashtags',
  },
}));

vi.mock('../../utils/mediaUrl', () => ({
  cdnUrlOrNull: (k: string | null) => k ? `https://cdn/${k}` : null,
}));

import { esClient } from '../../config/elasticsearch';
import { search, autocomplete } from './search.service';

const makeEsResponse = (hits: Record<string, unknown>[]) => ({
  hits: {
    total: { value: hits.length },
    hits: hits.map((source) => ({ _source: source })),
  },
});

describe('SearchService', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('search', () => {
    it('returns users, posts and hashtags for type=all', async () => {
      vi.mocked(esClient.search)
        .mockResolvedValueOnce(makeEsResponse([
          { id: 'u1', username: 'alice', displayName: 'Alice', avatarKey: null, isVerified: false, followersCount: 10 },
        ]) as never)
        .mockResolvedValueOnce(makeEsResponse([
          { id: 'p1', authorId: 'u1', authorUsername: 'alice', caption: 'hello', type: 'IMAGE', likesCount: 5, createdAt: new Date().toISOString() },
        ]) as never)
        .mockResolvedValueOnce(makeEsResponse([
          { id: 'h1', tag: 'hello', postsCount: 3 },
        ]) as never);

      const result = await search({ q: 'hello', type: 'all', limit: 20 });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.users).toHaveLength(1);
      expect(result.data.posts).toHaveLength(1);
      expect(result.data.hashtags).toHaveLength(1);
    });

    it('searches only users when type=users', async () => {
      vi.mocked(esClient.search).mockResolvedValueOnce(makeEsResponse([
        { id: 'u1', username: 'bob', displayName: 'Bob', avatarKey: null, isVerified: true, followersCount: 50 },
      ]) as never);

      const result = await search({ q: 'bob', type: 'users', limit: 10 });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.users).toHaveLength(1);
      expect(result.data.posts).toHaveLength(0);
      expect(result.data.hashtags).toHaveLength(0);
      expect(esClient.search).toHaveBeenCalledTimes(1); // only users index queried
    });

    it('returns empty results when ES throws', async () => {
      vi.mocked(esClient.search).mockRejectedValue(new Error('ES unavailable'));

      const result = await search({ q: 'anything', type: 'all', limit: 20 });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.users).toHaveLength(0);
      expect(result.data.posts).toHaveLength(0);
      expect(result.data.hashtags).toHaveLength(0);
    });
  });

  describe('autocomplete', () => {
    it('returns username and hashtag suggestions', async () => {
      vi.mocked(esClient.search)
        .mockResolvedValueOnce(makeEsResponse([
          { username: 'alice', avatarKey: null },
          { username: 'alex', avatarKey: null },
        ]) as never)
        .mockResolvedValueOnce(makeEsResponse([
          { tag: 'art', postsCount: 100 },
        ]) as never);

      const result = await autocomplete('al');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.users).toHaveLength(2);
      expect(result.data.hashtags).toHaveLength(1);
    });
  });
});
