import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  createAdminPost,
  deleteAdminPost,
  getAdminPost,
  listAdminPosts,
  reorderAdminPosts,
  updateAdminPost,
  uploadBlogMedia,
  type AdminBlock,
  type AdminBlockInput,
  type AdminPostDetail,
  type AdminPostPayload,
  type AdminPostSummary,
  type UploadedBlogMedia,
} from "./blogAdminApi";
import type { BlogImage } from "./blogApi";

const BASE = "http://api.test/api";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const image: BlogImage = {
  urls: {
    sm: "http://api.test/storage/posts/media/abc/sm.webp",
    md: "http://api.test/storage/posts/media/abc/md.webp",
    lg: "http://api.test/storage/posts/media/abc/lg.webp",
  },
  width: 1600,
  height: 900,
};

const summary: AdminPostSummary = {
  id: 7,
  slug: "the-art-of-pour-over",
  title: "The Art of Pour Over",
  excerpt: "A short summary.",
  status: "scheduled",
  published_at: "2026-08-01T12:00:00Z",
  is_featured: true,
  position: 2,
  cover_media_id: 12,
  cover: image,
  updated_at: "2026-07-06T12:00:00Z",
};

const blocks: AdminBlock[] = [
  { type: "heading", level: 2, text: "The Art of Pour Over" },
  { type: "paragraph", html: "A <em>rich</em> paragraph." },
  { type: "list", ordered: false, items: ["Rinse the filter", "Bloom"] },
  { type: "quote", text: "A quote", attribution: null },
  {
    type: "image",
    media_id: 12,
    alt: "Pour-over coffee",
    caption: "Freshly brewed",
    media: image,
  },
  { type: "divider" },
];

const detail: AdminPostDetail = {
  ...summary,
  cover_alt: "Pour-over cover",
  blocks,
  created_at: "2026-07-01T12:00:00Z",
};

const uploaded: UploadedBlogMedia = {
  id: 12,
  urls: image.urls,
  width: 1600,
  height: 900,
  original_name: "bag.jpg",
};

const imageBlockInput: AdminBlockInput = {
  type: "image",
  media_id: 12,
  alt: "Pour-over coffee",
  caption: null,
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
    signal: init?.signal,
  };
}

describe("admin blog fetchers", () => {
  it("listAdminPosts gets the unpaginated list and unwraps data", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [summary] }));
    const controller = new AbortController();

    await expect(listAdminPosts(controller.signal)).resolves.toEqual([summary]);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("getAdminPost gets the editable post by id", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: detail }));
    const controller = new AbortController();

    await expect(getAdminPost(7, controller.signal)).resolves.toEqual(detail);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts/7`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("createAdminPost posts the payload and returns the detail", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: detail }));
    const payload: AdminPostPayload = {
      title: "The Art of Pour Over",
      excerpt: "A short summary.",
      blocks: [
        { type: "heading", level: 2, text: "Intro" },
        imageBlockInput,
        { type: "divider" },
      ],
      published_at: null,
      is_featured: false,
    };

    await expect(createAdminPost(payload)).resolves.toEqual(detail);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts`,
      method: "POST",
      body: payload,
    });
  });

  it("updateAdminPost patches only the provided fields", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: detail }));
    const payload: AdminPostPayload = {
      is_featured: true,
      cover_media_id: null,
      cover_alt: null,
    };

    await expect(updateAdminPost(7, payload)).resolves.toEqual(detail);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts/7`,
      method: "PATCH",
      body: payload,
    });
  });

  it("deleteAdminPost deletes the post and resolves 204 to undefined", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(deleteAdminPost(7)).resolves.toBeUndefined();
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts/7`,
      method: "DELETE",
      rawBody: undefined,
    });
  });

  it("reorderAdminPosts puts the full id order and returns the new list", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [summary] }));

    await expect(reorderAdminPosts([3, 1, 2])).resolves.toEqual([summary]);
    expect(call()).toMatchObject({
      url: `${BASE}/admin/posts/order`,
      method: "PUT",
      body: { ids: [3, 1, 2] },
    });
  });

  it("uploadBlogMedia sends the file as multipart FormData and returns the media", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: uploaded }));
    const file = new File(["jpeg-bytes"], "bag.jpg", { type: "image/jpeg" });

    await expect(uploadBlogMedia(file)).resolves.toEqual(uploaded);

    const request = call();
    expect(request.url).toBe(`${BASE}/admin/blog-media`);
    expect(request.method).toBe("POST");
    expect(request.rawBody).toBeInstanceOf(FormData);
    const form = request.rawBody as FormData;
    expect(form.get("file")).toBe(file);
  });

  it("surfaces 422 validation errors with dotted block keys unchanged", async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, {
        message: "The blocks.3.alt field is required.",
        errors: {
          "blocks.3.alt": ["The blocks.3.alt field is required."],
        },
      }),
    );
    const payload: AdminPostPayload = {
      blocks: [{ type: "image", media_id: 12, alt: "", caption: null }],
    };

    const error = await updateAdminPost(7, payload).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message: "The blocks.3.alt field is required.",
      errors: {
        "blocks.3.alt": ["The blocks.3.alt field is required."],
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

    const error = await uploadBlogMedia(file).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message,
      errors: { file: [message] },
    });
  });
});
