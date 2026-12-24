/**
 * Admin products data layer: types and fetchers for the products admin API
 * (module 9). Built on the shared `apiRequest` client (base URL, headers,
 * bearer token and ApiError).
 */
import { apiRequest } from "./api";
import type { Grind, ImageSide, RoastLevel } from "./catalogApi";

// --- Types -------------------------------------------------------------------

export interface AdminCategory {
  id: number;
  slug: string;
  name: string;
  is_active: boolean;
}

export interface AdminProductImage {
  id: number;
  side: ImageSide;
  alt: string;
  is_primary: boolean;
  urls: { sm: string; md: string; lg: string; png: string };
}

export interface AdminProduct {
  id: number;
  category_id: number;
  name: string;
  subtitle: string | null;
  slug: string;
  sku: string;
  tagline: string | null;
  description: string;
  price_cents: number;
  /** Read-only: always "USD". */
  currency: "USD";
  stock: number;
  weight_grams: number;
  roast_level: RoastLevel;
  grind: Grind;
  process: string | null;
  varietal: string | null;
  origin: string | null;
  altitude_ft: number | null;
  tasting_notes: string[] | null;
  tasting_summary: string | null;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  /** Read-only: the public visibility rule. */
  is_visible: boolean;
  /** Primary first, always present. */
  images: AdminProductImage[];
  /** ISO 8601. */
  updated_at: string;
}

/** Write fields for creating a product (read-only fields are not accepted). */
export interface AdminProductCreatePayload {
  category_id: number;
  name: string;
  sku: string;
  description: string;
  price_cents: number;
  weight_grams: number;
  roast_level: RoastLevel;
  grind: Grind;
  slug?: string;
  subtitle?: string | null;
  tagline?: string | null;
  process?: string | null;
  varietal?: string | null;
  origin?: string | null;
  altitude_ft?: number | null;
  tasting_notes?: string[] | null;
  tasting_summary?: string | null;
  stock?: number;
  is_active?: boolean;
  is_featured?: boolean;
  sort_order?: number;
}

/** Write fields for patching a product; only the sent fields change. */
export type AdminProductUpdatePayload = Partial<AdminProductCreatePayload>;

/** Multipart fields for uploading a product image. */
export interface AdminProductImageUpload {
  file: File;
  side: ImageSide;
  alt: string;
}

/** Write fields for patching a product image; only `true` makes it primary. */
export interface AdminProductImageUpdatePayload {
  alt?: string;
  is_primary?: true;
}

// --- Fetchers ----------------------------------------------------------------

export async function listAdminCategories(
  signal?: AbortSignal,
): Promise<AdminCategory[]> {
  const { data } = await apiRequest<{ data: AdminCategory[] }>(
    "/admin/categories",
    { signal },
  );
  return data;
}

export async function listAdminProducts(
  signal?: AbortSignal,
): Promise<AdminProduct[]> {
  const { data } = await apiRequest<{ data: AdminProduct[] }>(
    "/admin/products",
    { signal },
  );
  return data;
}

export async function getAdminProduct(
  id: number,
  signal?: AbortSignal,
): Promise<AdminProduct> {
  const { data } = await apiRequest<{ data: AdminProduct }>(
    `/admin/products/${id}`,
    { signal },
  );
  return data;
}

export async function createAdminProduct(
  payload: AdminProductCreatePayload,
): Promise<AdminProduct> {
  const { data } = await apiRequest<{ data: AdminProduct }>(
    "/admin/products",
    { method: "POST", body: payload },
  );
  return data;
}

export async function updateAdminProduct(
  id: number,
  payload: AdminProductUpdatePayload,
): Promise<AdminProduct> {
  const { data } = await apiRequest<{ data: AdminProduct }>(
    `/admin/products/${id}`,
    { method: "PATCH", body: payload },
  );
  return data;
}

export async function deleteAdminProduct(id: number): Promise<void> {
  await apiRequest<void>(`/admin/products/${id}`, { method: "DELETE" });
}

export async function uploadAdminProductImage(
  productId: number,
  input: AdminProductImageUpload,
): Promise<AdminProductImage> {
  const form = new FormData();
  form.append("file", input.file);
  form.append("side", input.side);
  form.append("alt", input.alt);
  const { data } = await apiRequest<{ data: AdminProductImage }>(
    `/admin/products/${productId}/images`,
    { method: "POST", body: form },
  );
  return data;
}

export async function updateAdminProductImage(
  productId: number,
  imageId: number,
  payload: AdminProductImageUpdatePayload,
): Promise<AdminProductImage> {
  const { data } = await apiRequest<{ data: AdminProductImage }>(
    `/admin/products/${productId}/images/${imageId}`,
    { method: "PATCH", body: payload },
  );
  return data;
}

export async function deleteAdminProductImage(
  productId: number,
  imageId: number,
): Promise<void> {
  await apiRequest<void>(`/admin/products/${productId}/images/${imageId}`, {
    method: "DELETE",
  });
}
