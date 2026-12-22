import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../lib/api";
import {
  uploadBlogMedia,
  type UploadedBlogMedia,
} from "../../../lib/blogAdminApi";
import type { FieldErrors } from "../../../lib/api";
import BlockEditor from "./BlockEditor";
import type { EditorBlock } from "./adminPostModel";

vi.mock("../../../lib/blogAdminApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/blogAdminApi")>();
  return { ...actual, uploadBlogMedia: vi.fn() };
});

const uploadBlogMediaMock = vi.mocked(uploadBlogMedia);

const uploaded: UploadedBlogMedia = {
  id: 55,
  urls: {
    sm: "http://api.test/storage/posts/media/up/sm.webp",
    md: "http://api.test/storage/posts/media/up/md.webp",
    lg: "http://api.test/storage/posts/media/up/lg.webp",
  },
  width: 1200,
  height: 800,
  original_name: "bag.png",
};

interface HarnessProps {
  initial: EditorBlock[];
  errors?: FieldErrors;
}

function Harness({ initial, errors }: HarnessProps) {
  const [blocks, setBlocks] = useState<EditorBlock[]>(initial);
  return (
    <>
      <BlockEditor blocks={blocks} onChange={setBlocks} errors={errors} />
      <pre data-testid="state">{JSON.stringify(blocks)}</pre>
    </>
  );
}

function renderEditor(initial: EditorBlock[], errors?: FieldErrors) {
  return render(<Harness initial={initial} errors={errors} />);
}

function blockList(): HTMLElement {
  return screen.getByRole("list", { name: "Content blocks" });
}

function blockItems(): HTMLElement[] {
  return Array.from(blockList().children) as HTMLElement[];
}

function stateBlocks(): EditorBlock[] {
  return JSON.parse(
    screen.getByTestId("state").textContent ?? "[]",
  ) as EditorBlock[];
}

function paragraph(html = ""): EditorBlock {
  return { key: `p-${html || "empty"}`, type: "paragraph", html };
}

function selectAllContents(editor: HTMLElement) {
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  const selection = window.getSelection();
  if (!selection) throw new Error("No selection available.");
  selection.removeAllRanges();
  selection.addRange(range);
}

function installExecCommand(impl: (...args: unknown[]) => boolean) {
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: vi.fn(impl),
  });
  return vi.mocked(document.execCommand);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("BlockEditor — adding, moving and deleting blocks", () => {
  it("renders the empty state and adds every non-image block type", async () => {
    renderEditor([]);
    const user = userEvent.setup();

    expect(
      screen.getByText("No blocks yet. Add a block to start writing."),
    ).toBeInTheDocument();

    const select = screen.getByLabelText("Block type");
    const add = screen.getByRole("button", { name: "Add block" });

    await user.selectOptions(select, "heading2");
    await user.click(add);
    expect(blockItems()).toHaveLength(1);
    expect(within(blockItems()[0]).getByText("Heading 2")).toBeInTheDocument();
    expect(within(blockItems()[0]).getByLabelText("Level")).toHaveValue("2");

    await user.selectOptions(select, "heading3");
    await user.click(add);
    expect(within(blockItems()[1]).getByText("Heading 3")).toBeInTheDocument();
    expect(within(blockItems()[1]).getByLabelText("Level")).toHaveValue("3");

    await user.selectOptions(select, "paragraph");
    await user.click(add);
    expect(within(blockItems()[2]).getByText("Text")).toBeInTheDocument();
    expect(
      within(blockItems()[2]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toBeInTheDocument();

    await user.selectOptions(select, "list");
    await user.click(add);
    expect(within(blockItems()[3]).getByText("List")).toBeInTheDocument();
    expect(
      within(blockItems()[3]).getByLabelText("List item 1"),
    ).toBeInTheDocument();

    await user.selectOptions(select, "quote");
    await user.click(add);
    expect(within(blockItems()[4]).getByText("Quote")).toBeInTheDocument();
    expect(
      within(blockItems()[4]).getByLabelText("Quote text"),
    ).toBeInTheDocument();
    expect(
      within(blockItems()[4]).getByLabelText("Attribution"),
    ).toBeInTheDocument();

    await user.selectOptions(select, "divider");
    await user.click(add);
    expect(within(blockItems()[5]).getByText("Divider")).toBeInTheDocument();

    expect(blockItems()).toHaveLength(6);
  });

  it("moves blocks up and down, disables the extremes, deletes and keeps stable keys", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const header: EditorBlock = {
      key: "key-heading",
      type: "heading",
      level: 2,
      text: "First",
    };
    const first: EditorBlock = { key: "key-a", type: "paragraph", html: "A" };
    const second: EditorBlock = { key: "key-b", type: "paragraph", html: "B" };
    renderEditor([header, first, second]);
    const user = userEvent.setup();

    expect(
      within(blockItems()[0]).getByRole("button", { name: /Move up/ }),
    ).toBeDisabled();
    expect(
      within(blockItems()[2]).getByRole("button", { name: /Move down/ }),
    ).toBeDisabled();

    function describedOrder(): string[] {
      return blockItems().map((item) =>
        within(item).queryByLabelText("Heading text")
          ? `heading:${(within(item).getByLabelText("Heading text") as HTMLInputElement).value}`
          : `paragraph:${within(item).getByRole("textbox", { name: /Paragraph text/ }).textContent}`,
      );
    }

    await user.click(
      within(blockItems()[0]).getByRole("button", { name: /Move down/ }),
    );
    expect(describedOrder()).toEqual([
      "paragraph:A",
      "heading:First",
      "paragraph:B",
    ]);

    await user.click(
      within(blockItems()[2]).getByRole("button", { name: /Move up/ }),
    );
    expect(describedOrder()).toEqual([
      "paragraph:A",
      "paragraph:B",
      "heading:First",
    ]);

    await user.click(
      within(blockItems()[1]).getByRole("button", { name: /Delete/ }),
    );
    expect(blockItems()).toHaveLength(2);
    expect(stateBlocks().map((block) => block.key)).toEqual([
      "key-a",
      "key-heading",
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("shows server block errors inside the matching block", () => {
    const imageBlock: EditorBlock = {
      key: "key-image",
      type: "image",
      media_id: 55,
      alt: "",
      caption: "",
      media: {
        urls: uploaded.urls,
        width: uploaded.width,
        height: uploaded.height,
      },
    };
    renderEditor([paragraph("ok"), imageBlock], {
      "blocks.1.alt": ["The alt field is required."],
    });

    const error = within(blockItems()[1]).getByRole("alert");
    expect(error).toHaveTextContent("The alt field is required.");
    expect(within(blockItems()[1]).getByLabelText("Alt text")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(within(blockItems()[1]).getByLabelText("Alt text")).toHaveAttribute(
      "aria-describedby",
      error.id,
    );
  });
});

describe("BlockEditor — list editing", () => {
  it("toggles ordered, adds and removes items while keeping the remaining values", async () => {
    renderEditor([]);
    const user = userEvent.setup();
    const select = screen.getByLabelText("Block type");
    await user.selectOptions(select, "list");
    await user.click(screen.getByRole("button", { name: "Add block" }));

    const block = blockItems()[0];
    const ordered = within(block).getByLabelText("Ordered list");
    expect(ordered).not.toBeChecked();
    await user.click(ordered);
    expect(ordered).toBeChecked();
    expect(
      within(block).getByRole("button", { name: "Remove item 1" }),
    ).toBeDisabled();

    await user.click(within(block).getByRole("button", { name: "Add item" }));
    const itemTwo = within(block).getByLabelText("List item 2");
    await user.type(itemTwo, "Second");
    await user.click(
      within(block).getByRole("button", { name: "Remove item 1" }),
    );

    expect(
      within(block).queryByLabelText("List item 2"),
    ).not.toBeInTheDocument();
    expect(within(block).getByLabelText("List item 1")).toHaveValue("Second");
    const blocks = stateBlocks();
    expect(blocks[0]).toMatchObject({
      type: "list",
      ordered: true,
      items: [{ value: "Second" }],
    });
  });
});

describe("BlockEditor — image upload", () => {
  it("uploads a file picked for an image block, shows Uploading… and appends the block with a preview", async () => {
    let resolveUpload: (value: UploadedBlogMedia) => void = () => {};
    uploadBlogMediaMock.mockReturnValueOnce(
      new Promise<UploadedBlogMedia>((resolve) => {
        resolveUpload = resolve;
      }),
    );
    renderEditor([paragraph("Keep me")]);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText("Block type"), "image");
    await user.click(screen.getByRole("button", { name: "Add block" }));

    const fileInput = screen.getByLabelText("Upload image file");
    expect(fileInput).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp",
    );
    const file = new File(["png-bytes"], "bag.png", { type: "image/png" });
    await user.upload(fileInput, file);

    expect(uploadBlogMediaMock).toHaveBeenCalledWith(file);
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");
    expect(blockItems()).toHaveLength(1);

    resolveUpload(uploaded);

    const preview = await screen.findByRole("img", {
      name: "Image preview",
    });
    expect(preview).toHaveAttribute("src", uploaded.urls.md);
    expect(blockItems()).toHaveLength(2);
    expect(within(blockItems()[1]).getByText("Image")).toBeInTheDocument();

    await user.type(
      within(blockItems()[1]).getByLabelText("Alt text"),
      "Coffee bag",
    );
    expect(
      within(blockItems()[1]).getByRole("img", { name: "Coffee bag" }),
    ).toBeInTheDocument();
    await user.type(
      within(blockItems()[1]).getByLabelText("Caption"),
      "Freshly roasted",
    );
    expect(stateBlocks()[1]).toMatchObject({
      type: "image",
      media_id: 55,
      alt: "Coffee bag",
      caption: "Freshly roasted",
    });
  });

  it("shows the upload error and leaves existing blocks untouched on failure", async () => {
    const message = "The file field must be a file of type: jpeg, png, webp.";
    uploadBlogMediaMock.mockRejectedValueOnce(
      new ApiError(422, message, { file: [message] }),
    );
    renderEditor([paragraph("Keep me")]);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText("Block type"), "image");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    await user.upload(
      screen.getByLabelText("Upload image file"),
      new File(["not-an-image"], "fake.jpg", { type: "image/jpeg" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(blockItems()).toHaveLength(1);
    expect(
      within(blockItems()[0]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("Keep me");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("BlockEditor — rich paragraph", () => {
  it("runs Bold and Italic through execCommand and updates the block", () => {
    const execCommand = installExecCommand(() => true);
    renderEditor([paragraph("Hello world")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });
    expect(editor).toHaveTextContent("Hello world");

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(execCommand).toHaveBeenCalledWith("bold", false, undefined);

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Italic" }));
    expect(execCommand).toHaveBeenCalledWith("italic", false, undefined);
  });

  it("wraps the selection in code and can toggle it off", () => {
    installExecCommand(() => false);
    renderEditor([paragraph("Hello world")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(editor.querySelector("code")).not.toBeNull();
    expect(stateBlocks()[0]).toMatchObject({
      type: "paragraph",
      html: "<code>Hello world</code>",
    });

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(editor.querySelector("code")).toBeNull();
    expect(editor).toHaveTextContent("Hello world");
  });

  it("creates safe links and removes them", () => {
    installExecCommand(() => false);
    vi.spyOn(window, "prompt").mockReturnValue("https://example.com/guide");
    renderEditor([paragraph("Hello world")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(window.prompt).toHaveBeenCalledTimes(1);
    const anchor = editor.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor).toHaveAttribute("href", "https://example.com/guide");
    expect(stateBlocks()[0]).toMatchObject({
      type: "paragraph",
      html: '<a href="https://example.com/guide">Hello world</a>',
    });

    if (!anchor) throw new Error("Expected a link.");
    const linkRange = document.createRange();
    linkRange.selectNodeContents(anchor);
    const selection = window.getSelection();
    if (!selection) throw new Error("No selection available.");
    selection.removeAllRanges();
    selection.addRange(linkRange);
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));

    expect(editor.querySelector("a")).toBeNull();
    expect(editor).toHaveTextContent("Hello world");
  });

  it("rejects non-http link URLs", () => {
    installExecCommand(() => false);
    vi.spyOn(window, "prompt").mockReturnValue("javascript:alert(1)");
    renderEditor([paragraph("Hello")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    selectAllContents(editor);
    fireEvent.click(screen.getByRole("button", { name: "Link" }));

    expect(editor.querySelector("a")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter an http, https or mailto URL.",
    );
  });

  it("creates a new paragraph after the current one on Enter and focuses it", () => {
    renderEditor([paragraph("First")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    fireEvent.keyDown(editor, { key: "Enter" });

    expect(blockItems()).toHaveLength(2);
    const editors = screen.getAllByRole("textbox", {
      name: /Paragraph text/,
    });
    expect(editors).toHaveLength(2);
    expect(document.activeElement).toBe(editors[1]);
    expect(stateBlocks().map((block) => block.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
  });

  it("inserts a line break on Shift+Enter without adding a block", () => {
    const execCommand = installExecCommand(() => true);
    renderEditor([paragraph("First")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });

    expect(execCommand).toHaveBeenCalledWith(
      "insertLineBreak",
      false,
      undefined,
    );
    expect(blockItems()).toHaveLength(1);
  });

  it("pastes as plain text and never inserts pasted HTML", () => {
    installExecCommand(() => false);
    renderEditor([paragraph("First ")]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    if (!selection) throw new Error("No selection available.");
    selection.removeAllRanges();
    selection.addRange(range);

    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) =>
          type === "text/plain"
            ? "<b>bold</b>\nline"
            : "<img src=x onerror=alert(1)>",
      },
    });

    expect(editor.querySelector("b")).toBeNull();
    expect(editor.querySelector("img")).toBeNull();
    expect(editor.textContent).toContain("<b>bold</b>");
    expect(stateBlocks()[0]).toMatchObject({
      type: "paragraph",
      html: "First &lt;b&gt;bold&lt;/b&gt;<br>line",
    });
  });

  it("cleans disallowed markup from loaded HTML without injecting raw HTML", () => {
    renderEditor([
      paragraph(
        '<script>alert(1)</script><em>Hi</em> <a href="javascript:alert(1)">bad</a> <a href="https://ok.test" onclick="x()">ok</a>',
      ),
    ]);
    const editor = screen.getByRole("textbox", { name: /Paragraph text/ });

    expect(editor.querySelector("script")).toBeNull();
    expect(editor.querySelector("em")).toHaveTextContent("Hi");
    expect(editor.querySelector("a")).toHaveAttribute(
      "href",
      "https://ok.test",
    );
    expect(editor.querySelector("a")).not.toHaveAttribute("onclick");
    expect(editor.textContent).toContain("bad");
    expect(editor.textContent).toContain("ok");

    fireEvent.input(editor);
    expect(stateBlocks()[0]).toMatchObject({
      type: "paragraph",
      html: '<em>Hi</em> bad <a href="https://ok.test">ok</a>',
    });
  });
});

function slotElement(index: number): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-slot-index="${index}"]`,
  );
  if (!element) throw new Error(`Missing insertion slot ${index}.`);
  return element;
}

function dragHandle(index: number): HTMLElement {
  return within(blockItems()[index]).getByRole("button", {
    name: "Drag to reorder block",
  });
}

function canvas(): HTMLElement {
  const element = document.querySelector<HTMLElement>(".block-editor");
  if (!element) throw new Error("Missing block editor canvas.");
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

function uploadedMedia(id: number, name: string): UploadedBlogMedia {
  return {
    id,
    urls: {
      sm: `http://api.test/storage/posts/media/m${id}/sm.webp`,
      md: `http://api.test/storage/posts/media/m${id}/md.webp`,
      lg: `http://api.test/storage/posts/media/m${id}/lg.webp`,
    },
    width: 1200,
    height: 800,
    original_name: name,
  };
}

function makeRect(top: number, height: number): DOMRect {
  return {
    top,
    height,
    bottom: top + height,
    left: 0,
    right: 300,
    width: 300,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

describe("BlockEditor — drag to reorder blocks", () => {
  it("exposes a draggable handle on every block and keeps the Move buttons", () => {
    renderEditor([paragraph("First"), paragraph("Second")]);
    const handles = blockItems().map((item) =>
      within(item).getByRole("button", { name: "Drag to reorder block" }),
    );
    expect(handles).toHaveLength(2);
    for (const handle of handles) {
      expect(handle).toHaveAttribute("title", "Drag to reorder block");
      expect(handle).toHaveAttribute("draggable", "true");
      expect(handle).toHaveTextContent("⋮⋮");
    }
    expect(
      within(blockItems()[0]).getByRole("button", { name: /Move down/ }),
    ).toBeInTheDocument();
  });

  it("reorders a block by dragging its handle to an insertion slot and keeps stable keys", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const heading: EditorBlock = {
      key: "key-heading",
      type: "heading",
      level: 2,
      text: "First",
    };
    const first: EditorBlock = { key: "key-a", type: "paragraph", html: "A" };
    const second: EditorBlock = { key: "key-b", type: "paragraph", html: "B" };
    renderEditor([heading, first, second]);
    const transfer = makeDataTransfer();
    let storedData = "";
    (
      transfer as unknown as {
        setData: (type: string, value: string) => void;
      }
    ).setData = (type, value) => {
      storedData = `${type}:${value}`;
    };

    fireEvent.dragStart(dragHandle(0), { dataTransfer: transfer });
    expect(storedData).toBe("text/plain:key-heading");
    expect(transfer.effectAllowed).toBe("move");

    fireEvent.dragOver(slotElement(2), { dataTransfer: transfer });
    expect(slotElement(2)).toHaveClass("block-editor__slot--active");
    expect(slotElement(1)).not.toHaveClass("block-editor__slot--active");

    fireEvent.drop(slotElement(2), { dataTransfer: transfer });
    expect(stateBlocks().map((block) => block.key)).toEqual([
      "key-a",
      "key-heading",
      "key-b",
    ]);
    expect(slotElement(2)).not.toHaveClass("block-editor__slot--active");
    expect(within(blockItems()[1]).getByLabelText("Heading text")).toHaveValue(
      "First",
    );
    expect(
      within(blockItems()[0]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("A");
    expect(
      within(blockItems()[2]).getByRole("textbox", { name: /Paragraph text/ }),
    ).toHaveTextContent("B");
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("treats dropping in the same position or over itself as a no-op", () => {
    renderEditor([paragraph("First"), paragraph("Second")]);
    const transfer = makeDataTransfer();
    const before = stateBlocks();

    fireEvent.dragStart(dragHandle(0), { dataTransfer: transfer });
    fireEvent.dragOver(slotElement(0), { dataTransfer: transfer });
    fireEvent.drop(slotElement(0), { dataTransfer: transfer });
    expect(stateBlocks()).toEqual(before);

    fireEvent.dragStart(dragHandle(1), { dataTransfer: transfer });
    fireEvent.dragOver(slotElement(2), { dataTransfer: transfer });
    fireEvent.drop(slotElement(2), { dataTransfer: transfer });
    expect(stateBlocks()).toEqual(before);

    fireEvent.dragStart(dragHandle(0), { dataTransfer: transfer });
    fireEvent.dragOver(blockItems()[0], { dataTransfer: transfer });
    fireEvent.drop(blockItems()[0], { dataTransfer: transfer });
    expect(stateBlocks()).toEqual(before);
  });

  it("clears the drag state on dragEnd and dragLeave so later drops are ignored", () => {
    renderEditor([paragraph("First"), paragraph("Second")]);
    const transfer = makeDataTransfer();

    fireEvent.dragStart(dragHandle(0), { dataTransfer: transfer });
    fireEvent.dragOver(slotElement(2), { dataTransfer: transfer });
    expect(slotElement(2)).toHaveClass("block-editor__slot--active");
    expect(canvas()).toHaveClass("block-editor--dragging-block");

    fireEvent.dragLeave(canvas(), { relatedTarget: null });
    expect(slotElement(2)).not.toHaveClass("block-editor__slot--active");

    fireEvent.dragEnd(dragHandle(0));
    expect(canvas()).not.toHaveClass("block-editor--dragging-block");

    const before = stateBlocks();
    fireEvent.drop(slotElement(2), { dataTransfer: transfer });
    expect(stateBlocks()).toEqual(before);
  });
});

describe("BlockEditor — dropping image files from the desktop", () => {
  it("shows the insertion indicator before the first, between and after the last block and clears it on dragLeave", () => {
    renderEditor([paragraph("First"), paragraph("Second")]);
    const file = new File(["jpg"], "one.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [file] });

    const overFirst = createEvent.dragOver(slotElement(0), {
      dataTransfer: transfer,
    });
    fireEvent(slotElement(0), overFirst);
    expect(overFirst.defaultPrevented).toBe(true);
    expect(slotElement(0)).toHaveClass("block-editor__slot--active");
    expect(canvas()).toHaveClass("block-editor--dragging-files");

    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    expect(slotElement(1)).toHaveClass("block-editor__slot--active");
    expect(slotElement(0)).not.toHaveClass("block-editor__slot--active");

    fireEvent.dragOver(slotElement(2), { dataTransfer: transfer });
    expect(slotElement(2)).toHaveClass("block-editor__slot--active");
    expect(slotElement(1)).not.toHaveClass("block-editor__slot--active");

    fireEvent.dragLeave(canvas(), { relatedTarget: null });
    expect(slotElement(2)).not.toHaveClass("block-editor__slot--active");
    expect(canvas()).not.toHaveClass("block-editor--dragging-files");
    expect(uploadBlogMediaMock).not.toHaveBeenCalled();
  });

  it("uploads dropped files in order, shows Uploading… and inserts them at the exact slot", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    let resolveFirst: (value: UploadedBlogMedia) => void = () => {};
    let resolveSecond: (value: UploadedBlogMedia) => void = () => {};
    uploadBlogMediaMock
      .mockImplementationOnce(
        () =>
          new Promise<UploadedBlogMedia>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<UploadedBlogMedia>((resolve) => {
            resolveSecond = resolve;
          }),
      );
    renderEditor([paragraph("First"), paragraph("Second")]);
    const first = new File(["one"], "one.jpg", { type: "image/jpeg" });
    const second = new File(["two"], "two.png", { type: "image/png" });
    const transfer = makeDataTransfer({ files: [first, second] });

    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    fireEvent.drop(slotElement(1), { dataTransfer: transfer });

    expect(uploadBlogMediaMock).toHaveBeenCalledTimes(2);
    expect(uploadBlogMediaMock).toHaveBeenNthCalledWith(1, first);
    expect(uploadBlogMediaMock).toHaveBeenNthCalledWith(2, second);
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");
    expect(slotElement(1)).toHaveClass("block-editor__slot--active");
    expect(blockItems()).toHaveLength(2);

    await act(async () => {
      resolveSecond(uploadedMedia(202, "two.png"));
    });
    expect(blockItems()).toHaveLength(2);

    await act(async () => {
      resolveFirst(uploadedMedia(201, "one.jpg"));
    });
    expect(blockItems()).toHaveLength(4);

    const blocks = stateBlocks();
    expect(blocks.map((block) => block.type)).toEqual([
      "paragraph",
      "image",
      "image",
      "paragraph",
    ]);
    expect(blocks[0]).toMatchObject({ key: "p-First", html: "First" });
    expect(blocks[3]).toMatchObject({ key: "p-Second", html: "Second" });
    expect(blocks[1]).toMatchObject({
      type: "image",
      media_id: 201,
      alt: "",
      caption: "",
    });
    expect(blocks[2]).toMatchObject({
      type: "image",
      media_id: 202,
      alt: "",
      caption: "",
    });
    expect(blocks[1].key).not.toBe(blocks[2].key);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(
      within(blockItems()[1]).getByRole("img", { name: "Image preview" }),
    ).toHaveAttribute("src", uploadedMedia(201, "one.jpg").urls.md);
    expect(
      within(blockItems()[2]).getByRole("img", { name: "Image preview" }),
    ).toHaveAttribute("src", uploadedMedia(202, "two.png").urls.md);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("inserts dropped files before the first block and after the last block", async () => {
    uploadBlogMediaMock
      .mockResolvedValueOnce(uploadedMedia(301, "before.jpg"))
      .mockResolvedValueOnce(uploadedMedia(302, "after.jpg"));
    renderEditor([paragraph("Middle")]);
    const beforeFile = new File(["a"], "before.jpg", { type: "image/jpeg" });
    const afterFile = new File(["b"], "after.jpg", { type: "image/jpeg" });

    const beforeTransfer = makeDataTransfer({ files: [beforeFile] });
    fireEvent.dragOver(slotElement(0), { dataTransfer: beforeTransfer });
    fireEvent.drop(slotElement(0), { dataTransfer: beforeTransfer });
    await waitFor(() => expect(blockItems()).toHaveLength(2));
    expect(stateBlocks().map((block) => block.type)).toEqual([
      "image",
      "paragraph",
    ]);
    expect(stateBlocks()[0]).toMatchObject({ media_id: 301 });

    const afterTransfer = makeDataTransfer({ files: [afterFile] });
    fireEvent.dragOver(slotElement(2), { dataTransfer: afterTransfer });
    fireEvent.drop(slotElement(2), { dataTransfer: afterTransfer });
    await waitFor(() => expect(blockItems()).toHaveLength(3));
    const blocks = stateBlocks();
    expect(blocks.map((block) => block.type)).toEqual([
      "image",
      "paragraph",
      "image",
    ]);
    expect(blocks[2]).toMatchObject({ media_id: 302 });
  });

  it("adds no blocks and shows an alert when any dropped upload fails, then allows retrying", async () => {
    const message = "The file field must be a file of type: jpeg, png, webp.";
    uploadBlogMediaMock
      .mockResolvedValueOnce(uploadedMedia(401, "good.jpg"))
      .mockRejectedValueOnce(new ApiError(422, message, { file: [message] }))
      .mockResolvedValueOnce(uploadedMedia(402, "retry.jpg"));
    renderEditor([paragraph("First"), paragraph("Second")]);
    const before = stateBlocks();
    const good = new File(["good"], "good.jpg", { type: "image/jpeg" });
    const bad = new File(["bad"], "bad.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [good, bad] });

    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    fireEvent.drop(slotElement(1), { dataTransfer: transfer });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    expect(stateBlocks()).toEqual(before);
    expect(blockItems()).toHaveLength(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const retry = new File(["retry"], "retry.jpg", { type: "image/jpeg" });
    const retryTransfer = makeDataTransfer({ files: [retry] });
    fireEvent.dragOver(slotElement(0), { dataTransfer: retryTransfer });
    fireEvent.drop(slotElement(0), { dataTransfer: retryTransfer });
    await waitFor(() => expect(blockItems()).toHaveLength(3));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(stateBlocks().map((block) => block.type)).toEqual([
      "image",
      "paragraph",
      "paragraph",
    ]);
    expect(stateBlocks()[0]).toMatchObject({ media_id: 402 });
  });

  it("ignores drops without files and never calls uploadBlogMedia", () => {
    renderEditor([paragraph("First")]);
    const before = stateBlocks();
    const transfer = makeDataTransfer({ types: ["text/plain", "text/html"] });

    fireEvent.dragOver(slotElement(1), { dataTransfer: transfer });
    expect(slotElement(1)).not.toHaveClass("block-editor__slot--active");

    const drop = createEvent.drop(slotElement(1), { dataTransfer: transfer });
    fireEvent(slotElement(1), drop);
    expect(drop.defaultPrevented).toBe(false);
    expect(uploadBlogMediaMock).not.toHaveBeenCalled();
    expect(stateBlocks()).toEqual(before);
  });

  it("uses pointer geometry on the canvas when the drop is not on a slot", async () => {
    uploadBlogMediaMock.mockResolvedValueOnce(uploadedMedia(501, "geo.jpg"));
    renderEditor([paragraph("First"), paragraph("Second")]);
    const items = blockItems();
    items[0].getBoundingClientRect = () => makeRect(0, 100);
    items[1].getBoundingClientRect = () => makeRect(100, 100);
    const file = new File(["geo"], "geo.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [file] });
    const canvasElement = canvas();

    const over = createEvent.dragOver(canvasElement, {
      dataTransfer: transfer,
    });
    Object.defineProperty(over, "clientY", { value: 120 });
    fireEvent(canvasElement, over);
    expect(over.defaultPrevented).toBe(true);
    expect(slotElement(1)).toHaveClass("block-editor__slot--active");

    const drop = createEvent.drop(canvasElement, { dataTransfer: transfer });
    Object.defineProperty(drop, "clientY", { value: 120 });
    fireEvent(canvasElement, drop);
    await waitFor(() => expect(blockItems()).toHaveLength(3));
    expect(stateBlocks().map((block) => block.type)).toEqual([
      "paragraph",
      "image",
      "paragraph",
    ]);
    expect(stateBlocks()[1]).toMatchObject({ media_id: 501 });
  });

  it("does not update state after unmount when a dropped upload resolves later", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    let resolveUpload: (value: UploadedBlogMedia) => void = () => {};
    uploadBlogMediaMock.mockReturnValueOnce(
      new Promise<UploadedBlogMedia>((resolve) => {
        resolveUpload = resolve;
      }),
    );
    const { unmount } = renderEditor([paragraph("First")]);
    const file = new File(["one"], "one.jpg", { type: "image/jpeg" });
    const transfer = makeDataTransfer({ files: [file] });

    fireEvent.dragOver(slotElement(0), { dataTransfer: transfer });
    fireEvent.drop(slotElement(0), { dataTransfer: transfer });
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");

    unmount();
    await act(async () => {
      resolveUpload(uploadedMedia(601, "one.jpg"));
    });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
