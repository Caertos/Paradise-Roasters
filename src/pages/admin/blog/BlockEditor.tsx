import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { FieldErrors } from "../../../lib/api";
import {
  uploadBlogMedia,
  type UploadedBlogMedia,
} from "../../../lib/blogAdminApi";
import {
  BLOCK_KIND_OPTIONS,
  blockErrorsByIndex,
  blockTypeLabel,
  createBlock,
  createImageBlock,
  createListItem,
  fieldHasError,
  flattenBlockErrors,
  uploadErrorMessage,
  type BlockErrorMap,
  type BlockKindOption,
  type EditorBlock,
  type EditorListItem,
} from "./adminPostModel";
import RichTextParagraph from "./RichTextParagraph";

interface BlockEditorProps {
  blocks: EditorBlock[];
  onChange: (blocks: EditorBlock[]) => void;
  errors?: FieldErrors;
  disabled?: boolean;
}

export default function BlockEditor({
  blocks,
  onChange,
  errors,
  disabled = false,
}: BlockEditorProps) {
  const selectId = useId();
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const blocksRef = useRef(blocks);
  const [selectedKind, setSelectedKind] =
    useState<BlockKindOption>("paragraph");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [focusBlockKey, setFocusBlockKey] = useState<string | null>(null);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  const errorsByIndex = blockErrorsByIndex(errors);

  function moveBlock(fromIndex: number, toIndex: number) {
    if (disabled) return;
    if (toIndex < 0 || toIndex >= blocks.length || fromIndex === toIndex) {
      return;
    }
    const next = [...blocks];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    onChange(next);
  }

  function replaceBlock(key: string, nextBlock: EditorBlock) {
    if (disabled) return;
    onChange(blocks.map((block) => (block.key === key ? nextBlock : block)));
  }

  function removeBlock(key: string) {
    if (disabled) return;
    onChange(blocks.filter((block) => block.key !== key));
  }

  function insertParagraphAfter(index: number) {
    if (disabled) return;
    const nextBlock = createBlock("paragraph");
    const next = [...blocks];
    next.splice(index + 1, 0, nextBlock);
    onChange(next);
    setFocusBlockKey(nextBlock.key);
  }

  function handleAddBlock() {
    if (disabled) return;
    const kind = selectedKind;
    if (kind === "image") {
      setImageError(null);
      imageInputRef.current?.click();
      return;
    }
    const block = createBlock(kind);
    onChange([...blocks, block]);
    if (block.type === "paragraph") setFocusBlockKey(block.key);
  }

  async function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = "";
    if (!file) return;
    setImageError(null);
    setUploadingImage(true);
    let uploaded: UploadedBlogMedia | null = null;
    try {
      uploaded = await uploadBlogMedia(file);
    } catch (caught) {
      setImageError(uploadErrorMessage(caught));
    }
    setUploadingImage(false);
    if (uploaded) {
      const block = createImageBlock(uploaded);
      onChange([...blocksRef.current, block]);
    }
  }

  return (
    <div className="block-editor">
      {blocks.length === 0 ? (
        <p className="block-editor__empty">
          No blocks yet. Add a block to start writing.
        </p>
      ) : (
        <ol className="block-editor__list" aria-label="Content blocks">
          {blocks.map((block, index) => (
            <BlockItem
              key={block.key}
              block={block}
              index={index}
              total={blocks.length}
              errors={errorsByIndex[index] ?? {}}
              disabled={disabled}
              autoFocus={focusBlockKey === block.key}
              onReplace={replaceBlock}
              onRemove={removeBlock}
              onMove={moveBlock}
              onParagraphEnter={insertParagraphAfter}
            />
          ))}
        </ol>
      )}

      <div className="block-editor__add">
        <div className="block-editor__add-field">
          <label className="post-block__label" htmlFor={selectId}>
            Block type
          </label>
          <select
            id={selectId}
            className="post-block__select"
            value={selectedKind}
            disabled={disabled || uploadingImage}
            onChange={(event) =>
              setSelectedKind(event.target.value as BlockKindOption)
            }
          >
            {BLOCK_KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="post-editor__button post-editor__button--secondary"
          disabled={disabled || uploadingImage}
          onClick={handleAddBlock}
        >
          Add block
        </button>
        <input
          ref={imageInputRef}
          className="post-editor__visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Upload image file"
          disabled={disabled || uploadingImage}
          onChange={handleImageFileChange}
        />
      </div>

      {uploadingImage && (
        <p className="block-editor__uploading" role="status">
          Uploading…
        </p>
      )}
      {imageError && (
        <p className="post-editor__alert" role="alert">
          {imageError}
        </p>
      )}
    </div>
  );
}

interface BlockItemProps {
  block: EditorBlock;
  index: number;
  total: number;
  errors: BlockErrorMap;
  disabled: boolean;
  autoFocus: boolean;
  onReplace: (key: string, block: EditorBlock) => void;
  onRemove: (key: string) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onParagraphEnter: (index: number) => void;
}

function BlockItem({
  block,
  index,
  total,
  errors,
  disabled,
  autoFocus,
  onReplace,
  onRemove,
  onMove,
  onParagraphEnter,
}: BlockItemProps) {
  const label = blockTypeLabel(block);
  const errorId = `${block.key}-error`;
  const messages = flattenBlockErrors(errors);
  const hasErrors = messages.length > 0;
  const describedBy = hasErrors ? errorId : undefined;
  const position = index + 1;

  return (
    <li className="post-block">
      <div className="post-block__header">
        <span className="post-block__type">{label}</span>
        <div
          className="post-block__actions"
          role="group"
          aria-label={`Block ${position} actions`}
        >
          <button
            type="button"
            className="post-block__move"
            aria-label={`Move up block ${position}: ${label}`}
            disabled={disabled || index === 0}
            onClick={() => onMove(index, index - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="post-block__move"
            aria-label={`Move down block ${position}: ${label}`}
            disabled={disabled || index === total - 1}
            onClick={() => onMove(index, index + 1)}
          >
            ↓
          </button>
          <button
            type="button"
            className="post-block__delete"
            aria-label={`Delete block ${position}: ${label}`}
            disabled={disabled}
            onClick={() => onRemove(block.key)}
          >
            Delete
          </button>
        </div>
      </div>

      {hasErrors && (
        <p id={errorId} className="post-block__error" role="alert">
          {messages.join(" ")}
        </p>
      )}

      <BlockFields
        block={block}
        errors={errors}
        disabled={disabled}
        describedBy={describedBy}
        autoFocus={autoFocus}
        position={position}
        onReplace={onReplace}
        onEnter={() => onParagraphEnter(index)}
      />
    </li>
  );
}

interface BlockFieldsProps {
  block: EditorBlock;
  errors: BlockErrorMap;
  disabled: boolean;
  describedBy?: string;
  autoFocus: boolean;
  position: number;
  onReplace: (key: string, block: EditorBlock) => void;
  onEnter: () => void;
}

function BlockFields({
  block,
  errors,
  disabled,
  describedBy,
  autoFocus,
  position,
  onReplace,
  onEnter,
}: BlockFieldsProps) {
  switch (block.type) {
    case "heading":
      return (
        <HeadingBlockFields
          block={block}
          errors={errors}
          disabled={disabled}
          describedBy={describedBy}
          onChange={(next) => onReplace(block.key, next)}
        />
      );
    case "paragraph":
      return (
        <RichTextParagraph
          html={block.html}
          onChange={(html) => onReplace(block.key, { ...block, html })}
          onEnter={onEnter}
          autoFocus={autoFocus}
          disabled={disabled}
          ariaLabel={`Paragraph text, block ${position}`}
          describedBy={describedBy}
          invalid={fieldHasError(errors, "html")}
        />
      );
    case "list":
      return (
        <ListBlockFields
          block={block}
          errors={errors}
          disabled={disabled}
          describedBy={describedBy}
          onChange={(next) => onReplace(block.key, next)}
        />
      );
    case "quote":
      return (
        <QuoteBlockFields
          block={block}
          errors={errors}
          disabled={disabled}
          describedBy={describedBy}
          onChange={(next) => onReplace(block.key, next)}
        />
      );
    case "image":
      return (
        <ImageBlockFields
          block={block}
          errors={errors}
          disabled={disabled}
          describedBy={describedBy}
          onChange={(next) => onReplace(block.key, next)}
        />
      );
    case "divider":
      return <hr className="post-block__divider-line" />;
  }
}

type HeadingBlock = Extract<EditorBlock, { type: "heading" }>;
type ListBlock = Extract<EditorBlock, { type: "list" }>;
type QuoteBlock = Extract<EditorBlock, { type: "quote" }>;
type ImageBlock = Extract<EditorBlock, { type: "image" }>;

interface TypeFieldsProps<T extends EditorBlock> {
  block: T;
  errors: BlockErrorMap;
  disabled: boolean;
  describedBy?: string;
  onChange: (next: T) => void;
}

function HeadingBlockFields({
  block,
  errors,
  disabled,
  describedBy,
  onChange,
}: TypeFieldsProps<HeadingBlock>) {
  return (
    <div className="post-block__row">
      <div className="post-block__field">
        <label className="post-block__label" htmlFor={`${block.key}-text`}>
          Heading text
        </label>
        <input
          id={`${block.key}-text`}
          aria-label="Heading text"
          className="post-block__input"
          type="text"
          value={block.text}
          maxLength={200}
          disabled={disabled}
          aria-invalid={fieldHasError(errors, "text") || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      </div>
      <div className="post-block__field post-block__field--narrow">
        <label className="post-block__label" htmlFor={`${block.key}-level`}>
          Level
        </label>
        <select
          id={`${block.key}-level`}
          aria-label="Level"
          className="post-block__select"
          value={block.level}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...block,
              level: Number(event.target.value) === 3 ? 3 : 2,
            })
          }
        >
          <option value={2}>Level 2</option>
          <option value={3}>Level 3</option>
        </select>
      </div>
    </div>
  );
}

function ListBlockFields({
  block,
  errors,
  disabled,
  describedBy,
  onChange,
}: TypeFieldsProps<ListBlock>) {
  const itemError = fieldHasError(errors, "items");

  function updateItems(items: EditorListItem[]) {
    onChange({ ...block, items });
  }

  return (
    <div className="post-block__stack">
      <label className="post-block__toggle">
        <input
          type="checkbox"
          checked={block.ordered}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...block, ordered: event.target.checked })
          }
        />
        <span>Ordered list</span>
      </label>
      <ul className="post-block__items">
        {block.items.map((item, itemIndex) => (
          <li key={item.key} className="post-block__item-row">
            <input
              className="post-block__input"
              type="text"
              aria-label={`List item ${itemIndex + 1}`}
              value={item.value}
              maxLength={500}
              disabled={disabled}
              aria-invalid={itemError || undefined}
              aria-describedby={describedBy}
              onChange={(event) =>
                updateItems(
                  block.items.map((candidate) =>
                    candidate.key === item.key
                      ? { ...candidate, value: event.target.value }
                      : candidate,
                  ),
                )
              }
            />
            <button
              type="button"
              className="post-block__remove-item"
              aria-label={`Remove item ${itemIndex + 1}`}
              disabled={disabled || block.items.length <= 1}
              onClick={() =>
                updateItems(
                  block.items.filter((candidate) => candidate.key !== item.key),
                )
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="post-block__add-item"
        disabled={disabled || block.items.length >= 50}
        onClick={() => updateItems([...block.items, createListItem()])}
      >
        Add item
      </button>
    </div>
  );
}

function QuoteBlockFields({
  block,
  errors,
  disabled,
  describedBy,
  onChange,
}: TypeFieldsProps<QuoteBlock>) {
  return (
    <div className="post-block__stack">
      <div className="post-block__field">
        <label className="post-block__label" htmlFor={`${block.key}-quote`}>
          Quote text
        </label>
        <textarea
          id={`${block.key}-quote`}
          aria-label="Quote text"
          className="post-block__textarea"
          rows={3}
          value={block.text}
          disabled={disabled}
          aria-invalid={fieldHasError(errors, "text") || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      </div>
      <div className="post-block__field">
        <label
          className="post-block__label"
          htmlFor={`${block.key}-attribution`}
        >
          Attribution
        </label>
        <input
          id={`${block.key}-attribution`}
          aria-label="Attribution"
          className="post-block__input"
          type="text"
          value={block.attribution}
          maxLength={120}
          placeholder="Optional"
          disabled={disabled}
          aria-invalid={fieldHasError(errors, "attribution") || undefined}
          aria-describedby={describedBy}
          onChange={(event) =>
            onChange({ ...block, attribution: event.target.value })
          }
        />
      </div>
    </div>
  );
}

function ImageBlockFields({
  block,
  errors,
  disabled,
  describedBy,
  onChange,
}: TypeFieldsProps<ImageBlock>) {
  return (
    <div className="post-block__stack">
      <div className="post-block__image">
        <img
          className="post-block__preview"
          src={block.media.urls.md}
          srcSet={`${block.media.urls.sm} 400w, ${block.media.urls.md} 800w, ${block.media.urls.lg} 1600w`}
          sizes="(max-width: 560px) 100vw, 360px"
          alt={block.alt.trim() || "Image preview"}
          width={block.media.width}
          height={block.media.height}
          loading="lazy"
          decoding="async"
        />
      </div>
      <div className="post-block__field">
        <label className="post-block__label" htmlFor={`${block.key}-alt`}>
          Alt text
        </label>
        <input
          id={`${block.key}-alt`}
          aria-label="Alt text"
          className="post-block__input"
          type="text"
          value={block.alt}
          maxLength={255}
          disabled={disabled}
          aria-invalid={fieldHasError(errors, "alt") || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange({ ...block, alt: event.target.value })}
        />
      </div>
      <div className="post-block__field">
        <label className="post-block__label" htmlFor={`${block.key}-caption`}>
          Caption
        </label>
        <input
          id={`${block.key}-caption`}
          aria-label="Caption"
          className="post-block__input"
          type="text"
          value={block.caption}
          maxLength={300}
          disabled={disabled}
          aria-invalid={fieldHasError(errors, "caption") || undefined}
          aria-describedby={describedBy}
          onChange={(event) =>
            onChange({ ...block, caption: event.target.value })
          }
        />
      </div>
    </div>
  );
}
