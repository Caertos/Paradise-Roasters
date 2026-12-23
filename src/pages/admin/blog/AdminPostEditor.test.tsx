import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../lib/api";
import {
  createAdminPost,
  getAdminPost,
  updateAdminPost,
  uploadBlogMedia,
  type AdminPostDetail,
  type UploadedBlogMedia,
} from "../../../lib/blogAdminApi";
import type { BlogImage } from "../../../lib/blogApi";
import AdminPostEditor from "./AdminPostEditor";

vi.mock("../../../lib/blogAdminApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/blogAdminApi")>();
  return {
    ...actual,
    getAdminPost: vi.fn(),
    createAdminPost: vi.fn(),
    updateAdminPost: vi.fn(),
    uploadBlogMedia: vi.fn(),
  };
});

const getAdminPostMock = vi.mocked(getAdminPost);
const createAdminPostMock = vi.mocked(createAdminPost);
const updateAdminPostMock = vi.mocked(updateAdminPost);
const uploadBlogMediaMock = vi.mocked(uploadBlogMedia);

const image: BlogImage = {
  urls: {
    sm: "http://api.test/storage/posts/media/abc/sm.webp",
    md: "http://api.test/storage/posts/media/abc/md.webp",
    lg: "http://api.test/storage/posts/media/abc/lg.webp",
  },
  width: 1600,
  height: 900,
};

const inlineImage: BlogImage = {
  urls: {
    sm: "http://api.test/storage/posts/media/inline/sm.webp",
    md: "http://api.test/storage/posts/media/inline/md.webp",
    lg: "http://api.test/storage/posts/media/inline/lg.webp",
  },
  width: 1200,
  height: 800,
};

const detail: AdminPostDetail = {
  id: 7,
  slug: "the-art-of-pour-over",
  title: "The Art of Pour Over",
  excerpt: "A short summary.",
  status: "published",
  published_at: "2026-07-06T12:00:00Z",
  is_featured: true,
  position: 1,
  cover_media_id: 12,
  cover: image,
  cover_alt: "Pour-over cover",
  updated_at: "2026-07-06T12:00:00Z",
  created_at: "2026-07-01T12:00:00Z",
  blocks: [
    { type: "heading", level: 2, text: "Intro" },
    { type: "paragraph", html: "A <strong>rich</strong> paragraph." },
    { type: "list", ordered: false, items: ["One", "Two"] },
    { type: "quote", text: "A quote", attribution: "Ada" },
    {
      type: "image",
      media_id: 33,
      alt: "Beans",
      caption: "Fresh",
      media: inlineImage,
    },
    { type: "divider" },
  ],
};

const uploaded: UploadedBlogMedia = {
  id: 44,
  urls: image.urls,
  width: 1200,
  height: 800,
  original_name: "cover.jpg",
};

function localInputValue(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderEditor(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/blog/new" element={<AdminPostEditor />} />
        <Route
          path="/admin/blog/:id/edit"
          element={
            <>
              <AdminPostEditor />
              <LocationProbe />
            </>
          }
        />
        <Route path="/admin/blog" element={<div>Blog admin list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function blockList(): HTMLElement {
  return screen.getByRole("list", { name: "Content blocks" });
}

function blockItems(): HTMLElement[] {
  return Array.from(blockList().children) as HTMLElement[];
}

function paragraphEditor(container: ParentNode = document): HTMLElement {
  return within(container as HTMLElement).getByRole("textbox", {
    name: /Paragraph text/,
  });
}

function setParagraphText(text: string, container: ParentNode = document) {
  const editor = paragraphEditor(container);
  editor.textContent = text;
  fireEvent.input(editor);
}

async function fillRequiredFields(
  user: ReturnType<typeof userEvent.setup>,
  options: { title?: string; excerpt?: string; body?: string } = {},
) {
  await user.type(screen.getByLabelText("Title"), options.title ?? "My post");
  await user.type(
    screen.getByLabelText("Excerpt"),
    options.excerpt ?? "A short summary.",
  );
  setParagraphText(options.body ?? "Hello world");
}

function slotElement(index: number): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-slot-index="${index}"]`,
  );
  if (!element) throw new Error(`Missing insertion slot ${index}.`);
  return element;
}

function makeDataTransfer(
  options: { files?: File[]; types?: string[] } = {},
): DataTransfer {
  const files = options.files ?? [];
  const types = options.types ?? (files.length > 0 ? ["Files"] : []);
  const store = new Map<string, string>();
  const transfer = {
    types,
    files,
    items: files.map((file) => ({
      kind: "file",
      type: file.type,
      getAsFile: () => file,
    })),
    setData: (type: string, value: string) => {
      store.set(type, value);
    },
    getData: (type: string) => store.get(type) ?? "",
    clearData: () => {
      store.clear();
    },
    effectAllowed: "none",
    dropEffect: "none",
  };
  return transfer as unknown as DataTransfer;
}

function uploadedMediaFor(id: number, name: string): UploadedBlogMedia {
  return {
    id,
    urls: {
      sm: `http://api.test/storage/posts/media/drop${id}/sm.webp`,
      md: `http://api.test/storage/posts/media/drop${id}/md.webp`,
      lg: `http://api.test/storage/posts/media/drop${id}/lg.webp`,
    },
    width: 1200,
    height: 800,
    original_name: name,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AdminPostEditor — new post", () => {
  it("renders the shared admin navigation with Blog marked current", () => {
    const { unmount } = renderEditor("/admin/blog/new");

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
    unmount();
  });

  it("renders the blank form with one paragraph block and sets the tab title", () => {
    document.title = "Previous tab";
    const { unmount } = renderEditor("/admin/blog/new");

    expect(
      screen.getByRole("heading", { level: 1, name: "New post" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("New post — Blog admin — Paradise Roasters");
    expect(screen.getByLabelText("Title")).toHaveValue("");
    expect(screen.getByLabelText("Slug")).toHaveValue("");
    expect(
      screen.getByText("Leave empty to generate it from the title."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Excerpt")).toHaveValue("");
    expect(screen.getByLabelText("Excerpt")).toHaveAttribute(
      "maxlength",
      "300",
    );
    expect(screen.getByText("0/300")).toBeInTheDocument();
    expect(screen.getByLabelText("Featured")).not.toBeChecked();
    expect(screen.getByLabelText("Publish date")).toHaveValue("");
    expect(blockItems()).toHaveLength(1);
    expect(paragraphEditor()).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View post" }),
    ).not.toBeInTheDocument();

    unmount();
    expect(document.title).toBe("Previous tab");
  });

  it("creates a post with the expected payload, navigates to the edit URL and announces the save", async () => {
    const created: AdminPostDetail = {
      ...detail,
      id: 42,
      slug: "the-art-of-pour-over",
      title: "The Art of Pour Over",
      excerpt: "A short summary.",
      status: "draft",
      published_at: null,
      is_featured: false,
      cover_media_id: null,
      cover: null,
      cover_alt: null,
      blocks: [{ type: "paragraph", html: "Hello world" }],
    };
    createAdminPostMock.mockResolvedValueOnce(created);
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Title"), "The Art of Pour Over");
    await user.type(screen.getByLabelText("Excerpt"), "Hi");
    expect(screen.getByText("2/300")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Excerpt"));
    await user.type(screen.getByLabelText("Excerpt"), "A short summary.");
    setParagraphText("Hello world");
    await user.click(screen.getByLabelText("Featured"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminPostMock).toHaveBeenCalledTimes(1);
    const payload = createAdminPostMock.mock.calls[0][0];
    expect(payload).toEqual({
      title: "The Art of Pour Over",
      excerpt: "A short summary.",
      published_at: null,
      is_featured: true,
      cover_media_id: null,
      cover_alt: null,
      blocks: [{ type: "paragraph", html: "Hello world" }],
    });
    expect(payload).not.toHaveProperty("slug");

    expect(await screen.findByTestId("location")).toHaveTextContent(
      "/admin/blog/42/edit",
    );
    expect(await screen.findByText("Post saved.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Post saved.");
    expect(screen.getByLabelText("Title")).toHaveValue("The Art of Pour Over");
    expect(screen.getByLabelText("Slug")).toHaveValue("the-art-of-pour-over");
    expect(document.title).toBe("Edit post — Blog admin — Paradise Roasters");
    expect(getAdminPostMock).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /Back to Blog/ })).toHaveAttribute(
      "href",
      "/admin/blog",
    );
  });

  it("prevents a double submit while creating", async () => {
    createAdminPostMock.mockImplementation(
      () => new Promise<AdminPostDetail>(() => {}),
    );
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await fillRequiredFields(user);

    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    fireEvent.click(save);

    expect(createAdminPostMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled();
  });

  it("shows 422 field and block errors inline and keeps the edited content", async () => {
    createAdminPostMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        title: ["The title field is required."],
        slug: ["The slug has already been taken."],
        "blocks.0.alt": ["The image alt text is required."],
        cover_alt: ["The cover alt text is required."],
      }),
    );
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await fillRequiredFields(user, {
      title: "Keep this title",
      excerpt: "Keep this excerpt",
      body: "Keep this body",
    });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const title = screen.getByLabelText("Title");
    expect(title).toHaveValue("Keep this title");
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(title).toHaveAccessibleDescription("The title field is required.");
    expect(
      await screen.findByText("The title field is required."),
    ).toBeVisible();

    const slug = screen.getByLabelText("Slug");
    expect(slug).toHaveAttribute("aria-invalid", "true");
    expect(slug).toHaveAccessibleDescription(
      "The slug has already been taken.",
    );

    const coverAlt = screen.getByLabelText("Cover alt text");
    expect(coverAlt).toHaveAttribute("aria-invalid", "true");
    expect(coverAlt).toHaveAccessibleDescription(
      "The cover alt text is required.",
    );

    const firstBlock = blockItems()[0];
    expect(within(firstBlock).getByRole("alert")).toHaveTextContent(
      "The image alt text is required.",
    );

    expect(screen.getByLabelText("Excerpt")).toHaveValue("Keep this excerpt");
    expect(paragraphEditor()).toHaveTextContent("Keep this body");
  });

  it("uploads a cover image, previews it and sends cover_media_id and cover_alt", async () => {
    uploadBlogMediaMock.mockResolvedValueOnce(uploaded);
    createAdminPostMock.mockResolvedValueOnce({
      ...detail,
      id: 42,
      status: "draft",
      published_at: null,
      is_featured: false,
      blocks: [{ type: "paragraph", html: "Hello world" }],
    });
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();

    const input = screen.getByLabelText("Upload cover");
    expect(input).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    const file = new File(["jpeg-bytes"], "cover.jpg", {
      type: "image/jpeg",
    });
    await user.upload(input, file);

    expect(uploadBlogMediaMock).toHaveBeenCalledWith(file);
    const preview = await screen.findByRole("img", {
      name: "Cover preview",
    });
    expect(preview).toHaveAttribute("src", uploaded.urls.md);

    await user.type(screen.getByLabelText("Cover alt text"), "Roasted beans");
    expect(screen.getByRole("img", { name: "Roasted beans" })).toHaveAttribute(
      "src",
      uploaded.urls.md,
    );
    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Save" }));

    const payload = createAdminPostMock.mock.calls[0][0];
    expect(payload.cover_media_id).toBe(44);
    expect(payload.cover_alt).toBe("Roasted beans");
  });

  it("removes the cover and clears cover_media_id and cover_alt", async () => {
    uploadBlogMediaMock.mockResolvedValueOnce(uploaded);
    createAdminPostMock.mockResolvedValueOnce({
      ...detail,
      id: 42,
      status: "draft",
      published_at: null,
      cover_media_id: null,
      cover: null,
      cover_alt: null,
      blocks: [{ type: "paragraph", html: "Hello world" }],
    });
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();

    await user.upload(
      screen.getByLabelText("Upload cover"),
      new File(["jpeg-bytes"], "cover.jpg", { type: "image/jpeg" }),
    );
    await user.type(screen.getByLabelText("Cover alt text"), "Temp alt");
    await screen.findByRole("img", { name: "Temp alt" });
    await user.click(screen.getByRole("button", { name: "Remove cover" }));

    expect(
      screen.queryByRole("img", { name: "Temp alt" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Cover alt text")).toHaveValue("");
    expect(screen.getByLabelText("Upload cover")).toBeInTheDocument();

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Save" }));

    const payload = createAdminPostMock.mock.calls[0][0];
    expect(payload.cover_media_id).toBeNull();
    expect(payload.cover_alt).toBeNull();
  });

  it("shows an alert without breaking the form when the cover upload fails", async () => {
    const message = "The file field must be a file of type: jpeg, png, webp.";
    uploadBlogMediaMock.mockRejectedValueOnce(
      new ApiError(422, message, { file: [message] }),
    );
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await user.upload(
      screen.getByLabelText("Upload cover"),
      new File(["not-an-image"], "fake.jpg", { type: "image/jpeg" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toBeEnabled();
    await fillRequiredFields(user);
    expect(
      screen.getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("Hello world");
  });

  it("requires cover alt text when a cover is set", async () => {
    uploadBlogMediaMock.mockResolvedValueOnce(uploaded);
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await user.upload(
      screen.getByLabelText("Upload cover"),
      new File(["jpeg-bytes"], "cover.jpg", { type: "image/jpeg" }),
    );
    await screen.findByRole("img", { name: "Cover preview" });
    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminPostMock).not.toHaveBeenCalled();
    expect(screen.getByText("Cover alt text is required.")).toBeInTheDocument();
    const coverAlt = screen.getByLabelText("Cover alt text");
    expect(coverAlt).toHaveAttribute("aria-invalid", "true");
  });

  it("uploads an image block from the Add block picker and adds it at the end", async () => {
    uploadBlogMediaMock.mockResolvedValueOnce({
      ...uploaded,
      id: 55,
      urls: inlineImage.urls,
    });
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await fillRequiredFields(user);

    await user.selectOptions(screen.getByLabelText("Block type"), "image");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    const file = new File(["png-bytes"], "bag.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Upload image file"), file);

    expect(uploadBlogMediaMock).toHaveBeenCalledWith(file);
    const preview = await screen.findByRole("img", { name: "Image preview" });
    expect(preview).toHaveAttribute("src", inlineImage.urls.md);
    expect(blockItems()).toHaveLength(2);
    expect(within(blockItems()[1]).getByText("Image")).toBeInTheDocument();
  });

  it("adds a heading and moves it above the paragraph; the payload reflects the order", async () => {
    createAdminPostMock.mockResolvedValueOnce({
      ...detail,
      id: 42,
      status: "draft",
      published_at: null,
      blocks: [],
    });
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await fillRequiredFields(user, { body: "First" });

    await user.selectOptions(screen.getByLabelText("Block type"), "heading2");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    const headingBlock = blockItems()[1];
    await user.type(
      within(headingBlock).getByLabelText("Heading text"),
      "Second",
    );

    await user.click(
      within(blockItems()[1]).getByRole("button", { name: /Move up/ }),
    );

    const reordered = blockItems();
    expect(within(reordered[0]).getByText("Heading 2")).toBeInTheDocument();
    expect(within(reordered[0]).getByLabelText("Heading text")).toHaveValue(
      "Second",
    );

    await user.click(screen.getByRole("button", { name: "Save" }));
    const payload = createAdminPostMock.mock.calls[0][0];
    expect(payload.blocks).toEqual([
      { type: "heading", level: 2, text: "Second" },
      { type: "paragraph", html: "First" },
    ]);
  });
});

describe("AdminPostEditor — editing an existing post", () => {
  it("shows a loading skeleton while fetching and aborts on unmount", () => {
    getAdminPostMock.mockImplementation(
      () => new Promise<AdminPostDetail>(() => {}),
    );
    const { unmount } = renderEditor("/admin/blog/7/edit");

    expect(
      screen.getByRole("status", { name: "Loading post" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit post" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Edit post — Blog admin — Paradise Roasters");
    expect(getAdminPostMock).toHaveBeenCalledTimes(1);
    const [id, signal] = getAdminPostMock.mock.calls[0];
    expect(id).toBe(7);
    expect(signal).toBeInstanceOf(AbortSignal);
    if (!signal) throw new Error("Expected getAdminPost to get a signal.");
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("loads and fills the metadata, cover, datetime and blocks", async () => {
    getAdminPostMock.mockResolvedValueOnce(detail);
    renderEditor("/admin/blog/7/edit");

    expect(await screen.findByLabelText("Title")).toHaveValue(
      "The Art of Pour Over",
    );
    expect(screen.getByLabelText("Slug")).toHaveValue("the-art-of-pour-over");
    expect(screen.getByLabelText("Excerpt")).toHaveValue("A short summary.");
    expect(screen.getByLabelText("Featured")).toBeChecked();
    expect(screen.getByLabelText("Cover alt text")).toHaveValue(
      "Pour-over cover",
    );
    expect(screen.getByLabelText("Publish date")).toHaveValue(
      localInputValue("2026-07-06T12:00:00Z"),
    );

    const coverPreview = screen.getByRole("img", {
      name: "Pour-over cover",
    });
    expect(coverPreview).toHaveAttribute("src", image.urls.md);

    expect(blockItems()).toHaveLength(6);
    expect(within(blockItems()[0]).getByLabelText("Heading text")).toHaveValue(
      "Intro",
    );
    const paragraph = within(blockItems()[1]).getByRole("textbox", {
      name: /Paragraph text/,
    });
    await waitFor(() =>
      expect(paragraph).toHaveTextContent("A rich paragraph."),
    );
    expect(within(blockItems()[2]).getByLabelText("List item 1")).toHaveValue(
      "One",
    );
    expect(within(blockItems()[4]).getByRole("img")).toHaveAttribute(
      "src",
      inlineImage.urls.md,
    );
    expect(within(blockItems()[4]).getByLabelText("Alt text")).toHaveValue(
      "Beans",
    );
    expect(within(blockItems()[4]).getByLabelText("Caption")).toHaveValue(
      "Fresh",
    );

    const viewPost = screen.getByRole("link", { name: "View post" });
    expect(viewPost).toHaveAttribute("href", "/blogs/the-art-of-pour-over");
    expect(viewPost).toHaveAttribute("target", "_blank");
    expect(viewPost).toHaveAttribute("rel", "noopener noreferrer");
    expect(document.title).toBe("Edit post — Blog admin — Paradise Roasters");
  });

  it("updates the post with the current form values, converting the publish date to ISO UTC", async () => {
    getAdminPostMock.mockResolvedValueOnce(detail);
    updateAdminPostMock.mockImplementation(
      async (_id, payload): Promise<AdminPostDetail> => ({
        ...detail,
        title: payload.title ?? detail.title,
        blocks: detail.blocks,
      }),
    );
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    const title = await screen.findByLabelText("Title");

    await user.clear(title);
    await user.type(title, "Updated title");
    fireEvent.change(screen.getByLabelText("Publish date"), {
      target: { value: "2026-08-01T15:30" },
    });
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminPostMock).toHaveBeenCalledTimes(1);
    const [id, payload] = updateAdminPostMock.mock.calls[0];
    expect(id).toBe(7);
    expect(payload).toEqual({
      title: "Updated title",
      slug: "the-art-of-pour-over",
      excerpt: "A short summary.",
      published_at: new Date(2026, 7, 1, 15, 30).toISOString(),
      is_featured: true,
      cover_media_id: 12,
      cover_alt: "Pour-over cover",
      blocks: [
        { type: "heading", level: 2, text: "Intro" },
        { type: "paragraph", html: "A <strong>rich</strong> paragraph." },
        { type: "list", ordered: false, items: ["One", "Two"] },
        { type: "quote", text: "A quote", attribution: "Ada" },
        { type: "image", media_id: 33, alt: "Beans", caption: "Fresh" },
        { type: "divider" },
      ],
    });
    expect(payload.blocks?.[4]).not.toHaveProperty("media");
    expect(await screen.findByText("Post saved.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Post saved.");
  });

  it("publishes now with the current UTC timestamp and shows View post once published", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-01T10:00:00.000Z"));
    const draft: AdminPostDetail = {
      ...detail,
      status: "draft",
      published_at: null,
    };
    getAdminPostMock.mockResolvedValueOnce(draft);
    updateAdminPostMock.mockImplementation(
      async (_id, payload): Promise<AdminPostDetail> => ({
        ...draft,
        status: "published",
        published_at: payload.published_at ?? null,
      }),
    );
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    await screen.findByLabelText("Title");

    expect(
      screen.queryByRole("link", { name: "View post" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Publish now" }));

    expect(updateAdminPostMock).toHaveBeenCalledWith(7, {
      title: "The Art of Pour Over",
      slug: "the-art-of-pour-over",
      excerpt: "A short summary.",
      published_at: "2026-09-01T10:00:00.000Z",
      is_featured: true,
      cover_media_id: 12,
      cover_alt: "Pour-over cover",
      blocks: [
        { type: "heading", level: 2, text: "Intro" },
        { type: "paragraph", html: "A <strong>rich</strong> paragraph." },
        { type: "list", ordered: false, items: ["One", "Two"] },
        { type: "quote", text: "A quote", attribution: "Ada" },
        { type: "image", media_id: 33, alt: "Beans", caption: "Fresh" },
        { type: "divider" },
      ],
    });
    const viewPost = await screen.findByRole("link", { name: "View post" });
    expect(viewPost).toHaveAttribute("href", "/blogs/the-art-of-pour-over");
    expect(viewPost).toHaveAttribute("target", "_blank");
    expect(screen.getByLabelText("Publish date")).toHaveValue(
      localInputValue("2026-09-01T10:00:00.000Z"),
    );
    expect(await screen.findByText("Post saved.")).toBeInTheDocument();
  });

  it("shows a not-found state with a link back to the admin list on 404", async () => {
    getAdminPostMock.mockRejectedValueOnce(
      new ApiError(404, "Post not found."),
    );
    renderEditor("/admin/blog/999/edit");

    expect(await screen.findByText("Post not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Blog" })).toHaveAttribute(
      "href",
      "/admin/blog",
    );
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  });

  it("treats a non-numeric id as not found without calling the API", () => {
    renderEditor("/admin/blog/not-a-number/edit");

    expect(screen.getByText("Post not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Blog" })).toHaveAttribute(
      "href",
      "/admin/blog",
    );
    expect(getAdminPostMock).not.toHaveBeenCalled();
  });

  it("shows a load error with Try again that retries the request", async () => {
    getAdminPostMock
      .mockRejectedValueOnce(new Error("Server down"))
      .mockResolvedValueOnce(detail);
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load this post. Please try again.",
    );
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Title")).toHaveValue(
      "The Art of Pour Over",
    );
    expect(getAdminPostMock).toHaveBeenCalledTimes(2);
  });

  it("requires title and excerpt before saving", async () => {
    getAdminPostMock.mockResolvedValueOnce({
      ...detail,
      title: "",
      excerpt: "",
      cover_media_id: null,
      cover: null,
      cover_alt: null,
      blocks: [],
    });
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    await screen.findByLabelText("Title");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminPostMock).not.toHaveBeenCalled();
    expect(screen.getByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByText("Excerpt is required.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("shows block item validation errors from the server inside the block", async () => {
    getAdminPostMock.mockResolvedValueOnce(detail);
    updateAdminPostMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        "blocks.2.items.0": ["The item field is required."],
      }),
    );
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    await screen.findByLabelText("Title");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await within(blockItems()[2]).findByRole("alert")).toHaveTextContent(
      "The item field is required.",
    );
    expect(
      within(blockItems()[2]).getByLabelText("List item 1"),
    ).toHaveAttribute("aria-invalid", "true");
  });

  it("keeps the edited content and shows a general alert on network errors", async () => {
    getAdminPostMock.mockResolvedValueOnce(detail);
    updateAdminPostMock.mockRejectedValueOnce(new Error("Server down"));
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    const title = await screen.findByLabelText("Title");

    await user.clear(title);
    await user.type(title, "Don't lose me");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't save the post. Please try again.",
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Don't lose me");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("waits for saving to settle before showing the success status", async () => {
    getAdminPostMock.mockResolvedValueOnce(detail);
    let resolveUpdate: (value: AdminPostDetail) => void = () => {};
    updateAdminPostMock.mockReturnValueOnce(
      new Promise<AdminPostDetail>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    renderEditor("/admin/blog/7/edit");
    const user = userEvent.setup();
    await screen.findByLabelText("Title");

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled();

    resolveUpdate(detail);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Post saved.");
  });
});

describe("AdminPostEditor — dropping image files", () => {
  it("drops files between blocks, uploads them in order and saves the payload with the images in place", async () => {
    uploadBlogMediaMock.mockImplementation((file: File) =>
      Promise.resolve(
        uploadedMediaFor(file.name === "one.jpg" ? 71 : 72, file.name),
      ),
    );
    createAdminPostMock.mockResolvedValueOnce({
      ...detail,
      id: 42,
      status: "draft",
      published_at: null,
      is_featured: false,
      blocks: [],
    });
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Title"), "Dropped images");
    await user.type(screen.getByLabelText("Excerpt"), "A short summary.");
    setParagraphText("First", blockItems()[0]);
    await user.selectOptions(screen.getByLabelText("Block type"), "paragraph");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    expect(blockItems()).toHaveLength(2);
    setParagraphText("Second", blockItems()[1]);

    const first = new File(["one"], "one.jpg", { type: "image/jpeg" });
    const second = new File(["two"], "two.png", { type: "image/png" });
    const transfer = makeDataTransfer({ files: [first, second] });
    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    fireEvent.drop(slotElement(1), { dataTransfer: transfer });

    await waitFor(() => expect(blockItems()).toHaveLength(4));
    expect(uploadBlogMediaMock).toHaveBeenCalledTimes(2);
    expect(uploadBlogMediaMock).toHaveBeenNthCalledWith(1, first);
    expect(uploadBlogMediaMock).toHaveBeenNthCalledWith(2, second);

    expect(
      within(blockItems()[0]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("First");
    expect(
      within(blockItems()[3]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("Second");
    expect(
      within(blockItems()[1]).getByRole("img", { name: "Image preview" }),
    ).toHaveAttribute("src", uploadedMediaFor(71, "one.jpg").urls.md);
    expect(
      within(blockItems()[2]).getByRole("img", { name: "Image preview" }),
    ).toHaveAttribute("src", uploadedMediaFor(72, "two.png").urls.md);

    await user.type(
      within(blockItems()[1]).getByLabelText("Alt text"),
      "Dropped one",
    );
    await user.type(
      within(blockItems()[2]).getByLabelText("Alt text"),
      "Dropped two",
    );

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(createAdminPostMock).toHaveBeenCalledTimes(1);
    const payload = createAdminPostMock.mock.calls[0][0];
    expect(payload.blocks).toEqual([
      { type: "paragraph", html: "First" },
      { type: "image", media_id: 71, alt: "Dropped one", caption: null },
      { type: "image", media_id: 72, alt: "Dropped two", caption: null },
      { type: "paragraph", html: "Second" },
    ]);
  });

  it("keeps the form intact and shows the API message when a dropped upload fails", async () => {
    const message = "The file field must be a file of type: jpeg, png, webp.";
    uploadBlogMediaMock
      .mockResolvedValueOnce(uploadedMediaFor(81, "good.jpg"))
      .mockRejectedValueOnce(new ApiError(422, message, { file: [message] }));
    renderEditor("/admin/blog/new");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Title"), "Keep me");
    await user.type(screen.getByLabelText("Excerpt"), "Keep excerpt");
    setParagraphText("Keep body", blockItems()[0]);

    const good = new File(["good"], "good.jpg", { type: "image/jpeg" });
    const bad = new File(["bad"], "bad.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [good, bad] });
    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    fireEvent.drop(slotElement(1), { dataTransfer: transfer });

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(blockItems()).toHaveLength(1);
    expect(screen.getByLabelText("Title")).toHaveValue("Keep me");
    expect(screen.getByLabelText("Excerpt")).toHaveValue("Keep excerpt");
    expect(
      screen.getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("Keep body");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("prevents default browser file drops outside the canvas and removes the listeners on unmount", () => {
    const { unmount } = renderEditor("/admin/blog/new");
    const file = new File(["one"], "one.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [file] });

    const documentOver = createEvent.dragOver(document, {
      dataTransfer: transfer,
    });
    document.dispatchEvent(documentOver);
    expect(documentOver.defaultPrevented).toBe(true);

    const documentDrop = createEvent.drop(document, {
      dataTransfer: transfer,
    });
    document.dispatchEvent(documentDrop);
    expect(documentDrop.defaultPrevented).toBe(true);
    expect(uploadBlogMediaMock).not.toHaveBeenCalled();

    const textTransfer = makeDataTransfer({
      types: ["text/plain", "text/html"],
    });
    const textDrop = createEvent.drop(document, { dataTransfer: textTransfer });
    document.dispatchEvent(textDrop);
    expect(textDrop.defaultPrevented).toBe(false);

    const insideTransfer = makeDataTransfer({ files: [file] });
    const insideOver = createEvent.dragOver(slotElement(0), {
      dataTransfer: insideTransfer,
    });
    fireEvent(slotElement(0), insideOver);
    expect(insideOver.defaultPrevented).toBe(true);
    expect(uploadBlogMediaMock).not.toHaveBeenCalled();

    unmount();
    const afterDrop = createEvent.drop(document, { dataTransfer: transfer });
    document.dispatchEvent(afterDrop);
    expect(afterDrop.defaultPrevented).toBe(false);
  });
});
