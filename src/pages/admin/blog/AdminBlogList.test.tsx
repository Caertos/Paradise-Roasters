import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteAdminPost,
  listAdminPosts,
  reorderAdminPosts,
  updateAdminPost,
  type AdminPostDetail,
  type AdminPostSummary,
} from "../../../lib/blogAdminApi";
import AdminBlogList from "./AdminBlogList";

vi.mock("../../../lib/blogAdminApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/blogAdminApi")>();
  return {
    ...actual,
    listAdminPosts: vi.fn(),
    reorderAdminPosts: vi.fn(),
    updateAdminPost: vi.fn(),
    deleteAdminPost: vi.fn(),
  };
});

const listAdminPostsMock = vi.mocked(listAdminPosts);
const reorderAdminPostsMock = vi.mocked(reorderAdminPosts);
const updateAdminPostMock = vi.mocked(updateAdminPost);
const deleteAdminPostMock = vi.mocked(deleteAdminPost);

function urls(slug: string) {
  return {
    sm: `http://api.test/storage/posts/media/${slug}/sm.webp`,
    md: `http://api.test/storage/posts/media/${slug}/md.webp`,
    lg: `http://api.test/storage/posts/media/${slug}/lg.webp`,
  };
}

const pourOver: AdminPostSummary = {
  id: 11,
  slug: "the-art-of-pour-over",
  title: "The Art of Pour Over",
  excerpt: "A short summary.",
  status: "published",
  published_at: "2026-07-06T00:30:00Z",
  is_featured: true,
  position: 1,
  cover_media_id: 21,
  cover: {
    urls: urls("pour-over"),
    width: 1600,
    height: 900,
    alt: "Pour-over coffee on a wooden table",
  } as AdminPostSummary["cover"],
  updated_at: "2026-07-06T12:00:00Z",
};

const roastery: AdminPostSummary = {
  id: 12,
  slug: "roastery-notes",
  title: "Roastery Notes",
  excerpt: "What changed on the roasting floor.",
  status: "scheduled",
  published_at: "2026-08-01T12:00:00Z",
  is_featured: false,
  position: 2,
  cover_media_id: null,
  cover: null,
  updated_at: "2026-07-05T12:00:00Z",
};

const coldBrew: AdminPostSummary = {
  id: 13,
  slug: "cold-brew-notes",
  title: "Cold Brew Notes",
  excerpt: "A slow steep for warm afternoons.",
  status: "draft",
  published_at: null,
  is_featured: false,
  position: 3,
  cover_media_id: 22,
  cover: {
    urls: urls("cold-brew"),
    width: 1200,
    height: 800,
  },
  updated_at: "2026-07-04T12:00:00Z",
};

const allPosts = [pourOver, roastery, coldBrew];

function detailOf(
  post: AdminPostSummary,
  overrides: Partial<AdminPostDetail> = {},
): AdminPostDetail {
  return {
    ...post,
    cover_alt: null,
    blocks: [],
    created_at: "2026-07-01T12:00:00Z",
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/blog"]}>
      <AdminBlogList />
    </MemoryRouter>,
  );
}

function rowOf(title: string): HTMLElement {
  const row = screen.getByText(title).closest("li");
  if (!row) throw new Error(`No row found for "${title}".`);
  return row;
}

function rowTitles(): string[] {
  return screen
    .getAllByRole("listitem")
    .map(
      (item) =>
        within(item).getByRole("heading", { level: 2 }).textContent ?? "",
    );
}

beforeEach(() => {
  vi.clearAllMocks();
  listAdminPostsMock.mockResolvedValue(allPosts);
  reorderAdminPostsMock.mockImplementation(async (ids) =>
    ids.map((id, index) => {
      const post = allPosts.find((item) => item.id === id);
      if (!post) throw new Error(`Unknown post id ${id}`);
      return { ...post, position: index + 1 };
    }),
  );
  updateAdminPostMock.mockImplementation(async (id, payload) => {
    const post = allPosts.find((item) => item.id === id);
    if (!post) throw new Error(`Unknown post id ${id}`);
    return detailOf({
      ...post,
      is_featured: payload.is_featured ?? post.is_featured,
    });
  });
  deleteAdminPostMock.mockResolvedValue(undefined);
});

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

describe("/admin/blog", () => {
  it("renders every post in server order with status, cover, date, featured control and links", async () => {
    renderPage();

    expect(await screen.findByText("The Art of Pour Over")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Blog" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New post" })).toHaveAttribute(
      "href",
      "/admin/blog/new",
    );
    expect(listAdminPostsMock).toHaveBeenCalledTimes(1);
    expect(listAdminPostsMock.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
    expect(rowTitles()).toEqual([
      "The Art of Pour Over",
      "Roastery Notes",
      "Cold Brew Notes",
    ]);

    const pourRow = rowOf("The Art of Pour Over");
    expect(within(pourRow).getByText("Published")).toBeInTheDocument();
    expect(within(pourRow).getByText("July 6, 2026")).toBeInTheDocument();
    const cover = within(pourRow).getByRole("img", {
      name: "Pour-over coffee on a wooden table",
    });
    expect(cover).toHaveAttribute(
      "src",
      "http://api.test/storage/posts/media/pour-over/sm.webp",
    );
    expect(
      within(pourRow).getByRole("button", {
        name: "Feature The Art of Pour Over",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(pourRow).getByRole("button", {
        name: "Move up The Art of Pour Over",
      }),
    ).toBeDisabled();
    expect(
      within(pourRow).getByRole("button", {
        name: "Move down The Art of Pour Over",
      }),
    ).toBeEnabled();
    expect(within(pourRow).getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      "/admin/blog/11/edit",
    );
    expect(
      within(pourRow).getByRole("button", { name: "Delete" }),
    ).toBeEnabled();

    const scheduledRow = rowOf("Roastery Notes");
    expect(within(scheduledRow).getByText("Scheduled")).toBeInTheDocument();
    expect(
      within(scheduledRow).getByText("August 1, 2026"),
    ).toBeInTheDocument();
    expect(within(scheduledRow).queryByRole("img")).not.toBeInTheDocument();
    expect(scheduledRow.querySelector(".image-placeholder")).not.toBeNull();
    expect(
      within(scheduledRow).getByRole("button", {
        name: "Feature Roastery Notes",
      }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      within(scheduledRow).getByRole("button", {
        name: "Move up Roastery Notes",
      }),
    ).toBeEnabled();
    expect(
      within(scheduledRow).getByRole("button", {
        name: "Move down Roastery Notes",
      }),
    ).toBeEnabled();
    expect(
      within(scheduledRow).getByRole("link", { name: "Edit" }),
    ).toHaveAttribute("href", "/admin/blog/12/edit");

    const draftRow = rowOf("Cold Brew Notes");
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(draftRow).getByText("—")).toBeInTheDocument();
    expect(within(draftRow).queryByRole("time")).not.toBeInTheDocument();
    expect(
      within(draftRow).getByRole("img", { name: "Cold Brew Notes cover" }),
    ).toBeInTheDocument();
    expect(
      within(draftRow).getByRole("button", {
        name: "Move down Cold Brew Notes",
      }),
    ).toBeDisabled();
    expect(
      within(draftRow).getByRole("button", { name: "Move up Cold Brew Notes" }),
    ).toBeEnabled();
    expect(
      within(draftRow).getByRole("link", { name: "Edit" }),
    ).toHaveAttribute("href", "/admin/blog/13/edit");
    expect(document.title).toBe("Blog admin — Paradise Roasters");

    const adminNav = screen.getByRole("navigation", {
      name: "Admin sections",
    });
    expect(
      within(adminNav).getByRole("link", { name: "Products" }),
    ).toHaveAttribute("href", "/admin/products");
    expect(within(adminNav).getByRole("link", { name: "Blog" })).toHaveAttribute(
      "href",
      "/admin/blog",
    );
    expect(
      within(adminNav).getByRole("link", { name: "Blog" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("reserves the layout with a skeleton while loading and aborts on unmount", () => {
    listAdminPostsMock.mockImplementation(
      () => new Promise<AdminPostSummary[]>(() => {}),
    );
    const { unmount } = renderPage();

    expect(
      screen.getByRole("status", { name: "Loading posts" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Blog" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    const signal = listAdminPostsMock.mock.calls[0]?.[0];
    expect(signal).toBeInstanceOf(AbortSignal);
    if (!signal) throw new Error("Expected listAdminPosts to get a signal.");
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("shows an error with Try again that reloads the list", async () => {
    listAdminPostsMock
      .mockRejectedValueOnce(new Error("Server down"))
      .mockResolvedValueOnce([pourOver]);
    renderPage();
    const user = userEvent.setup();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load the posts. Please try again.",
    );
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("The Art of Pour Over")).toBeInTheDocument();
    expect(listAdminPostsMock).toHaveBeenCalledTimes(2);
  });

  it("shows the empty state with a New post action", async () => {
    listAdminPostsMock.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No posts yet — write the first one."),
    ).toBeInTheDocument();
    const newPostLinks = screen.getAllByRole("link", { name: "New post" });
    expect(newPostLinks).toHaveLength(2);
    for (const link of newPostLinks) {
      expect(link).toHaveAttribute("href", "/admin/blog/new");
    }
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("moves a post down optimistically, disables controls while saving and announces the result", async () => {
    let resolveReorder: (value: AdminPostSummary[]) => void = () => {};
    reorderAdminPostsMock.mockReturnValueOnce(
      new Promise<AdminPostSummary[]>((resolve) => {
        resolveReorder = resolve;
      }),
    );
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");

    await user.click(
      screen.getByRole("button", { name: "Move down The Art of Pour Over" }),
    );

    expect(reorderAdminPostsMock).toHaveBeenCalledWith([12, 11, 13]);
    expect(reorderAdminPostsMock).toHaveBeenCalledTimes(1);
    expect(rowTitles()).toEqual([
      "Roastery Notes",
      "The Art of Pour Over",
      "Cold Brew Notes",
    ]);
    expect(
      screen.getByRole("button", { name: "Move down Roastery Notes" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Feature Roastery Notes" }),
    ).toBeDisabled();
    expect(
      within(rowOf("Roastery Notes")).getByRole("button", { name: "Delete" }),
    ).toBeDisabled();

    // A second reorder while saving is ignored.
    fireEvent.click(
      screen.getByRole("button", { name: "Move down Roastery Notes" }),
    );
    expect(reorderAdminPostsMock).toHaveBeenCalledTimes(1);

    resolveReorder([
      { ...roastery, position: 1 },
      { ...pourOver, position: 2 },
      { ...coldBrew, position: 3 },
    ]);

    expect(await screen.findByRole("status")).toHaveTextContent("Order saved.");
    expect(rowTitles()).toEqual([
      "Roastery Notes",
      "The Art of Pour Over",
      "Cold Brew Notes",
    ]);
    expect(
      screen.getByRole("button", { name: "Move down Roastery Notes" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Feature Roastery Notes" }),
    ).toBeEnabled();
  });

  it("moves a post up and announces the saved order", async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");

    await user.click(
      screen.getByRole("button", { name: "Move up Roastery Notes" }),
    );

    expect(reorderAdminPostsMock).toHaveBeenCalledWith([12, 11, 13]);
    expect(await screen.findByRole("status")).toHaveTextContent("Order saved.");
    expect(rowTitles()).toEqual([
      "Roastery Notes",
      "The Art of Pour Over",
      "Cold Brew Notes",
    ]);
  });

  it("restores the previous order and shows an alert when saving the order fails", async () => {
    reorderAdminPostsMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");

    await user.click(
      screen.getByRole("button", { name: "Move down The Art of Pour Over" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't save the new order. Please try again.",
    );
    expect(rowTitles()).toEqual([
      "The Art of Pour Over",
      "Roastery Notes",
      "Cold Brew Notes",
    ]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Move down The Art of Pour Over" }),
    ).toBeEnabled();
  });

  it("reorders posts by dragging a row onto another row", async () => {
    renderPage();
    await screen.findByText("The Art of Pour Over");
    const rows = screen.getAllByRole("listitem");

    fireEvent.dragStart(rows[0]);
    fireEvent.dragOver(rows[2]);
    expect(rows[2]).toHaveClass("admin-post--drag-over");

    fireEvent.drop(rows[2]);

    expect(reorderAdminPostsMock).toHaveBeenCalledWith([12, 13, 11]);
    await waitFor(() =>
      expect(rowTitles()).toEqual([
        "Roastery Notes",
        "Cold Brew Notes",
        "The Art of Pour Over",
      ]),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Order saved.");
  });

  it("ignores a drop onto the dragged row itself", async () => {
    renderPage();
    await screen.findByText("The Art of Pour Over");
    const rows = screen.getAllByRole("listitem");

    fireEvent.dragStart(rows[1]);
    fireEvent.dragOver(rows[1]);
    fireEvent.drop(rows[1]);

    expect(reorderAdminPostsMock).not.toHaveBeenCalled();
    expect(rowTitles()).toEqual([
      "The Art of Pour Over",
      "Roastery Notes",
      "Cold Brew Notes",
    ]);
  });

  it("toggles featured optimistically through updateAdminPost", async () => {
    let resolveUpdate: (value: AdminPostDetail) => void = () => {};
    updateAdminPostMock.mockReturnValueOnce(
      new Promise<AdminPostDetail>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Roastery Notes");

    const toggle = screen.getByRole("button", {
      name: "Feature Roastery Notes",
    });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);

    expect(updateAdminPostMock).toHaveBeenCalledWith(12, {
      is_featured: true,
    });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toBeDisabled();

    resolveUpdate(detailOf({ ...roastery, is_featured: true }));

    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("rolls back the featured toggle and shows an alert when the update fails", async () => {
    updateAdminPostMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");

    const toggle = screen.getByRole("button", {
      name: "Feature The Art of Pour Over",
    });
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    await user.click(toggle);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't update the featured post. Please try again.",
    );
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(updateAdminPostMock).toHaveBeenCalledWith(11, {
      is_featured: false,
    });
  });

  it("asks for confirmation inside the row, cancel keeps the post and confirm deletes it", async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");
    const row = rowOf("The Art of Pour Over");

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    expect(deleteAdminPostMock).not.toHaveBeenCalled();
    expect(
      within(row).getByRole("button", { name: "Confirm delete" }),
    ).toBeEnabled();
    expect(
      within(row).queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(deleteAdminPostMock).not.toHaveBeenCalled();
    expect(
      within(row).getByRole("button", { name: "Delete" }),
    ).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    await user.click(
      within(row).getByRole("button", { name: "Confirm delete" }),
    );

    expect(deleteAdminPostMock).toHaveBeenCalledWith(11);
    await waitFor(() =>
      expect(
        screen.queryByText("The Art of Pour Over"),
      ).not.toBeInTheDocument(),
    );
    expect(rowTitles()).toEqual(["Roastery Notes", "Cold Brew Notes"]);
  });

  it("keeps the row and shows an alert when deleting fails", async () => {
    deleteAdminPostMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("The Art of Pour Over");
    const row = rowOf("The Art of Pour Over");

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    await user.click(
      within(row).getByRole("button", { name: "Confirm delete" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't delete the post. Please try again.",
    );
    expect(screen.getByText("The Art of Pour Over")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Delete" })).toBeEnabled();
    expect(rowTitles()).toEqual([
      "The Art of Pour Over",
      "Roastery Notes",
      "Cold Brew Notes",
    ]);
  });

  it("sets the tab title while mounted and restores the previous one on unmount", async () => {
    document.title = "Previous tab";
    const { unmount } = renderPage();

    expect(document.title).toBe("Blog admin — Paradise Roasters");
    await screen.findByText("The Art of Pour Over");
    unmount();
    expect(document.title).toBe("Previous tab");
  });
});
