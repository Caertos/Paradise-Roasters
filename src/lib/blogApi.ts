/**
 * Public blog data layer: types, fetchers and hooks for the public post API.
 * Built on the shared `apiRequest` client and the catalog resource hook.
 */
import { ApiError, apiRequest } from "./api";
import {
  useCatalogResource,
  type CatalogResource,
  type Paginated,
} from "./catalogApi";

// --- Types -------------------------------------------------------------------

export interface BlogImage {
  urls: { sm: string; md: string; lg: string };
  width: number;
  height: number;
}

export interface PostCover extends BlogImage {
  alt: string;
}

export type BlogBlock =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "paragraph"; html: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string; attribution: string | null }
  | {
      type: "image";
      alt: string;
      caption: string | null;
      image: BlogImage;
    }
  | { type: "divider" };

export interface PostSummary {
  slug: string;
  title: string;
  excerpt: string;
  published_at: string;
  is_featured: boolean;
  cover: PostCover | null;
}

export interface PostDetail extends PostSummary {
  blocks: BlogBlock[];
}

export interface PostListParams {
  exclude?: string;
  per_page?: number;
  page?: number;
}

// --- Fetchers ----------------------------------------------------------------

/** Fixed order so equal params always produce the same query string. */
const PARAM_ORDER = [
  "exclude",
  "per_page",
  "page",
] as const satisfies readonly (keyof PostListParams)[];

/**
 * Builds `?exclude=...&per_page=...&page=...` from the params, dropping
 * undefined, null and empty values. Returns `""` when nothing is set.
 */
export function buildPostQuery(params: PostListParams): string {
  const search = new URLSearchParams();
  for (const name of PARAM_ORDER) {
    const value = params[name];
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text !== "") search.set(name, text);
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

function fetchPostPage(
  query: string,
  signal?: AbortSignal,
): Promise<Paginated<PostSummary>> {
  return apiRequest<Paginated<PostSummary>>(`/posts${query}`, { signal });
}

export function listPosts(
  params: PostListParams = {},
  signal?: AbortSignal,
): Promise<Paginated<PostSummary>> {
  return fetchPostPage(buildPostQuery(params), signal);
}

export async function getFeaturedPost(
  signal?: AbortSignal,
): Promise<PostSummary | null> {
  const body = await apiRequest<{ data?: unknown }>("/posts/featured", {
    signal,
  });
  const data =
    body && typeof body === "object"
      ? (body as { data?: unknown }).data
      : undefined;
  if (data === null) return null;
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new ApiError(0, "The server sent an unexpected blog post.");
  }
  return data as PostSummary;
}

export async function getPost(
  slug: string,
  signal?: AbortSignal,
): Promise<PostDetail> {
  const { data } = await apiRequest<{ data: PostDetail }>(
    `/posts/${encodeURIComponent(slug)}`,
    { signal },
  );
  return data;
}

// --- Hooks -------------------------------------------------------------------

const loadPosts = (query: string, signal: AbortSignal) =>
  fetchPostPage(query, signal);
const loadPost = (slug: string, signal: AbortSignal) => getPost(slug, signal);
const loadFeaturedPost = (_key: string, signal: AbortSignal) =>
  getFeaturedPost(signal);

/** A paginated list of published posts; refetches only when the query changes. */
export function usePosts(
  params: PostListParams = {},
): CatalogResource<Paginated<PostSummary>> {
  return useCatalogResource(buildPostQuery(params), loadPosts);
}

/** The current featured post, or `null` when there are no published posts. */
export function useFeaturedPost(): CatalogResource<PostSummary | null> {
  return useCatalogResource("featured", loadFeaturedPost);
}

const MISSING_SLUG_ERROR = new ApiError(404, "Post not found.");

/**
 * One published post by slug. Draft, scheduled and unknown slugs end in
 * `status: "error"` with `error.status === 404`; so does a missing slug,
 * without a request.
 */
export function usePost(slug: string | undefined): CatalogResource<PostDetail> {
  const resource = useCatalogResource(slug || null, loadPost);
  if (!slug) {
    return { ...resource, status: "error", error: MISSING_SLUG_ERROR };
  }
  return resource;
}
