import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type {
  BlogBlock,
  BlogImage,
  PostCover,
  PostDetail,
} from "@/lib/blogApi";
import { usePost } from "@/lib/blogApi";
import BlogPost from "./BlogPost";

vi.mock("@/lib/blogApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/blogApi")>();
  return { ...actual, usePost: vi.fn() };
});

const usePostMock = vi.mocked(usePost);

type PostResource = ReturnType<typeof usePost>;

const reloadPost = vi.fn();

const cover: PostCover = {
  alt: "Pour-over coffee on a wooden table",
  urls: {
    sm: "http://api.test/storage/posts/media/cover-sm.webp",
    md: "http://api.test/storage/posts/media/cover-md.webp",
    lg: "http://api.test/storage/posts/media/cover-lg.webp",
  },
  width: 1600,
  height: 900,
};

const inlineImage: BlogImage = {
  urls: {
    sm: "http://api.test/storage/posts/media/inline-sm.webp",
    md: "http://api.test/storage/posts/media/inline-md.webp",
    lg: "http://api.test/storage/posts/media/inline-lg.webp",
  },
  width: 1200,
  height: 800,
};

const secondImage: BlogImage = {
  urls: {
    sm: "http://api.test/storage/posts/media/beans-sm.webp",
    md: "http://api.test/storage/posts/media/beans-md.webp",
    lg: "http://api.test/storage/posts/media/beans-lg.webp",
  },
  width: 800,
  height: 600,
};

const blocks: BlogBlock[] = [
  { type: "heading", level: 2, text: "The Art of Pour Over" },
  { type: "heading", level: 3, text: "What you need" },
  {
    type: "paragraph",
    html:
      "A <strong>simple</strong> <em>daily</em> ritual with <code>90°C</code> water and <br />" +
      '<a href="https://example.com/guide" rel="noopener noreferrer">a guide</a>.',
  },
  {
    type: "list",
    ordered: true,
    items: ["Rinse the filter", "Bloom the coffee"],
  },
  {
    type: "list",
    ordered: false,
    items: ["Fresh beans", "A gooseneck kettle"],
  },
  { type: "quote", text: "Coffee is a language.", attribution: "Rita" },
  { type: "quote", text: "No attribution here.", attribution: null },
  {
    type: "image",
    alt: "Pour-over coffee being brewed",
    caption: "Freshly brewed",
    image: inlineImage,
  },
  {
    type: "image",
    alt: "Coffee beans in a bowl",
    caption: null,
    image: secondImage,
  },
  { type: "divider" },
];

const detail: PostDetail = {
  slug: "the-art-of-pour-over",
  title: "The Art of Pour Over",
  excerpt: "A short summary shown on cards.",
  published_at: "2026-07-06T12:00:00Z",
  is_featured: true,
  cover,
  blocks,
};

function postSuccess(data: PostDetail): PostResource {
  return { data, status: "success", error: null, reload: reloadPost };
}

function postLoading(): PostResource {
  return { data: null, status: "loading", error: null, reload: reloadPost };
}

function postError(error: ApiError): PostResource {
  return { data: null, status: "error", error, reload: reloadPost };
}

function renderPost(slug = "the-art-of-pour-over") {
  return render(
    <MemoryRouter initialEntries={[`/blogs/${slug}`]}>
      <Routes>
        <Route path="/blogs/:slug" element={<BlogPost />} />
        <Route path="/blogs" element={<h1>Our Blog</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  usePostMock.mockReturnValue(postSuccess(detail));
});

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

describe("/blogs/:slug", () => {
  it("renders every block type in order with the post metadata", async () => {
    const { container } = renderPost();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "The Art of Pour Over",
      }),
    ).toBeInTheDocument();
    expect(usePostMock).toHaveBeenCalledWith("the-art-of-pour-over");
    expect(screen.getByRole("link", { name: "← All stories" })).toHaveAttribute(
      "href",
      "/blogs",
    );
    expect(
      screen.getByText("A short summary shown on cards."),
    ).toBeInTheDocument();

    const time = container.querySelector("time")!;
    expect(time).toHaveAttribute("datetime", "2026-07-06T12:00:00Z");
    expect(time).toHaveTextContent("July 6, 2026");

    const coverImg = screen.getByAltText("Pour-over coffee on a wooden table");
    expect(coverImg.getAttribute("srcset")).toContain("/cover-sm.webp 400w");
    expect(coverImg.getAttribute("srcset")).toContain("/cover-md.webp 800w");
    expect(coverImg.getAttribute("srcset")).toContain("/cover-lg.webp 1600w");
    expect(coverImg).toHaveAttribute("width", "1600");
    expect(coverImg).toHaveAttribute("height", "900");
    expect(coverImg).toHaveAttribute("sizes");

    const blocksContainer = container.querySelector(".blog-post__blocks")!;
    const rendered = Array.from(blocksContainer.children) as HTMLElement[];
    expect(rendered.map((el) => el.tagName)).toEqual([
      "H2",
      "H3",
      "P",
      "OL",
      "UL",
      "BLOCKQUOTE",
      "BLOCKQUOTE",
      "FIGURE",
      "FIGURE",
      "HR",
    ]);

    expect(rendered[0]).toHaveTextContent("The Art of Pour Over");
    expect(rendered[1]).toHaveTextContent("What you need");

    const paragraph = rendered[2];
    expect(paragraph).toHaveClass("blog-post__paragraph");
    expect(paragraph.querySelector("strong")?.textContent).toBe("simple");
    expect(paragraph.querySelector("em")?.textContent).toBe("daily");
    expect(paragraph.querySelector("code")?.textContent).toBe("90°C");
    const anchor = paragraph.querySelector<HTMLAnchorElement>("a")!;
    expect(anchor).toHaveAttribute("href", "https://example.com/guide");
    expect(anchor).toHaveAttribute("rel", "noopener noreferrer");
    expect(paragraph.querySelector("br")).not.toBeNull();

    const ordered = rendered[3];
    expect(
      within(ordered)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Rinse the filter", "Bloom the coffee"]);
    const unordered = rendered[4];
    expect(
      within(unordered)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Fresh beans", "A gooseneck kettle"]);

    const quote = rendered[5];
    expect(
      within(quote).getByText("Coffee is a language."),
    ).toBeInTheDocument();
    expect(quote.querySelector("footer cite")?.textContent).toBe("Rita");

    const bareQuote = rendered[6];
    expect(
      within(bareQuote).getByText("No attribution here."),
    ).toBeInTheDocument();
    expect(bareQuote.querySelector("footer")).toBeNull();

    const figure = rendered[7];
    const image = figure.querySelector("img")!;
    expect(image.getAttribute("srcset")).toContain("/inline-sm.webp 400w");
    expect(image.getAttribute("srcset")).toContain("/inline-md.webp 800w");
    expect(image.getAttribute("srcset")).toContain("/inline-lg.webp 1600w");
    expect(image).toHaveAttribute("width", "1200");
    expect(image).toHaveAttribute("height", "800");
    expect(image).toHaveAttribute("alt", "Pour-over coffee being brewed");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
    expect(image).toHaveAttribute("sizes");
    expect(figure.querySelector("figcaption")?.textContent).toBe(
      "Freshly brewed",
    );

    const figureNoCaption = rendered[8];
    expect(figureNoCaption.querySelector("figcaption")).toBeNull();
    expect(figureNoCaption.querySelector("img")).toHaveAttribute(
      "alt",
      "Coffee beans in a bowl",
    );

    expect(rendered[9].tagName).toBe("HR");

    await waitFor(() =>
      expect(document.title).toBe("The Art of Pour Over — Paradise Roasters"),
    );
  });

  it("maps inline HTML through the allow-list and neutralizes unsafe markup", async () => {
    const win = window as unknown as { __blogPwned?: boolean };
    delete win.__blogPwned;
    usePostMock.mockReturnValue(
      postSuccess({
        ...detail,
        cover: null,
        blocks: [
          {
            type: "paragraph",
            html:
              "Start<script>window.__blogPwned = true;</script>" +
              '<img src="x" onerror="window.__blogPwned = true">' +
              '<strong onclick="window.__blogPwned = true">bold</strong> ' +
              '<a href="javascript:alert(1)" onclick="window.__blogPwned = true">bad link</a> ' +
              '<a href="data:text/html,<script>window.__blogPwned = true</script>">data link</a> ' +
              "<span><em>kept</em></span> " +
              '<a href="https://example.com" onclick="window.__blogPwned = true">good</a> ' +
              '<a href="mailto:hi@example.com">mail</a>',
          },
        ],
      }),
    );
    const { container } = renderPost();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "The Art of Pour Over",
      }),
    ).toBeInTheDocument();

    const paragraph = container.querySelector<HTMLElement>(
      ".blog-post__paragraph",
    )!;
    expect(paragraph).toBeInTheDocument();
    expect(paragraph.querySelector("script")).toBeNull();
    expect(paragraph.querySelector("img")).toBeNull();
    expect(paragraph.querySelector("iframe")).toBeNull();
    expect(paragraph.querySelector("style")).toBeNull();
    expect(paragraph.querySelector("span")).toBeNull();
    expect(win.__blogPwned).toBeUndefined();
    expect(paragraph).not.toHaveTextContent("__blogPwned");

    const strong = paragraph.querySelector("strong")!;
    expect(strong).toHaveTextContent("bold");
    expect(strong.hasAttribute("onclick")).toBe(false);
    expect(paragraph.querySelector("em")?.textContent).toBe("kept");
    expect(paragraph).toHaveTextContent("Start");
    expect(paragraph).toHaveTextContent("bad link");
    expect(paragraph).toHaveTextContent("data link");

    const anchors = Array.from(paragraph.querySelectorAll("a"));
    expect(anchors).toHaveLength(2);

    const good = anchors[0];
    expect(good).toHaveAttribute("href", "https://example.com");
    expect(good).toHaveAttribute("rel", "noopener noreferrer");
    expect(good.hasAttribute("onclick")).toBe(false);

    const mail = anchors[1];
    expect(mail).toHaveAttribute("href", "mailto:hi@example.com");
    expect(mail.hasAttribute("onclick")).toBe(false);

    for (const anchor of anchors) {
      const href = anchor.getAttribute("href") ?? "";
      expect(href).toMatch(/^(?:https?:\/\/|mailto:)/);
    }
  });

  it("renders repeated list items and duplicate blocks without key warnings", async () => {
    const consoleError = vi.spyOn(console, "error");
    usePostMock.mockReturnValue(
      postSuccess({
        ...detail,
        cover: null,
        blocks: [
          {
            type: "list",
            ordered: false,
            items: ["Espresso", "Espresso", "Espresso"],
          },
          { type: "divider" },
          { type: "divider" },
        ],
      }),
    );
    const { container } = renderPost();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "The Art of Pour Over",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["Espresso", "Espresso", "Espresso"],
    );
    expect(container.querySelectorAll("hr")).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("renders a story without a cover", async () => {
    usePostMock.mockReturnValue(
      postSuccess({ ...detail, cover: null, blocks: [] }),
    );
    const { container } = renderPost();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "The Art of Pour Over",
      }),
    ).toBeInTheDocument();
    expect(container.querySelector(".blog-post__cover")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows a loading skeleton and the fallback title", () => {
    usePostMock.mockReturnValue(postLoading());
    renderPost();

    expect(
      screen.getByRole("status", { name: "Loading story" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(document.title).toBe("Our Blog — Paradise Roasters");
  });

  it("shows a Try again button for non-404 errors that reloads", async () => {
    const reload = vi.fn();
    usePostMock.mockReturnValue({
      data: null,
      status: "error",
      error: new ApiError(500, "Server Error"),
      reload,
    });
    renderPost();
    const user = userEvent.setup();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load this story. Please try again.",
    );
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("shows Story not found for an unknown slug and links back to the blog", async () => {
    usePostMock.mockReturnValue(
      postError(new ApiError(404, "Post not found.")),
    );
    renderPost("unknown");
    const user = userEvent.setup();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Story not found" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Story not found — Paradise Roasters");
    const link = screen.getByRole("link", { name: "Browse all stories" });
    expect(link).toHaveAttribute("href", "/blogs");
    await user.click(link);
    expect(
      screen.getByRole("heading", { level: 1, name: "Our Blog" }),
    ).toBeInTheDocument();
  });

  it("shows Story not found when there is no slug", () => {
    usePostMock.mockImplementation((slug) =>
      slug
        ? postSuccess(detail)
        : postError(new ApiError(404, "Post not found.")),
    );
    render(
      <MemoryRouter>
        <BlogPost />
      </MemoryRouter>,
    );

    expect(usePostMock).toHaveBeenCalledWith(undefined);
    expect(
      screen.getByRole("heading", { level: 1, name: "Story not found" }),
    ).toBeInTheDocument();
  });
});
