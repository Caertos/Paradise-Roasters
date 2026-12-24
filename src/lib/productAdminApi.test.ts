import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  createAdminProduct,
  deleteAdminProduct,
  deleteAdminProductImage,
  getAdminProduct,
  listAdminCategories,
  listAdminProducts,
  updateAdminProduct,
  updateAdminProductImage,
  uploadAdminProductImage,
  type AdminCategory,
  type AdminProduct,
  type AdminProductCreatePayload,
  type AdminProductImage,
  type AdminProductImageUpdatePayload,
  type AdminProductImageUpload,
  type AdminProductUpdatePayload,
} from "./productAdminApi";

const BASE = "http://api.test/api";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const category: AdminCategory = {
  id: 1,
  slug: "single-origin",
  name: "Single Origin",
  is_active: true,
};

const image: AdminProductImage = {
  id: 11,
  side: "front",
  alt: "Bag of Ethiopia Yirgacheffe",
  is_primary: true,
  urls: {
    sm: "http://api.test/storage/products/media/abc/photo-400.webp",
    md: "http://api.test/storage/products/media/abc/photo-800.webp",
    lg: "http://api.test/storage/products/media/abc/photo-1600.webp",
    png: "http://api.test/storage/products/media/abc/photo-1600.png",
  },
};

const product: AdminProduct = {
  id: 5,
  category_id: 1,
  name: "Ethiopia Yirgacheffe",
  subtitle: "Bright and floral",
  slug: "ethiopia-yirgacheffe",
  sku: "ETH-YIR",
  tagline: "Bright and floral",
  description: "A bright washed coffee.",
  price_cents: 1899,
  currency: "USD",
  stock: 12,
  weight_grams: 340,
  roast_level: "light",
  grind: "whole_bean",
  process: "Washed",
  varietal: "Heirloom",
  origin: "Ethiopia",
  altitude_ft: 6200,
  tasting_notes: ["Jasmine", "Bergamot"],
  tasting_summary: "Floral and citrusy.",
  is_active: true,
  is_featured: true,
  sort_order: 1,
  is_visible: true,
  images: [image],
  updated_at: "2026-12-01T10:00:00Z",
};

const createPayload: AdminProductCreatePayload = {
  category_id: 1,
  name: "Ethiopia Yirgacheffe",
  sku: "ETH-YIR",
  description: "A bright washed coffee.",
  price_cents: 1899,
  weight_grams: 340,
  roast_level: "light",
  grind: "whole_bean",
  slug: "ethiopia-yirgacheffe",
  subtitle: "Bright and floral",
  tagline: "Bright and floral",
  process: "Washed",
  varietal: "Heirloom",
  origin: "Ethiopia",
  altitude_ft: 6200,
  tasting_notes: ["Jasmine", "Bergamot"],
  tasting_summary: "Floral and citrusy.",
  stock: 12,
  is_active: true,
  is_featured: true,
  sort_order: 1,
};

const updatePayload: AdminProductUpdatePayload = {
  name: "Ethiopia Yirgacheffe Natural",
  stock: 8,
  is_featured: false,
  altitude_ft: null,
  tasting_notes: null,
};

const imageUpdate: AdminProductImageUpdatePayload = {
  alt: "New alt text",
  is_primary: true,
};

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function call(index = 0) {
  const [url, init] = fetchMock.mock.calls[index];
  const rawBody = init?.body;
  return {
    url: String(url),
    method: init?.method,
    rawBody,
    body:
      typeof rawBody === "string" ? (JSON.parse(rawBody) as unknown) : rawBody,
    headers: init?.headers,
    signal: init?.signal,
  };
}

describe("admin products fetchers", () => {
  it("listAdminCategories gets the full list including inactive and unwraps data", async () => {
    const inactive: AdminCategory = { ...category, id: 2, is_active: false };
    fetchMock.mockResolvedValueOnce(json(200, { data: [category, inactive] }));
    const controller = new AbortController();

    await expect(listAdminCategories(controller.signal)).resolves.toEqual([
      category,
      inactive,
    ]);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/categories`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("listAdminProducts gets the unpaginated list and unwraps data", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [product] }));
    const controller = new AbortController();

    await expect(listAdminProducts(controller.signal)).resolves.toEqual([
      product,
    ]);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("getAdminProduct gets the editable product by id", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: product }));
    const controller = new AbortController();

    await expect(getAdminProduct(5, controller.signal)).resolves.toEqual(
      product,
    );
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products/5`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("createAdminProduct posts the payload and returns the product", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: product }));

    await expect(createAdminProduct(createPayload)).resolves.toEqual(product);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products`,
      method: "POST",
      body: createPayload,
    });
  });

  it("updateAdminProduct patches only the provided fields", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: product }));

    await expect(updateAdminProduct(5, updatePayload)).resolves.toEqual(
      product,
    );
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products/5`,
      method: "PATCH",
      body: updatePayload,
    });
  });

  it("deleteAdminProduct deletes the product and resolves 204 to undefined", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(deleteAdminProduct(5)).resolves.toBeUndefined();
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products/5`,
      method: "DELETE",
      rawBody: undefined,
    });
  });

  it("uploadAdminProductImage sends file, side and alt as multipart FormData", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: image }));
    const file = new File(["jpeg-bytes"], "bag.jpg", { type: "image/jpeg" });
    const input: AdminProductImageUpload = {
      file,
      side: "front",
      alt: "Bag of Ethiopia Yirgacheffe",
    };

    await expect(uploadAdminProductImage(5, input)).resolves.toEqual(image);

    const request = call();
    expect(request.url).toBe(`${BASE}/admin/products/5/images`);
    expect(request.method).toBe("POST");
    expect(request.rawBody).toBeInstanceOf(FormData);
    const form = request.rawBody as FormData;
    expect(form.get("file")).toBe(file);
    expect(form.get("side")).toBe("front");
    expect(form.get("alt")).toBe("Bag of Ethiopia Yirgacheffe");
    expect(new Headers(request.headers).get("Content-Type")).toBeNull();
  });

  it("updateAdminProductImage patches alt and is_primary and returns the image", async () => {
    const updated: AdminProductImage = { ...image, alt: "New alt text" };
    fetchMock.mockResolvedValueOnce(json(200, { data: updated }));

    await expect(
      updateAdminProductImage(5, 11, imageUpdate),
    ).resolves.toEqual(updated);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products/5/images/11`,
      method: "PATCH",
      body: imageUpdate,
    });
  });

  it("deleteAdminProductImage deletes the image and resolves 204 to undefined", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(deleteAdminProductImage(5, 11)).resolves.toBeUndefined();
    expect(call()).toMatchObject({
      url: `${BASE}/admin/products/5/images/11`,
      method: "DELETE",
      rawBody: undefined,
    });
  });

  it("surfaces 422 validation errors with field errors unchanged", async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, {
        message: "The sku has already been taken.",
        errors: {
          sku: ["The sku has already been taken."],
          price_cents: ["The price cents field must be at least 1."],
        },
      }),
    );

    const error = await updateAdminProduct(5, {
      sku: "ETH-YIR",
      price_cents: 0,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message: "The sku has already been taken.",
      errors: {
        sku: ["The sku has already been taken."],
        price_cents: ["The price cents field must be at least 1."],
      },
    });
  });

  it("surfaces 422 upload errors as ApiError with field errors", async () => {
    const message = "The file field must be a file of type: jpeg, png, webp.";
    fetchMock.mockResolvedValueOnce(
      json(422, { message, errors: { file: [message] } }),
    );
    const file = new File(["not an image"], "fake.jpg", {
      type: "image/jpeg",
    });

    const error = await uploadAdminProductImage(5, {
      file,
      side: "front",
      alt: "Fake bag",
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message,
      errors: { file: [message] },
    });
  });

  it("surfaces 422 image patch errors on is_primary as field errors", async () => {
    const message = "Only a front image can be primary.";
    fetchMock.mockResolvedValueOnce(
      json(422, { message, errors: { is_primary: [message] } }),
    );

    const error = await updateAdminProductImage(5, 11, {
      is_primary: true,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message,
      errors: { is_primary: [message] },
    });
  });

  it("surfaces 404 product not found as ApiError with the server message", async () => {
    fetchMock.mockResolvedValueOnce(
      json(404, { message: "Product not found." }),
    );

    const error = await getAdminProduct(999).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 404,
      message: "Product not found.",
    });
    expect((error as ApiError).errors).toBeUndefined();
  });

  it("surfaces 404 image not found as ApiError with the server message", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { message: "Image not found." }));

    const error = await updateAdminProductImage(5, 999, {
      alt: "Missing",
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 404,
      message: "Image not found.",
    });
    expect((error as ApiError).errors).toBeUndefined();
  });
});
