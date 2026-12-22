/**
 * Admin blog data layer: types and fetchers for the admin post API
 * (module 6). Built on the shared `apiRequest` client (base URL, headers,
 * bearer token and ApiError).
 */
import { apiRequest } from "./api";
import type { BlogImage } from "./blogApi";

// --- Types -------------------------------------------------------------------

export type PostStatus = "draft" | "scheduled" | "published";

export interface AdminPostSummary {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  status: PostStatus;
  published_at: string | null;
  is_featured: boolean;
  position: number;
  cover_media_id: number | null;
  cover: BlogImage | null;
  updated_at: string;
}

export interface AdminImageBlock {
  type: "image";
  media_id: number;
  alt: string;
  caption: string | null;
  /** Read-only media preview resolved by the API. */
  media: BlogImage;
}

export type AdminBlock =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "paragraph"; html: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string; attribution: string | null }
  | AdminImageBlock
  | { type: "divider" };

export interface AdminPostDetail extends AdminPostSummary {
  cover_alt: string | null;
  blocks: AdminBlock[];
  created_at: string;
}

export type AdminBlockInput =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "paragraph"; html: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string; attribution: string | null }
  | {
      type: "image";
      media_id: number;
      alt: string;
      caption: string | null;
    }
  | { type: "divider" };

export interface AdminPostPayload {
  title?: string;
  slug?: string;
  excerpt?: string;
  blocks?: AdminBlockInput[];
  published_at?: string | null;
  is_featured?: boolean;
  cover_media_id?: number | null;
  cover_alt?: string | null;
}

export interface UploadedBlogMedia {
  id: number;
  urls: BlogImage["urls"];
  width: number;
  height: number;
  original_name: string;
}

// --- Fetchers ----------------------------------------------------------------

export async function listAdminPosts(
  signal?: AbortSignal,
): Promise<AdminPostSummary[]> {
  const { data } = await apiRequest<{ data: AdminPostSummary[] }>(
    "/admin/posts",
    { signal },
  );
  return data;
}

export async function getAdminPost(
  id: number,
  signal?: AbortSignal,
): Promise<AdminPostDetail> {
  const { data } = await apiRequest<{ data: AdminPostDetail }>(
    `/admin/posts/${id}`,
    { signal },
  );
  return data;
}

export async function createAdminPost(
  payload: AdminPostPayload,
): Promise<AdminPostDetail> {
  const { data } = await apiRequest<{ data: AdminPostDetail }>("/admin/posts", {
    method: "POST",
    body: payload,
  });
  return data;
}

export async function updateAdminPost(
  id: number,
  payload: AdminPostPayload,
): Promise<AdminPostDetail> {
  const { data } = await apiRequest<{ data: AdminPostDetail }>(
    `/admin/posts/${id}`,
    { method: "PATCH", body: payload },
  );
  return data;
}

export async function deleteAdminPost(id: number): Promise<void> {
  await apiRequest<void>(`/admin/posts/${id}`, { method: "DELETE" });
}

export async function reorderAdminPosts(
  ids: number[],
): Promise<AdminPostSummary[]> {
  const { data } = await apiRequest<{ data: AdminPostSummary[] }>(
    "/admin/posts/order",
    { method: "PUT", body: { ids } },
  );
  return data;
}

export async function uploadBlogMedia(file: File): Promise<UploadedBlogMedia> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiRequest<{ data: UploadedBlogMedia }>(
    "/admin/blog-media",
    { method: "POST", body: form },
  );
  return data;
}
