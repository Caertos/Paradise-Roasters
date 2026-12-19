import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { CatalogResource, Paginated } from "@/lib/catalogApi";
import { useFeaturedPost, usePosts, type PostSummary } from "@/lib/blogApi";
import Blogs from "./Blogs";

vi.mock("@/lib/blogApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/blogApi")>();
  return { ...actual, useFeaturedPost: vi.fn(), usePosts: vi.fn() };
});

const useFeaturedPostMock = vi.mocked(useFeaturedPost);
const usePostsMock = vi.mocked(usePosts);

type FeaturedResource = CatalogResource<PostSummary | null>;
type PostsResource = CatalogResource<Paginated<PostSummary>>;

const reloadFeatured = vi.fn();
const reloadPosts = vi.fn();

const featuredPost: PostSummary = {
  slug: "roastery-notes",
  title: "Roastery Notes",
  excerpt: "What changed on the roasting floor this season.",
  published_at: "2026-07-06T00:30:00Z",
  is_featured: true,
  cover: {
    alt: "Coffee beans cooling in the roaster tray",
    urls: {
      sm: "http://api.test/storage/posts/media/featured/sm.webp",
      md: "http://api.test/storage/posts/media/featured/md.webp",
      lg: "http://api.test/storage/posts/media/featured/lg.webp",
    },
    width: 1600,
    height: 900,
  },
};

const harvestReport: PostSummary = {
  slug: "harvest-report",
  title: "Harvest Report",
  excerpt: "Notes from this year's picking season.",
  published_at: "2026-06-24T23:59:00Z",
  is_featured: false,
  cover: {
    alt: "Ripe coffee cherries on the branch",
    urls: {
      sm: "http://api.test/storage/posts/media/harvest/sm.webp",
      md: "http://api.test/storage/posts/media/harvest/md.webp",
      lg: "http://api.test/storage/posts/media/harvest/lg.webp",
    },
    width: 1200,
    height: 800,
  },
};

const coldBrew: PostSummary = {
  slug: "cold-brew-notes",
  title: "Cold Brew Notes",
  excerpt: "A slow steep for warm afternoons.",
  published_at: "2026-06-18T00:15:00Z",
  is_featured: false,
  cover: null,
};

function makePostsPage(
  data: PostSummary[],
  meta: Partial<Paginated<PostSummary>["meta"]> = {},
): Paginated<PostSummary> {
  return {
    data,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: data.length ? 1 : null,
      last_page: 1,
      path: "http://api.test/api/posts",
      per_page: 6,
      to: data.length || null,
      total: data.length,
      ...meta,
    },
  };
}

function featuredSuccess(data: PostSummary | null): FeaturedResource {
  return { data, status: "success", error: null, reload: reloadFeatured };
}

function featuredLoading(): FeaturedResource {
  return { data: null, status: "loading", error: null, reload: reloadFeatured };
}

function featuredError(error: ApiError): FeaturedResource {
  return { data: null, status: "error", error, reload: reloadFeatured };
}

function postsSuccess(data: Paginated<PostSummary>): PostsResource {
  return { data, status: "success", error: null, reload: reloadPosts };
}

function postsLoading(): PostsResource {
  return { data: null, status: "loading", error: null, reload: reloadPosts };
}

function postsError(error: ApiError): PostsResource {
  return { data: null, status: "error", error, reload: reloadPosts };
}

function LocationSearch() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderBlogs(entry = "/blogs") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Blogs />
      <LocationSearch />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useFeaturedPostMock.mockReturnValue(featuredSuccess(featuredPost));
  usePostsMock.mockReturnValue(
    postsSuccess(makePostsPage([harvestReport, coldBrew])),
  );
});

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

describe("/blogs", () => {
  it("renders the featured story and the More Stories grid from the API", async () => {
    const { container } = renderBlogs();

    const featuredHeading = await screen.findByRole("heading", {
      level: 2,
      name: "Roastery Notes",
    });
    expect(featuredHeading).toBeInTheDocument();
    expect(
      screen.getByText("What changed on the roasting floor this season."),
    ).toBeInTheDocument();
    expect(screen.getByText("July 6, 2026")).toBeInTheDocument();

    const featuredImg = screen.getByAltText(
      "Coffee beans cooling in the roaster tray",
    );
    expect(featuredImg.getAttribute("srcset")).toContain(
      "/featured/sm.webp 400w",
    );
    expect(featuredImg.getAttribute("srcset")).toContain(
      "/featured/md.webp 800w",
    );
    expect(featuredImg.getAttribute("srcset")).toContain(
      "/featured/lg.webp 1600w",
    );
    expect(featuredImg).toHaveAttribute("width", "1600");
    expect(featuredImg).toHaveAttribute("height", "900");
    expect(featuredImg).toHaveAttribute("sizes");
    expect(featuredImg).toHaveAttribute("decoding", "async");

    const featuredArticle = featuredHeading.closest("article")!;
    expect(
      within(featuredArticle).getByRole("link", { name: "Read More →" }),
    ).toHaveAttribute("href", "/blogs/roastery-notes");

    expect(usePostsMock).toHaveBeenCalledWith({
      exclude: "roastery-notes",
      per_page: 6,
      page: 1,
    });

    expect(
      screen.getByRole("heading", { level: 2, name: "More Stories" }),
    ).toBeInTheDocument();

    const harvestHeading = screen.getByRole("heading", {
      level: 3,
      name: "Harvest Report",
    });
    const harvestCard = harvestHeading.closest("article")!;
    expect(
      within(harvestCard).getByText("Notes from this year's picking season."),
    ).toBeInTheDocument();
    expect(within(harvestCard).getByText("June 24, 2026")).toBeInTheDocument();
    expect(
      within(harvestCard).getByRole("link", { name: "Read More →" }),
    ).toHaveAttribute("href", "/blogs/harvest-report");
    const harvestImg = within(harvestCard).getByAltText(
      "Ripe coffee cherries on the branch",
    );
    expect(harvestImg.getAttribute("srcset")).toContain(
      "/harvest/md.webp 800w",
    );
    expect(harvestImg).toHaveAttribute("loading", "lazy");

    const coldHeading = screen.getByRole("heading", {
      level: 3,
      name: "Cold Brew Notes",
    });
    const coldCard = coldHeading.closest("article")!;
    expect(within(coldCard).getByText("June 18, 2026")).toBeInTheDocument();
    expect(
      within(coldCard).getByRole("link", { name: "Read More →" }),
    ).toHaveAttribute("href", "/blogs/cold-brew-notes");
    expect(within(coldCard).queryByRole("img")).not.toBeInTheDocument();
    expect(coldCard.querySelector(".image-placeholder")).toBeInTheDocument();

    expect(document.title).toBe("Our Blog — Paradise Roasters");

    // No fake newsletter form or fictional post copy remains.
    expect(container.querySelector("form")).toBeNull();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/never miss a post/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/subscribe/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/lorem ipsum/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/a beginner's guide to the perfect pour over/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/the art of pour over/i)).not.toBeInTheDocument();
  });

  it("formats publication dates in UTC so the day never shifts", async () => {
    useFeaturedPostMock.mockReturnValue(
      featuredSuccess({
        ...featuredPost,
        published_at: "2026-01-01T00:15:00Z",
      }),
    );
    usePostsMock.mockReturnValue(
      postsSuccess(
        makePostsPage([
          { ...harvestReport, published_at: "2026-12-31T23:59:00Z" },
        ]),
      ),
    );
    renderBlogs();

    expect(await screen.findByText("January 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("December 31, 2026")).toBeInTheDocument();
  });

  it("reserves both sections with skeletons while loading", () => {
    useFeaturedPostMock.mockReturnValue(featuredLoading());
    usePostsMock.mockReturnValue(postsLoading());
    renderBlogs();

    expect(
      screen.getByRole("status", { name: "Loading featured story" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading stories" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "More Stories" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Roastery Notes" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("No stories yet — check back soon."),
    ).not.toBeInTheDocument();
  });

  it("waits for the featured story before showing the grid", () => {
    useFeaturedPostMock.mockReturnValue(featuredLoading());
    usePostsMock.mockReturnValue(postsSuccess(makePostsPage([harvestReport])));
    renderBlogs();

    expect(
      screen.getByRole("status", { name: "Loading featured story" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading stories" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 3, name: "Harvest Report" }),
    ).not.toBeInTheDocument();
  });

  it("shows the global empty state when there are no published posts", () => {
    useFeaturedPostMock.mockReturnValue(featuredSuccess(null));
    usePostsMock.mockReturnValue(postsSuccess(makePostsPage([])));
    renderBlogs();

    expect(
      screen.getByText("No stories yet — check back soon."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "More Stories" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Roastery Notes" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a featured error with Try again that reloads only the featured hook", async () => {
    useFeaturedPostMock.mockReturnValue(
      featuredError(new ApiError(500, "Server Error")),
    );
    renderBlogs();
    const user = userEvent.setup();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load the featured story. Please try again.",
    );
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(reloadFeatured).toHaveBeenCalledTimes(1);
    expect(reloadPosts).not.toHaveBeenCalled();
  });

  it("shows a grid error with Try again that reloads only the grid hook", async () => {
    usePostsMock.mockReturnValue(postsError(new ApiError(500, "Server Error")));
    renderBlogs();
    const user = userEvent.setup();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load the stories. Please try again.",
    );
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(reloadPosts).toHaveBeenCalledTimes(1);
    expect(reloadFeatured).not.toHaveBeenCalled();
  });

  it("hides More Stories when the featured story is the only published post", () => {
    usePostsMock.mockReturnValue(postsSuccess(makePostsPage([])));
    renderBlogs();

    expect(
      screen.getByRole("heading", { level: 2, name: "Roastery Notes" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "More Stories" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("This page doesn't exist."),
    ).not.toBeInTheDocument();
  });

  it("paginates through the URL query and refetches the next page", async () => {
    const pageOne = makePostsPage([harvestReport], {
      current_page: 1,
      last_page: 2,
      total: 2,
    });
    const pageTwo = makePostsPage([coldBrew], {
      current_page: 2,
      last_page: 2,
      total: 2,
      from: 2,
      to: 2,
    });
    usePostsMock.mockImplementation((params) =>
      postsSuccess(params?.page === 2 ? pageTwo : pageOne),
    );
    renderBlogs();
    const user = userEvent.setup();

    expect(
      await screen.findByRole("heading", { level: 3, name: "Harvest Report" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next page" }));

    expect(screen.getByTestId("search")).toHaveTextContent("?page=2");
    expect(
      await screen.findByRole("heading", { level: 3, name: "Cold Brew Notes" }),
    ).toBeInTheDocument();
    expect(usePostsMock).toHaveBeenLastCalledWith({
      exclude: "roastery-notes",
      per_page: 6,
      page: 2,
    });
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  });

  it("reads the page from a shared URL", async () => {
    const pageTwo = makePostsPage([coldBrew], {
      current_page: 2,
      last_page: 2,
      total: 2,
      from: 2,
      to: 2,
    });
    usePostsMock.mockReturnValue(postsSuccess(pageTwo));
    renderBlogs("/blogs?page=2");

    expect(
      await screen.findByRole("heading", { level: 3, name: "Cold Brew Notes" }),
    ).toBeInTheDocument();
    expect(usePostsMock).toHaveBeenCalledWith({
      exclude: "roastery-notes",
      per_page: 6,
      page: 2,
    });
    expect(screen.getByTestId("search")).toHaveTextContent("?page=2");
  });

  it("shows an empty state with a link to page 1 when the page is out of range", async () => {
    usePostsMock.mockReturnValue(
      postsSuccess(
        makePostsPage([], {
          current_page: 2,
          last_page: 1,
          total: 1,
          from: null,
          to: null,
        }),
      ),
    );
    renderBlogs("/blogs?page=2");
    const user = userEvent.setup();

    expect(screen.getByText("This page doesn't exist.")).toBeInTheDocument();
    const back = screen.getByRole("link", { name: "Back to page 1" });
    expect(back).toHaveAttribute("href", "/blogs");
    await user.click(back);
    expect(screen.getByTestId("search")).toBeEmptyDOMElement();
  });
});
