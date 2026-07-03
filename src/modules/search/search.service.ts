// backend/src/modules/search/search.service.ts
// Elasticsearch-backed search for users, posts, and hashtags.

import { esClient, ES_INDICES } from '../../config/elasticsearch';
import { cdnUrlOrNull } from '../../utils/mediaUrl';
import { ok, type Result } from '../../utils/response';
import type { SearchQuery } from './search.schema';

export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  followersCount: number;
}

export interface PostSearchResult {
  id: string;
  authorId: string;
  authorUsername: string;
  caption: string | null;
  type: string;
  likesCount: number;
  createdAt: string;
}

export interface HashtagSearchResult {
  id: string;
  tag: string;
  postsCount: number;
}

export interface SearchResults {
  users: UserSearchResult[];
  posts: PostSearchResult[];
  hashtags: HashtagSearchResult[];
}

// ── Service ───────────────────────────────────────────────────────────────────

export const search = async (
  query: SearchQuery,
): Promise<Result<SearchResults>> => {
  const { q, type, limit } = query;

  const results: SearchResults = { users: [], posts: [], hashtags: [] };

  const shouldSearchUsers = type === 'users' || type === 'all';
  const shouldSearchPosts = type === 'posts' || type === 'all';
  const shouldSearchHashtags = type === 'hashtags' || type === 'all';

  await Promise.all([
    shouldSearchUsers ? searchUsers(q, limit).then((r) => { results.users = r; }) : Promise.resolve(),
    shouldSearchPosts ? searchPosts(q, limit).then((r) => { results.posts = r; }) : Promise.resolve(),
    shouldSearchHashtags ? searchHashtags(q, limit).then((r) => { results.hashtags = r; }) : Promise.resolve(),
  ]);

  return ok(results);
};

export const autocomplete = async (
  q: string,
): Promise<Result<{ users: { username: string; avatarUrl: string | null }[]; hashtags: { tag: string; postsCount: number }[] }>> => {
  const [users, hashtags] = await Promise.all([
    autocompleteUsers(q),
    autocompleteHashtags(q),
  ]);
  return ok({ users, hashtags });
};

// ── Elasticsearch queries ─────────────────────────────────────────────────────

const searchUsers = async (q: string, limit: number): Promise<UserSearchResult[]> => {
  try {
    const result = await esClient.search({
      index: ES_INDICES.USERS,
      body: {
        query: {
          multi_match: {
            query: q,
            fields: ['username^2', 'displayName'],
            type: 'best_fields',
            fuzziness: 'AUTO',
          },
        },
        size: limit,
      },
    });

    return (result.hits.hits as Array<{ _source: Record<string, unknown> }>).map((hit) => {
      const s = hit._source;
      return {
        id: s['id'] as string,
        username: s['username'] as string,
        displayName: s['displayName'] as string,
        avatarUrl: cdnUrlOrNull(s['avatarKey'] as string | null),
        isVerified: (s['isVerified'] as boolean) ?? false,
        followersCount: (s['followersCount'] as number) ?? 0,
      };
    });
  } catch {
    return [];
  }
};

const searchPosts = async (q: string, limit: number): Promise<PostSearchResult[]> => {
  try {
    const result = await esClient.search({
      index: ES_INDICES.POSTS,
      body: {
        query: {
          bool: {
            should: [
              { match: { caption: { query: q, fuzziness: 'AUTO' } } },
              { terms: { hashtags: q.toLowerCase().replace(/^#/, '').split(' ') } },
            ],
            filter: [{ term: { audience: 'PUBLIC' } }],
          },
        },
        sort: [{ likesCount: 'desc' }, { createdAt: 'desc' }],
        size: limit,
      },
    });

    return (result.hits.hits as Array<{ _source: Record<string, unknown> }>).map((hit) => {
      const s = hit._source;
      return {
        id: s['id'] as string,
        authorId: s['authorId'] as string,
        authorUsername: s['authorUsername'] as string,
        caption: (s['caption'] as string | null) ?? null,
        type: s['type'] as string,
        likesCount: (s['likesCount'] as number) ?? 0,
        createdAt: s['createdAt'] as string,
      };
    });
  } catch {
    return [];
  }
};

const searchHashtags = async (q: string, limit: number): Promise<HashtagSearchResult[]> => {
  try {
    const cleanQ = q.replace(/^#/, '').toLowerCase();
    const result = await esClient.search({
      index: ES_INDICES.HASHTAGS,
      body: {
        query: {
          bool: {
            should: [
              { term: { 'tag.keyword': cleanQ } },
              { prefix: { 'tag.keyword': cleanQ } },
              { match: { tag: { query: cleanQ, fuzziness: 'AUTO' } } },
            ],
          },
        },
        sort: [{ postsCount: 'desc' }],
        size: limit,
      },
    });

    return (result.hits.hits as Array<{ _source: Record<string, unknown> }>).map((hit) => {
      const s = hit._source;
      return {
        id: s['id'] as string,
        tag: s['tag'] as string,
        postsCount: (s['postsCount'] as number) ?? 0,
      };
    });
  } catch {
    return [];
  }
};

const autocompleteUsers = async (
  q: string,
): Promise<{ username: string; avatarUrl: string | null }[]> => {
  try {
    const result = await esClient.search({
      index: ES_INDICES.USERS,
      body: {
        query: {
          bool: {
            should: [
              { prefix: { 'username.keyword': q.toLowerCase() } },
              { match: { username: { query: q, fuzziness: 1 } } },
            ],
          },
        },
        size: 10,
        _source: ['username', 'avatarKey'],
      },
    });

    return (result.hits.hits as Array<{ _source: Record<string, unknown> }>).map((hit) => ({
      username: hit._source['username'] as string,
      avatarUrl: cdnUrlOrNull(hit._source['avatarKey'] as string | null),
    }));
  } catch {
    return [];
  }
};

const autocompleteHashtags = async (
  q: string,
): Promise<{ tag: string; postsCount: number }[]> => {
  try {
    const cleanQ = q.replace(/^#/, '').toLowerCase();
    const result = await esClient.search({
      index: ES_INDICES.HASHTAGS,
      body: {
        query: { prefix: { 'tag.keyword': cleanQ } },
        sort: [{ postsCount: 'desc' }],
        size: 10,
        _source: ['tag', 'postsCount'],
      },
    });

    return (result.hits.hits as Array<{ _source: Record<string, unknown> }>).map((hit) => ({
      tag: hit._source['tag'] as string,
      postsCount: (hit._source['postsCount'] as number) ?? 0,
    }));
  } catch {
    return [];
  }
};
