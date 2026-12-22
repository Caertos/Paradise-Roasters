import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

const DANGEROUS_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "noscript",
  "template",
  "object",
  "embed",
  "svg",
  "math",
  "img",
  "video",
  "audio",
  "source",
  "track",
  "canvas",
  "form",
  "input",
  "textarea",
  "select",
  "button",
  "link",
  "meta",
  "base",
]);

const SAFE_HREF = /^(?:https?:\/\/|mailto:)/i;
const HTTP_HREF = /^https?:\/\//i;

type EditorEmitter = () => void;

function normalizeHref(raw: string | null): string | null {
  if (raw === null) return null;
  const href = raw.trim();
  return SAFE_HREF.test(href) ? href : null;
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;");
}

function normalizedTag(element: Element): string {
  const tag = element.tagName.toLowerCase();
  if (tag === "b") return "strong";
  if (tag === "i") return "em";
  return tag;
}

/**
 * Copies an inert parsed node tree into the live editor using only DOM APIs
 * and the allow-list (`strong`, `em`, `code`, `br`, `a[href]`). Never assigns
 * `innerHTML`; unknown tags are unwrapped and dangerous tags are dropped.
 */
function appendAllowed(
  target: Node,
  source: ChildNode,
  insideAnchor: boolean,
): void {
  if (source.nodeType === TEXT_NODE) {
    const text = source.textContent ?? "";
    if (text) target.appendChild(document.createTextNode(text));
    return;
  }
  if (source.nodeType !== ELEMENT_NODE) return;

  const element = source as Element;
  const tag = normalizedTag(element);

  if (tag === "br") {
    target.appendChild(document.createElement("br"));
    return;
  }

  if (tag === "a") {
    const href = normalizeHref(element.getAttribute("href"));
    if (href !== null && !insideAnchor) {
      const anchor = document.createElement("a");
      anchor.setAttribute("href", href);
      if (HTTP_HREF.test(href)) {
        anchor.setAttribute("rel", "noopener noreferrer");
      }
      for (const child of Array.from(element.childNodes)) {
        appendAllowed(anchor, child, true);
      }
      if (anchor.childNodes.length > 0) target.appendChild(anchor);
      return;
    }
    for (const child of Array.from(element.childNodes)) {
      appendAllowed(target, child, insideAnchor);
    }
    return;
  }

  if (tag === "strong" || tag === "em" || tag === "code") {
    const wrapper = document.createElement(tag);
    for (const child of Array.from(element.childNodes)) {
      appendAllowed(wrapper, child, insideAnchor);
    }
    if (wrapper.childNodes.length > 0) target.appendChild(wrapper);
    return;
  }

  if (DANGEROUS_TAGS.has(tag)) return;
  // Unknown tags are unwrapped; allow-listed descendants are kept.
  for (const child of Array.from(element.childNodes)) {
    appendAllowed(target, child, insideAnchor);
  }
}

function renderInlineInto(container: HTMLElement, html: string): void {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const fragment = document.createDocumentFragment();
  for (const child of Array.from(parsed.body.childNodes)) {
    appendAllowed(fragment, child, false);
  }
  container.replaceChildren(fragment);
}

function serializeChildren(node: Node): string {
  let output = "";
  for (const child of Array.from(node.childNodes)) {
    output += serializeNode(child);
  }
  return output;
}

function serializeNode(node: Node): string {
  if (node.nodeType === TEXT_NODE) {
    return escapeText(node.textContent ?? "");
  }
  if (node.nodeType !== ELEMENT_NODE) return "";

  const element = node as Element;
  const tag = normalizedTag(element);

  if (tag === "br") return "<br>";

  if (tag === "a") {
    const href = normalizeHref(element.getAttribute("href"));
    const inner = serializeChildren(element);
    if (href === null) return inner;
    if (inner === "") return "";
    return `<a href="${escapeAttr(href)}">${inner}</a>`;
  }

  if (tag === "strong" || tag === "em" || tag === "code") {
    const inner = serializeChildren(element);
    if (inner === "") return "";
    return `<${tag}>${inner}</${tag}>`;
  }

  if (DANGEROUS_TAGS.has(tag)) return "";
  return serializeChildren(element);
}

/** Serializes a live editor subtree back to the allow-listed inline HTML. */
function serializeInline(editor: HTMLElement): string {
  return serializeChildren(editor);
}

function runExecCommand(command: string, value?: string): boolean {
  if (typeof document.execCommand !== "function") return false;
  try {
    return document.execCommand(command, false, value);
  } catch {
    return false;
  }
}

function closestElement(
  node: Node | null,
  editor: HTMLElement,
  tag: string,
): HTMLElement | null {
  if (!node) return null;
  let current: Element | null =
    node.nodeType === ELEMENT_NODE ? (node as Element) : node.parentElement;
  while (current && current !== editor) {
    if (current.tagName.toLowerCase() === tag) return current as HTMLElement;
    current = current.parentElement;
  }
  return null;
}

function rangeInsideEditor(editor: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return null;
  return range;
}

function unwrapElement(element: HTMLElement): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) {
    parent.insertBefore(element.firstChild, element);
  }
  parent.removeChild(element);
}

function selectNodeContents(node: Node): void {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
}

function findIntersectingTag(
  editor: HTMLElement,
  range: Range,
  tag: string,
): HTMLElement | null {
  const atStart = closestElement(range.startContainer, editor, tag);
  if (atStart) return atStart;
  const atEnd = closestElement(range.endContainer, editor, tag);
  if (atEnd) return atEnd;
  const candidates = Array.from(editor.querySelectorAll(tag));
  for (const candidate of candidates) {
    if (range.intersectsNode(candidate)) return candidate as HTMLElement;
  }
  return null;
}

function toggleInlineTag(
  editor: HTMLElement,
  tag: string,
  emit: EditorEmitter,
): void {
  const range = rangeInsideEditor(editor);
  if (!range || range.collapsed) return;
  const existing = findIntersectingTag(editor, range, tag);
  if (existing) {
    unwrapElement(existing);
    emit();
    return;
  }
  const wrapper = document.createElement(tag);
  wrapper.appendChild(range.extractContents());
  if (wrapper.childNodes.length === 0) return;
  range.insertNode(wrapper);
  selectNodeContents(wrapper);
  emit();
}

function applyBoldCommand(editor: HTMLElement, emit: EditorEmitter): void {
  if (runExecCommand("bold")) {
    emit();
    return;
  }
  toggleInlineTag(editor, "strong", emit);
}

function applyItalicCommand(editor: HTMLElement, emit: EditorEmitter): void {
  if (runExecCommand("italic")) {
    emit();
    return;
  }
  toggleInlineTag(editor, "em", emit);
}

function applyCodeCommand(editor: HTMLElement, emit: EditorEmitter): void {
  toggleInlineTag(editor, "code", emit);
}

function applyLinkCommand(
  editor: HTMLElement,
  emit: EditorEmitter,
  onInvalid: (message: string | null) => void,
): void {
  const raw = window.prompt("Link URL (http, https or mailto)");
  if (raw === null) return;
  const href = normalizeHref(raw);
  if (href === null) {
    onInvalid("Enter an http, https or mailto URL.");
    return;
  }
  onInvalid(null);
  const range = rangeInsideEditor(editor);
  if (!range || range.collapsed) return;
  if (runExecCommand("createLink", href)) {
    emit();
    return;
  }
  const anchor = document.createElement("a");
  anchor.setAttribute("href", href);
  if (HTTP_HREF.test(href)) {
    anchor.setAttribute("rel", "noopener noreferrer");
  }
  anchor.appendChild(range.extractContents());
  if (anchor.childNodes.length === 0) return;
  range.insertNode(anchor);
  selectNodeContents(anchor);
  emit();
}

function removeLinkCommand(editor: HTMLElement, emit: EditorEmitter): void {
  if (runExecCommand("unlink")) {
    emit();
    return;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return;
  let anchor = closestElement(selection.anchorNode, editor, "a");
  if (!anchor) anchor = closestElement(selection.focusNode, editor, "a");
  if (!anchor) anchor = findIntersectingTag(editor, range, "a");
  if (!anchor) return;
  unwrapElement(anchor);
  emit();
}

function insertLineBreakCommand(
  editor: HTMLElement,
  emit: EditorEmitter,
): void {
  if (runExecCommand("insertLineBreak")) {
    emit();
    return;
  }
  const range = rangeInsideEditor(editor);
  if (!range) return;
  range.deleteContents();
  const lineBreak = document.createElement("br");
  range.insertNode(lineBreak);
  range.setStartAfter(lineBreak);
  range.collapse(true);
  if (editor.lastChild === lineBreak) {
    editor.appendChild(document.createElement("br"));
  }
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
  emit();
}

function insertPlainTextCommand(
  editor: HTMLElement,
  text: string,
  emit: EditorEmitter,
): void {
  if (runExecCommand("insertText", text)) {
    emit();
    return;
  }
  const range = rangeInsideEditor(editor);
  if (!range) return;
  range.deleteContents();
  const fragment = document.createDocumentFragment();
  const lines = text.split(/\r\n|\r|\n/);
  lines.forEach((line, index) => {
    if (index > 0) fragment.appendChild(document.createElement("br"));
    if (line) fragment.appendChild(document.createTextNode(line));
  });
  const lastNode = fragment.lastChild;
  range.insertNode(fragment);
  if (!lastNode) return;
  const after = document.createRange();
  after.setStartAfter(lastNode);
  after.collapse(true);
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(after);
  }
  emit();
}

interface RichTextToolbarProps {
  disabled: boolean;
  onBold: () => void;
  onItalic: () => void;
  onCode: () => void;
  onLink: () => void;
  onRemoveLink: () => void;
}

function RichTextToolbar({
  disabled,
  onBold,
  onItalic,
  onCode,
  onLink,
  onRemoveLink,
}: RichTextToolbarProps) {
  function keepSelection(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
  }

  return (
    <div
      className="rich-text__toolbar"
      role="toolbar"
      aria-label="Text formatting"
    >
      <button
        type="button"
        className="rich-text__button rich-text__button--bold"
        aria-label="Bold"
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={onBold}
      >
        B
      </button>
      <button
        type="button"
        className="rich-text__button rich-text__button--italic"
        aria-label="Italic"
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={onItalic}
      >
        I
      </button>
      <button
        type="button"
        className="rich-text__button"
        aria-label="Code"
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={onCode}
      >
        {"</>"}
      </button>
      <button
        type="button"
        className="rich-text__button"
        aria-label="Link"
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={onLink}
      >
        Link
      </button>
      <button
        type="button"
        className="rich-text__button"
        aria-label="Remove link"
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={onRemoveLink}
      >
        Remove link
      </button>
    </div>
  );
}

interface RichTextParagraphProps {
  html: string;
  onChange: (html: string) => void;
  onEnter: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  describedBy?: string;
  invalid?: boolean;
}

export default function RichTextParagraph({
  html,
  onChange,
  onEnter,
  autoFocus = false,
  disabled = false,
  ariaLabel,
  describedBy,
  invalid = false,
}: RichTextParagraphProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Rebuild the editable DOM only when the incoming HTML differs from what
  // this editor last emitted (external load/save), so typing keeps the caret.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (lastHtmlRef.current === html) return;
    renderInlineInto(editor, html);
    lastHtmlRef.current = html;
  }, [html]);

  useEffect(() => {
    if (!autoFocus) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }, [autoFocus]);

  function emitChange() {
    const editor = editorRef.current;
    if (!editor) return;
    const clean = serializeInline(editor);
    lastHtmlRef.current = clean;
    onChange(clean);
  }

  function withEditor(action: (editor: HTMLElement) => void) {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    action(editor);
  }

  function handleInput() {
    if (!disabled) emitChange();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || event.key !== "Enter" || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    if (event.shiftKey) {
      withEditor((editor) => insertLineBreakCommand(editor, emitChange));
    } else {
      onEnter();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    if (disabled) return;
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text) return;
    withEditor((editor) => insertPlainTextCommand(editor, text, emitChange));
  }

  function handleBlur() {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    const clean = serializeInline(editor);
    lastHtmlRef.current = clean;
    if (clean !== html) onChange(clean);
    renderInlineInto(editor, clean);
  }

  return (
    <div className="rich-text">
      <RichTextToolbar
        disabled={disabled}
        onBold={() =>
          withEditor((editor) => applyBoldCommand(editor, emitChange))
        }
        onItalic={() =>
          withEditor((editor) => applyItalicCommand(editor, emitChange))
        }
        onCode={() =>
          withEditor((editor) => applyCodeCommand(editor, emitChange))
        }
        onLink={() =>
          withEditor((editor) =>
            applyLinkCommand(editor, emitChange, setLinkError),
          )
        }
        onRemoveLink={() =>
          withEditor((editor) => removeLinkCommand(editor, emitChange))
        }
      />
      {linkError && (
        <p className="rich-text__error" role="alert">
          {linkError}
        </p>
      )}
      <div
        ref={editorRef}
        className="rich-text__editor"
        contentEditable={!disabled}
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        tabIndex={disabled ? -1 : 0}
        suppressContentEditableWarning
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleBlur}
      />
    </div>
  );
}
