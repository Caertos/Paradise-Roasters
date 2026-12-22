import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  buildPostQuery,
  getFeaturedPost,
  getPost,
  listPosts,
  useFeaturedPost,
  usePost,
  usePosts,
  type BlogBlock,
  type BlogImage,
  type PostCover,
  type PostDetail,
  type PostListParams,
  type PostSummary,
} from "./blogApi";
import type { Paginated } from "./catalogApi";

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

const cover: PostCover = {
  ...image,
  alt: "Pour-over coffee on a wooden table",
};

const summary: PostSummary = {
  slug: "the-art-of-pour-over",
  title: "The Art of Pour Over",
  excerpt: "A short summary shown on cards.",
  published_at: "2026-07-06T12:00:00Z",
  is_featured: true,
  cover,
};

const blocks: BlogBlock[] = [
  { type: "heading", level: 2, text: "The Art of Pour Over" },
  { type: "heading", level: 3, text: "What you need" },
  { type: "paragraph", html: "A <strong>simple</strong> daily ritual." },
  {
    type: "list",
    ordered: true,
    items: ["Rinse the filter", "Bloom the coffee"],
  },
  { type: "quote", text: "Coffee is a language.", attribution: "Rita" },
  {
    type: "image",
    alt: "Pour-over coffee on a wooden table",
    caption: "Freshly brewed",
    image,
  },
  { type: "divider" },
];

const detail: PostDetail = { ...summary, blocks };

const otherSummary: PostSummary = {
  ...summary,
  slug: "second-story",
  title: "Second Story",
  is_featured: false,
  cover: null,
};

const page: Paginated<PostSummary> = {
  data: [summary],
  links: {
    first: `${BASE}/posts?page=1`,
    last: `${BASE}/posts?page=1`,
    prev: null,
    next: null,
  },
  meta: {
    current_page: 1,
    from: 1,
    last_page: 1,
    path: `${BASE}/posts`,
    per_page: 12,
    to: 1,
    total: 1,
  },
};

const secondPage: Paginated<PostSummary> = {
  ...page,
  data: [otherSummary],
  links: {
    first: `${BASE}/posts?page=2`,
    last: `${BASE}/posts?page=2`,
    prev: `${BASE}/posts?page=1`,
    next: null,
  },
  meta: {
    ...page.meta,
    current_page: 2,
    from: 2,
    to: 2,
    total: 2,
  },
};

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function requestedUrl(call = 0): string {
  return String(fetchMock.mock.calls[call][0]);
}

function signalOf(call = 0): AbortSignal {
  const signal = fetchMock.mock.calls[call][1]?.signal;
  if (!signal) throw new Error(`fetch call ${call} had no signal`);
  return signal;
}

/** A fetch that never settles until its signal aborts, like a real one. */
function pendingUntilAborted(_url: unknown, init?: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("The operation was aborted.", "AbortError")),
    );
  });
}

describe("buildPostQuery", () => {
  it("returns an empty string when no params are set", () => {
    expect(buildPostQuery({})).toBe("");
  });

  it("drops undefined, null and empty values and keeps a fixed order", () => {
    expect(
      buildPostQuery({
        page: 2,
        per_page: 6,
        exclude: "featured-post",
      }),
    ).toBe("?exclude=featured-post&per_page=6&page=2");

    expect(
      buildPostQuery({
        exclude: "   ",
        per_page: null,
        page: undefined,
      } as unknown as PostListParams),
    ).toBe("");
  });

  it("encodes values", () => {
    expect(buildPostQuery({ exclude: "café & co" })).toBe(
      "?exclude=caf%C3%A9+%26+co",
    );
  });
});

describe("blog fetchers", () => {
  it("listPosts parses the paginated envelope and sends the query", async () => {
    fetchMock.mockResolvedValueOnce(json(200, page));
    const controller = new AbortController();

    await expect(
      listPosts({ exclude: "hero", per_page: 6, page: 2 }, controller.signal),
    ).resolves.toEqual(page);

    expect(requestedUrl()).toBe(`${BASE}/posts?exclude=hero&per_page=6&page=2`);
    expect(signalOf()).toBe(controller.signal);
  });

  it("listPosts without params requests the default posts endpoint", async () => {
    fetchMock.mockResolvedValueOnce(json(200, page));

    await expect(listPosts()).resolves.toEqual(page);
    expect(requestedUrl()).toBe(`${BASE}/posts`);
  });

  it("getFeaturedPost unwraps the post resource", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: summary }));

    await expect(getFeaturedPost()).resolves.toEqual(summary);
    expect(requestedUrl()).toBe(`${BASE}/posts/featured`);
  });

  it("getFeaturedPost returns null when there is no featured post", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: null }));

    await expect(getFeaturedPost()).resolves.toBeNull();
  });

  it("getFeaturedPost rejects data that is neither an object nor null", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: "nope" }));

    const error = await getFeaturedPost().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0 });
  });

  it("getFeaturedPost rejects an array data payload", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [] }));

    const error = await getFeaturedPost().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0 });
  });

  it("getPost unwraps the detail and encodes the slug", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: detail }));

    await expect(getPost("the art of pour over")).resolves.toEqual(detail);
    expect(requestedUrl()).toBe(`${BASE}/posts/the%20art%20of%20pour%20over`);
  });
});

describe("usePosts", () => {
  it("goes from loading to success and sends the built query", async () => {
    fetchMock.mockResolvedValueOnce(json(200, page));

    const { result } = renderHook(() =>
      usePosts({ exclude: "hero", per_page: 6, page: 2 }),
    );

    expect(result.current.status).toBe("loading");
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(page);
    expect(result.current.error).toBeNull();
    expect(requestedUrl()).toBe(`${BASE}/posts?exclude=hero&per_page=6&page=2`);
  });

  it("does not refetch when re-rendered with an equal params object", async () => {
    fetchMock.mockResolvedValue(json(200, page));

    const { result, rerender } = renderHook(({ params }) => usePosts(params), {
      initialProps: { params: { page: 1 } as PostListParams },
    });
    await waitFor(() => expect(result.current.status).toBe("success"));

    rerender({ params: { page: 1 } });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts the in-flight request on unmount and never sets state afterwards", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let resolve!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () => new Promise<Response>((r) => (resolve = r)),
    );

    const { result, unmount } = renderHook(() => usePosts({}));
    unmount();

    expect(signalOf().aborted).toBe(true);
    // The server answers after unmount; the hook must ignore it.
    await act(async () => resolve(json(200, page)));
    expect(result.current.status).toBe("loading");
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("drops a stale response when params change before it settles", async () => {
    let resolveFirst!: (response: Response) => void;
    const first = new Promise<Response>((r) => (resolveFirst = r));
    fetchMock.mockImplementationOnce(() => first);
    fetchMock.mockResolvedValueOnce(json(200, secondPage));

    const { result, rerender } = renderHook(({ params }) => usePosts(params), {
      initialProps: { params: { page: 1 } as PostListParams },
    });
    rerender({ params: { page: 2 } });

    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(secondPage);
    expect(requestedUrl(1)).toBe(`${BASE}/posts?page=2`);

    await act(async () => resolveFirst(json(200, page)));
    expect(result.current.data).toEqual(secondPage);
    expect(result.current.status).toBe("success");
  });

  it("exposes errors and reload refetches", async () => {
    fetchMock.mockResolvedValueOnce(json(500, { message: "Server Error" }));
    fetchMock.mockResolvedValueOnce(json(200, page));

    const { result } = renderHook(() => usePosts({}));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(result.current.error?.status).toBe(500);
    expect(result.current.data).toBeNull();

    act(() => result.current.reload());

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.data).toEqual(page);
  });
});

describe("useFeaturedPost", () => {
  it("goes from loading to success with the featured post", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: summary }));

    const { result } = renderHook(() => useFeaturedPost());

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(summary);
    expect(requestedUrl()).toBe(`${BASE}/posts/featured`);
  });

  it("succeeds with null when no post is featured", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: null }));

    const { result } = renderHook(() => useFeaturedPost());
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("wraps network failures in an error state", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const { result } = renderHook(() => useFeaturedPost());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(result.current.error?.status).toBe(0);
  });
});

describe("usePost", () => {
  it("loads the post detail", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: detail }));

    const { result } = renderHook(() => usePost("the-art-of-pour-over"));
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(detail);
    expect(requestedUrl()).toBe(`${BASE}/posts/the-art-of-pour-over`);
  });

  it("lets callers tell a 404 apart", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { message: "Post not found." }));

    const { result } = renderHook(() => usePost("nope"));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.status).toBe(404);
    expect(result.current.error?.message).toBe("Post not found.");
  });

  it("reports a missing slug as a 404 without fetching", () => {
    const { result } = renderHook(() => usePost(undefined));

    expect(result.current.status).toBe("error");
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(result.current.error).toMatchObject({
      status: 404,
      message: "Post not found.",
    });
    expect(result.current.data).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an empty slug as a 404 without fetching", () => {
    const { result } = renderHook(() => usePost(""));

    expect(result.current.status).toBe("error");
    expect(result.current.error?.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts the previous slug request when the slug changes", async () => {
    fetchMock.mockImplementationOnce(pendingUntilAborted);
    fetchMock.mockResolvedValueOnce(json(200, { data: detail }));

    const { result, rerender } = renderHook(({ slug }) => usePost(slug), {
      initialProps: { slug: "old" },
    });
    rerender({ slug: "the-art-of-pour-over" });

    expect(signalOf(0).aborted).toBe(true);
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual(detail);
  });
});
