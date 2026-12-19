import {
  cleanup,
  fireEvent,
  render,
  screen,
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
