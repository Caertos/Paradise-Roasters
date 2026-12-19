import { ApiError, type FieldErrors } from "../../../lib/api";
import type {
  AdminBlock,
  AdminBlockInput,
  AdminPostDetail,
  AdminPostPayload,
  UploadedBlogMedia,
} from "../../../lib/blogAdminApi";
import type { BlogImage } from "../../../lib/blogApi";

// --- Internal editor model ---------------------------------------------------

export interface EditorListItem {
  key: string;
  value: string;
}

export type EditorBlock =
  | { key: string; type: "heading"; level: 2 | 3; text: string }
  | { key: string; type: "paragraph"; html: string }
  | {
      key: string;
      type: "list";
      ordered: boolean;
      items: EditorListItem[];
    }
  | { key: string; type: "quote"; text: string; attribution: string }
  | {
      key: string;
      type: "image";
      media_id: number;
      alt: string;
      caption: string;
      media: BlogImage;
    }
  | { key: string; type: "divider" };

export type AddableBlockKind =
  | "heading2"
  | "heading3"
  | "paragraph"
  | "list"
  | "quote"
  | "divider";

export type BlockKindOption = AddableBlockKind | "image";

export const BLOCK_KIND_OPTIONS: {
  value: BlockKindOption;
  label: string;
}[] = [
  { value: "heading2", label: "Heading 2" },
  { value: "heading3", label: "Heading 3" },
  { value: "paragraph", label: "Text" },
  { value: "list", label: "List" },
  { value: "quote", label: "Quote" },
  { value: "image", label: "Image" },
  { value: "divider", label: "Divider" },
];

export interface PostFormState {
  title: string;
  slug: string;
  excerpt: string;
  isFeatured: boolean;
  coverMediaId: number | null;
  cover: BlogImage | null;
  coverAlt: string;
  /** ISO 8601 UTC timestamp, or null for a draft. */
  publishedAt: string | null;
  blocks: EditorBlock[];
}

let keyCounter = 0;

/** Client-side stable key for a block or list item (never an array index). */
export function createKey(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  keyCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${keyCounter}`;
}

export function createBlock(kind: AddableBlockKind): EditorBlock {
  switch (kind) {
    case "heading2":
      return { key: createKey("heading"), type: "heading", level: 2, text: "" };
    case "heading3":
      return { key: createKey("heading"), type: "heading", level: 3, text: "" };
    case "paragraph":
      return { key: createKey("paragraph"), type: "paragraph", html: "" };
    case "list":
      return {
        key: createKey("list"),
        type: "list",
        ordered: false,
        items: [{ key: createKey("item"), value: "" }],
      };
    case "quote":
      return {
        key: createKey("quote"),
        type: "quote",
        text: "",
        attribution: "",
      };
    case "divider":
      return { key: createKey("divider"), type: "divider" };
  }
}

export function createListItem(): EditorListItem {
  return { key: createKey("item"), value: "" };
}

export function mediaFromUpload(uploaded: UploadedBlogMedia): BlogImage {
  return {
    urls: { ...uploaded.urls },
    width: uploaded.width,
    height: uploaded.height,
  };
}

export function createImageBlock(uploaded: UploadedBlogMedia): EditorBlock {
  return {
    key: createKey("image"),
    type: "image",
    media_id: uploaded.id,
    alt: "",
    caption: "",
    media: mediaFromUpload(uploaded),
  };
}

export function blockTypeLabel(block: EditorBlock): string {
  switch (block.type) {
    case "heading":
      return block.level === 3 ? "Heading 3" : "Heading 2";
    case "paragraph":
      return "Text";
    case "list":
      return "List";
    case "quote":
      return "Quote";
    case "image":
      return "Image";
    case "divider":
      return "Divider";
  }
}

export function createBlankForm(): PostFormState {
  return {
    title: "",
    slug: "",
    excerpt: "",
    isFeatured: false,
    coverMediaId: null,
    cover: null,
    coverAlt: "",
    publishedAt: null,
    blocks: [createBlock("paragraph")],
  };
}

function blockFromAdmin(block: AdminBlock): EditorBlock {
  switch (block.type) {
    case "heading":
      return {
        key: createKey("heading"),
        type: "heading",
        level: block.level === 3 ? 3 : 2,
        text: block.text,
      };
    case "paragraph":
      return {
        key: createKey("paragraph"),
        type: "paragraph",
        html: block.html,
      };
    case "list":
      return {
        key: createKey("list"),
        type: "list",
        ordered: block.ordered,
        items: block.items.map((value) => ({
          key: createKey("item"),
          value,
        })),
      };
    case "quote":
      return {
        key: createKey("quote"),
        type: "quote",
        text: block.text,
        attribution: block.attribution ?? "",
      };
    case "image":
      return {
        key: createKey("image"),
        type: "image",
        media_id: block.media_id,
        alt: block.alt,
        caption: block.caption ?? "",
        media: {
          urls: { ...block.media.urls },
          width: block.media.width,
          height: block.media.height,
        },
      };
    case "divider":
      return { key: createKey("divider"), type: "divider" };
  }
}

/** Converts the API admin blocks into editor blocks with fresh stable keys. */
export function blocksFromAdmin(blocks: AdminBlock[]): EditorBlock[] {
  return blocks.map(blockFromAdmin);
}

export function formFromDetail(detail: AdminPostDetail): PostFormState {
  return {
    title: detail.title,
    slug: detail.slug,
    excerpt: detail.excerpt,
    isFeatured: detail.is_featured,
    coverMediaId: detail.cover_media_id,
    cover: detail.cover,
    coverAlt: detail.cover_alt ?? "",
    publishedAt: detail.published_at,
    blocks: blocksFromAdmin(detail.blocks),
  };
}

function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Converts editor blocks to the write shape. Read-only keys (block keys,
 * list item keys and the image `media` preview) are dropped.
 */
export function toBlockInputs(blocks: EditorBlock[]): AdminBlockInput[] {
  return blocks.map((block): AdminBlockInput => {
    switch (block.type) {
      case "heading":
        return { type: "heading", level: block.level, text: block.text };
      case "paragraph":
        return { type: "paragraph", html: block.html };
      case "list":
        return {
          type: "list",
          ordered: block.ordered,
          items: block.items.map((item) => item.value),
        };
      case "quote":
        return {
          type: "quote",
          text: block.text,
          attribution: trimmedOrNull(block.attribution),
        };
      case "image":
        return {
          type: "image",
          media_id: block.media_id,
          alt: block.alt.trim(),
          caption: trimmedOrNull(block.caption),
        };
      case "divider":
        return { type: "divider" };
    }
  });
}

/**
 * Builds the create/update payload. On create, an empty slug is omitted so
 * the server generates it from the title; on update the slug is always sent.
 */
export function buildPostPayload(
  form: PostFormState,
  postId: number | null,
  publishedAtOverride?: string | null,
): AdminPostPayload {
  const hasCover = form.coverMediaId !== null;
  const payload: AdminPostPayload = {
    title: form.title,
    excerpt: form.excerpt,
    published_at:
      publishedAtOverride !== undefined
        ? publishedAtOverride
        : form.publishedAt,
    is_featured: form.isFeatured,
    cover_media_id: hasCover ? form.coverMediaId : null,
    cover_alt: hasCover ? trimmedOrNull(form.coverAlt) : null,
    blocks: toBlockInputs(form.blocks),
  };
  const slug = form.slug.trim();
  if (postId === null) {
    if (slug !== "") payload.slug = slug;
  } else {
    payload.slug = slug;
  }
  return payload;
}

/** Client-side required checks; server-side 422 errors are merged separately. */
export function validatePostForm(form: PostFormState): FieldErrors {
  const errors: FieldErrors = {};
  if (form.title.trim() === "") {
    errors.title = ["Title is required."];
  }
  if (form.excerpt.trim() === "") {
    errors.excerpt = ["Excerpt is required."];
  }
  if (form.coverMediaId !== null && form.coverAlt.trim() === "") {
    errors.cover_alt = ["Cover alt text is required."];
  }
  form.blocks.forEach((block, index) => {
    if (block.type === "image" && block.alt.trim() === "") {
      errors[`blocks.${index}.alt`] = ["Image alt text is required."];
    }
  });
  return errors;
}

const TOP_LEVEL_ERROR_KEYS = new Set([
  "title",
  "slug",
  "excerpt",
  "published_at",
  "cover_alt",
  "cover_media_id",
  "is_featured",
]);

/**
 * Splits a server `errors` object into field errors (top-level metadata and
 * `blocks.<i>...`) and general messages that have nowhere inline to go.
 */
export function partitionServerErrors(errors: FieldErrors): {
  fields: FieldErrors;
  general: string[];
} {
  const fields: FieldErrors = {};
  const general: string[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    if (TOP_LEVEL_ERROR_KEYS.has(key) || /^blocks\.\d+(?:\.|$)/.test(key)) {
      fields[key] = messages;
    } else {
      general.push(...messages);
    }
  }
  return { fields, general };
}

export type BlockErrorMap = Record<string, string[]>;

/** Groups `blocks.<index>.<field>` errors by the current array index. */
export function blockErrorsByIndex(
  errors: FieldErrors | undefined,
): Record<number, BlockErrorMap> {
  const result: Record<number, BlockErrorMap> = {};
  if (!errors) return result;
  for (const [key, messages] of Object.entries(errors)) {
    const match = /^blocks\.(\d+)(?:\.(.+))?$/.exec(key);
    if (!match) continue;
    const index = Number(match[1]);
    const field = match[2] ?? "";
    const existing = result[index] ?? {};
    existing[field] = messages;
    result[index] = existing;
  }
  return result;
}

/** Joins all messages for a block so they can be read by assistive tech. */
export function flattenBlockErrors(errors: BlockErrorMap): string[] {
  return Object.values(errors).flat();
}

export function fieldHasError(errors: BlockErrorMap, field: string): boolean {
  if ((errors[field]?.length ?? 0) > 0) return true;
  const prefix = `${field}.`;
  return Object.keys(errors).some(
    (key) => key.startsWith(prefix) && errors[key].length > 0,
  );
}

// --- Publish date (local <-> ISO UTC) ---------------------------------------

export function isoToLocalInput(iso: string | null): string {
  if (iso === null) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parses a `datetime-local` value as local time and returns ISO UTC or null. */
export function localInputToIso(value: string): string | null {
  if (value === "") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    value,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second ?? "0"),
  );
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/** True when an HTML5 drag carries desktop files rather than text. */
export function dataTransferHasFiles(
  transfer: DataTransfer | null | undefined,
): boolean {
  if (!transfer || !transfer.types) return false;
  return Array.from(transfer.types).includes("Files");
}

/** Files carried by an HTML5 drop, in transfer order. */
export function filesFromDataTransfer(
  transfer: DataTransfer | null | undefined,
): File[] {
  if (!transfer) return [];
  const files = transfer.files ? Array.from(transfer.files) : [];
  if (files.length > 0) return files;
  const items = transfer.items ? Array.from(transfer.items) : [];
  const result: File[] = [];
  for (const item of items) {
    if (item.kind !== "file" || typeof item.getAsFile !== "function") continue;
    const file = item.getAsFile();
    if (file) result.push(file);
  }
  return result;
}

/** Message for a failed upload, preferring the API field error when present. */
export function uploadErrorMessage(caught: unknown): string {
  if (caught instanceof ApiError) {
    const first = caught.errors
      ? Object.values(caught.errors).flat()[0]
      : undefined;
    if (first) return first;
    if (caught.message) return caught.message;
  }
  return "We couldn't upload the image. Please try again.";
}
