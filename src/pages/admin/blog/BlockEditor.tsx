import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent as ReactDragEvent,
} from "react";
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
  dataTransferHasFiles,
  fieldHasError,
  filesFromDataTransfer,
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

type SlotPlacement = "top" | "bottom" | "empty";
type BlockListRef = { current: EditorBlock[] };

interface UploadOutcome {
  media: UploadedBlogMedia[] | null;
  error: string | null;
}

async function requestMediaUploads(files: File[]): Promise<UploadOutcome> {
  try {
    const media = await Promise.all(files.map((file) => uploadBlogMedia(file)));
    return { media, error: null };
  } catch (caught) {
    return { media: null, error: uploadErrorMessage(caught) };
  }
}

function clampSlot(slotIndex: number, length: number): number {
  return Math.min(Math.max(slotIndex, 0), length);
}

function eventTargetElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}

function computeDropSlot(
  list: HTMLOListElement | null,
  target: Element | null,
  clientY: number,
): number {
  const slotEl = target?.closest<HTMLElement>("[data-slot-index]");
  if (slotEl) {
    const parsed = Number(slotEl.dataset.slotIndex);
    if (Number.isInteger(parsed)) return parsed;
  }
  const items = list ? (Array.from(list.children) as HTMLElement[]) : [];
  if (items.length === 0) return 0;
  const rects = items.map((item) => item.getBoundingClientRect());
  if (rects.some((rect) => rect.height > 0)) {
    for (let index = 0; index < rects.length; index += 1) {
      if (clientY < rects[index].top + rects[index].height / 2) return index;
    }
    return items.length;
  }
  const blockEl = target?.closest<HTMLElement>("[data-block-index]");
  if (blockEl) {
    const parsed = Number(blockEl.dataset.blockIndex);
    if (Number.isInteger(parsed)) return parsed;
  }
  return items.length;
}

function slotFromDragEvent(event: ReactDragEvent<HTMLDivElement>): number {
  const list = event.currentTarget.querySelector<HTMLOListElement>(
    ".block-editor__list",
  );
  return computeDropSlot(list, eventTargetElement(event.target), event.clientY);
}

function moveBlockAt(
  blocks: EditorBlock[],
  fromIndex: number,
  toIndex: number,
): EditorBlock[] | null {
  if (toIndex < 0 || toIndex >= blocks.length || fromIndex === toIndex) {
    return null;
  }
  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

function reorderBlocksForSlot(
  blocks: EditorBlock[],
  fromIndex: number,
  slotIndex: number,
): EditorBlock[] | null {
  const clamped = clampSlot(slotIndex, blocks.length);
  const targetIndex = clamped > fromIndex ? clamped - 1 : clamped;
  return moveBlockAt(blocks, fromIndex, targetIndex);
}

function insertBlocksAt(
  blocks: EditorBlock[],
  slotIndex: number,
  inserted: EditorBlock[],
): EditorBlock[] {
  const at = clampSlot(slotIndex, blocks.length);
  return [...blocks.slice(0, at), ...inserted, ...blocks.slice(at)];
}

function firstSlot(...slots: (number | null)[]): number | null {
  for (const slot of slots) {
    if (slot !== null) return slot;
  }
  return null;
}

function rootClassName(
  draggingBlock: boolean,
  draggingFiles: boolean,
  uploading: boolean,
): string {
  const classes = ["block-editor"];
  if (draggingBlock) classes.push("block-editor--dragging-block");
  if (draggingFiles) classes.push("block-editor--dragging-files");
  if (uploading) classes.push("block-editor--uploading");
  return classes.join(" ");
}

function applyMoveBlock(
  blocks: EditorBlock[],
  fromIndex: number,
  toIndex: number,
  disabled: boolean,
  onChange: (blocks: EditorBlock[]) => void,
) {
  if (disabled) return;
  const next = moveBlockAt(blocks, fromIndex, toIndex);
  if (next) onChange(next);
}

function applyReplaceBlock(
  blocks: EditorBlock[],
  key: string,
  nextBlock: EditorBlock,
  disabled: boolean,
  onChange: (blocks: EditorBlock[]) => void,
) {
  if (disabled) return;
  onChange(blocks.map((block) => (block.key === key ? nextBlock : block)));
}

function applyRemoveBlock(
  blocks: EditorBlock[],
  key: string,
  disabled: boolean,
  onChange: (blocks: EditorBlock[]) => void,
) {
  if (disabled) return;
  onChange(blocks.filter((block) => block.key !== key));
}

function applyInsertParagraphAfter(
  blocks: EditorBlock[],
  index: number,
  disabled: boolean,
  onChange: (blocks: EditorBlock[]) => void,
  onFocus: (key: string) => void,
) {
  if (disabled) return;
  const nextBlock = createBlock("paragraph");
  const next = [...blocks];
  next.splice(index + 1, 0, nextBlock);
  onChange(next);
  onFocus(nextBlock.key);
}

function useActiveRef() {
  const ref = useRef(true);
  useEffect(() => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  }, []);
  return ref;
}

function useBlockReorder(
  blocksRef: BlockListRef,
  onChange: (blocks: EditorBlock[]) => void,
) {
  const draggingKeyRef = useRef<string | null>(null);
  const dropSlotRef = useRef<number | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);

  function clearDropSlot() {
    dropSlotRef.current = null;
    setDropSlot(null);
  }

  function reset() {
    draggingKeyRef.current = null;
    setDraggingKey(null);
    clearDropSlot();
  }

  function start(
    event: ReactDragEvent<HTMLButtonElement>,
    blockKey: string,
    blocked: boolean,
  ) {
    if (blocked) {
      event.preventDefault();
      return;
    }
    draggingKeyRef.current = blockKey;
    setDraggingKey(blockKey);
    clearDropSlot();
    const transfer = event.dataTransfer;
    if (transfer && typeof transfer.setData === "function") {
      transfer.setData("text/plain", blockKey);
      transfer.effectAllowed = "move";
    }
  }

  function hover(slotIndex: number) {
    dropSlotRef.current = slotIndex;
    setDropSlot(slotIndex);
  }

  function getDropSlot(): number | null {
    return dropSlotRef.current;
  }

  function dropAt(slotIndex: number) {
    const key = draggingKeyRef.current;
    reset();
    if (key === null) return;
    const blocks = blocksRef.current;
    const fromIndex = blocks.findIndex((block) => block.key === key);
    if (fromIndex < 0) return;
    const next = reorderBlocksForSlot(blocks, fromIndex, slotIndex);
    if (next) onChange(next);
  }

  return {
    draggingKey,
    dropSlot,
    isDragging: () => draggingKeyRef.current !== null,
    getDropSlot,
    start,
    hover,
    dropAt,
    reset,
    clearDropSlot,
  };
}

function useBlockUploads(
  blocksRef: BlockListRef,
  onChange: (blocks: EditorBlock[]) => void,
  disabled: boolean,
) {
  const activeRef = useActiveRef();
  const uploadingRef = useRef(false);
  const fileSlotRef = useRef<number | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [fileSlot, setFileSlot] = useState<number | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [dropUploading, setDropUploading] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  function clearFileSlot() {
    fileSlotRef.current = null;
    setFileSlot(null);
  }

  function clearErrors() {
    setImageError(null);
    setDropError(null);
  }

  function hoverFileSlot(slotIndex: number) {
    if (uploadingRef.current) return;
    fileSlotRef.current = slotIndex;
    setFileSlot(slotIndex);
  }

  function getFileSlot(): number | null {
    return fileSlotRef.current;
  }

  function uploadFiles(files: File[], slotIndex: number) {
    if (disabled || uploadingRef.current) return;
    uploadingRef.current = true;
    const insertIndex = clampSlot(slotIndex, blocksRef.current.length);
    clearErrors();
    setDropUploading(true);
    setUploadingSlot(insertIndex);
    clearFileSlot();
    void requestMediaUploads(files).then((outcome) => {
      uploadingRef.current = false;
      if (!activeRef.current) return;
      if (outcome.media) {
        const created = outcome.media.map((media) => createImageBlock(media));
        onChange(insertBlocksAt(blocksRef.current, insertIndex, created));
      } else {
        setDropError(outcome.error);
      }
      setDropUploading(false);
      setUploadingSlot(null);
    });
  }

  function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = "";
    if (!file || uploadingRef.current) return;
    uploadingRef.current = true;
    clearErrors();
    setUploadingImage(true);
    void requestMediaUploads([file]).then((outcome) => {
      uploadingRef.current = false;
      if (!activeRef.current) return;
      setUploadingImage(false);
      if (outcome.media?.[0]) {
        onChange([...blocksRef.current, createImageBlock(outcome.media[0])]);
      } else {
        setImageError(outcome.error);
      }
    });
  }

  return {
    imageError,
    uploadingImage,
    fileSlot,
    uploadingSlot,
    dropUploading,
    dropError,
    clearErrors,
    hoverFileSlot,
    getFileSlot,
    clearFileSlot,
    uploadFiles,
    handleImageFileChange,
  };
}

interface DropHandlerArgs {
  disabled: boolean;
  reorder: ReturnType<typeof useBlockReorder>;
  uploads: ReturnType<typeof useBlockUploads>;
}

function createDropHandlers({ disabled, reorder, uploads }: DropHandlerArgs) {
  function handleSlotDragOver(
    event: ReactDragEvent<HTMLDivElement>,
    slotIndex: number,
  ) {
    if (disabled) return;
    if (reorder.isDragging()) {
      event.stopPropagation();
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      reorder.hover(slotIndex);
      return;
    }
    if (!dataTransferHasFiles(event.dataTransfer)) return;
    event.stopPropagation();
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    uploads.hoverFileSlot(slotIndex);
  }

  function handleSlotDrop(
    event: ReactDragEvent<HTMLDivElement>,
    slotIndex: number,
  ) {
    if (disabled) return;
    if (reorder.isDragging()) {
      event.stopPropagation();
      event.preventDefault();
      reorder.dropAt(slotIndex);
      return;
    }
    const files = filesFromDataTransfer(event.dataTransfer);
    if (files.length === 0) return;
    event.stopPropagation();
    event.preventDefault();
    uploads.clearFileSlot();
    void uploads.uploadFiles(files, slotIndex);
  }

  function handleCanvasDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (disabled) return;
    const slot = slotFromDragEvent(event);
    if (reorder.isDragging()) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      reorder.hover(slot);
      return;
    }
    if (!dataTransferHasFiles(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    uploads.hoverFileSlot(slot);
  }

  function handleCanvasDragLeave(event: ReactDragEvent<HTMLDivElement>) {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    reorder.clearDropSlot();
    uploads.clearFileSlot();
  }

  function handleCanvasDrop(event: ReactDragEvent<HTMLDivElement>) {
    if (disabled) return;
    const fallbackSlot = slotFromDragEvent(event);
    if (reorder.isDragging()) {
      event.preventDefault();
      reorder.dropAt(reorder.getDropSlot() ?? fallbackSlot);
      return;
    }
    const files = filesFromDataTransfer(event.dataTransfer);
    if (files.length === 0) return;
    event.preventDefault();
    const slot = uploads.getFileSlot() ?? fallbackSlot;
    uploads.clearFileSlot();
    void uploads.uploadFiles(files, slot);
  }

  return {
    handleSlotDragOver,
    handleSlotDrop,
    handleCanvasDragOver,
    handleCanvasDragLeave,
    handleCanvasDrop,
  };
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
  const [focusBlockKey, setFocusBlockKey] = useState<string | null>(null);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  const errorsByIndex = blockErrorsByIndex(errors);
  const reorder = useBlockReorder(blocksRef, onChange);
  const uploads = useBlockUploads(blocksRef, onChange, disabled);
  const handlers = createDropHandlers({ disabled, reorder, uploads });

  function moveBlock(fromIndex: number, toIndex: number) {
    applyMoveBlock(blocks, fromIndex, toIndex, disabled, onChange);
  }

  function replaceBlock(key: string, nextBlock: EditorBlock) {
    applyReplaceBlock(blocks, key, nextBlock, disabled, onChange);
  }

  function removeBlock(key: string) {
    applyRemoveBlock(blocks, key, disabled, onChange);
  }

  function insertParagraphAfter(index: number) {
    applyInsertParagraphAfter(
      blocks,
      index,
      disabled,
      onChange,
      setFocusBlockKey,
    );
  }

  function handleAddBlock() {
    if (disabled) return;
    if (selectedKind === "image") {
      uploads.clearErrors();
      imageInputRef.current?.click();
      return;
    }
    const block = createBlock(selectedKind);
    onChange([...blocks, block]);
    if (block.type === "paragraph") setFocusBlockKey(block.key);
  }

  const activeSlot = firstSlot(
    reorder.dropSlot,
    uploads.fileSlot,
    uploads.uploadingSlot,
  );
  const uploadBusy = uploads.uploadingImage || uploads.dropUploading;
  const dragDisabled = disabled || uploadBusy;
  const rootClass = rootClassName(
    reorder.draggingKey !== null,
    uploads.fileSlot !== null,
    uploads.dropUploading,
  );

  return (
    <div
      className={rootClass}
      data-blog-editor-canvas=""
      onDragOver={handlers.handleCanvasDragOver}
      onDragLeave={handlers.handleCanvasDragLeave}
      onDrop={handlers.handleCanvasDrop}
    >
      {blocks.length === 0 ? (
        <>
          <p className="block-editor__empty">
            No blocks yet. Add a block to start writing.
          </p>
          <InsertionSlot
            index={0}
            placement="empty"
            active={activeSlot === 0}
            uploading={uploads.uploadingSlot === 0}
            onDragOver={handlers.handleSlotDragOver}
            onDrop={handlers.handleSlotDrop}
          />
        </>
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
              dragDisabled={dragDisabled}
              dragging={reorder.draggingKey === block.key}
              autoFocus={focusBlockKey === block.key}
              slotBeforeActive={activeSlot === index}
              slotBeforeUploading={uploads.uploadingSlot === index}
              slotAfterActive={
                index === blocks.length - 1 && activeSlot === index + 1
              }
              slotAfterUploading={
                index === blocks.length - 1 &&
                uploads.uploadingSlot === index + 1
              }
              onReplace={replaceBlock}
              onRemove={removeBlock}
              onMove={moveBlock}
              onParagraphEnter={insertParagraphAfter}
              onBlockDragStart={(event, blockKey) =>
                reorder.start(event, blockKey, dragDisabled)
              }
              onBlockDragEnd={reorder.reset}
              onSlotDragOver={handlers.handleSlotDragOver}
              onSlotDrop={handlers.handleSlotDrop}
            />
          ))}
        </ol>
      )}

      <BlockEditorAddControls
        selectId={selectId}
        selectedKind={selectedKind}
        onSelectKind={setSelectedKind}
        onAddBlock={handleAddBlock}
        imageInputRef={imageInputRef}
        onImageFileChange={uploads.handleImageFileChange}
        disabled={disabled}
        busy={uploadBusy}
      />

      {uploadBusy && (
        <p className="block-editor__uploading" role="status">
          Uploading…
        </p>
      )}
      {uploads.imageError && (
        <p className="post-editor__alert" role="alert">
          {uploads.imageError}
        </p>
      )}
      {uploads.dropError && (
        <p className="post-editor__alert" role="alert">
          {uploads.dropError}
        </p>
      )}
    </div>
  );
}

interface BlockEditorAddControlsProps {
  selectId: string;
  selectedKind: BlockKindOption;
  onSelectKind: (kind: BlockKindOption) => void;
  onAddBlock: () => void;
  imageInputRef: { current: HTMLInputElement | null };
  onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
  busy: boolean;
}

function BlockEditorAddControls({
  selectId,
  selectedKind,
  onSelectKind,
  onAddBlock,
  imageInputRef,
  onImageFileChange,
  disabled,
  busy,
}: BlockEditorAddControlsProps) {
  return (
    <div className="block-editor__add">
      <div className="block-editor__add-field">
        <label className="post-block__label" htmlFor={selectId}>
          Block type
        </label>
        <select
          id={selectId}
          className="post-block__select"
          value={selectedKind}
          disabled={disabled || busy}
          onChange={(event) =>
            onSelectKind(event.target.value as BlockKindOption)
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
        disabled={disabled || busy}
        onClick={onAddBlock}
      >
        Add block
      </button>
      <input
        ref={imageInputRef}
        className="post-editor__visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Upload image file"
        disabled={disabled || busy}
        onChange={onImageFileChange}
      />
    </div>
  );
}

interface InsertionSlotProps {
  index: number;
  placement: SlotPlacement;
  active: boolean;
  uploading: boolean;
  onDragOver: (
    event: ReactDragEvent<HTMLDivElement>,
    slotIndex: number,
  ) => void;
  onDrop: (event: ReactDragEvent<HTMLDivElement>, slotIndex: number) => void;
}

function InsertionSlot({
  index,
  placement,
  active,
  uploading,
  onDragOver,
  onDrop,
}: InsertionSlotProps) {
  const className = [
    "block-editor__slot",
    `block-editor__slot--${placement}`,
    active ? "block-editor__slot--active" : "",
    uploading ? "block-editor__slot--uploading" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={className}
      data-slot-index={index}
      aria-hidden="true"
      onDragOver={(event) => onDragOver(event, index)}
      onDrop={(event) => onDrop(event, index)}
    />
  );
}

interface BlockItemProps {
  block: EditorBlock;
  index: number;
  total: number;
  errors: BlockErrorMap;
  disabled: boolean;
  dragDisabled: boolean;
  dragging: boolean;
  autoFocus: boolean;
  slotBeforeActive: boolean;
  slotBeforeUploading: boolean;
  slotAfterActive: boolean;
  slotAfterUploading: boolean;
  onReplace: (key: string, block: EditorBlock) => void;
  onRemove: (key: string) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onParagraphEnter: (index: number) => void;
  onBlockDragStart: (
    event: ReactDragEvent<HTMLButtonElement>,
    blockKey: string,
  ) => void;
  onBlockDragEnd: () => void;
  onSlotDragOver: (
    event: ReactDragEvent<HTMLDivElement>,
    slotIndex: number,
  ) => void;
  onSlotDrop: (
    event: ReactDragEvent<HTMLDivElement>,
    slotIndex: number,
  ) => void;
}

function BlockItem({
  block,
  index,
  total,
  errors,
  disabled,
  dragDisabled,
  dragging,
  autoFocus,
  slotBeforeActive,
  slotBeforeUploading,
  slotAfterActive,
  slotAfterUploading,
  onReplace,
  onRemove,
  onMove,
  onParagraphEnter,
  onBlockDragStart,
  onBlockDragEnd,
  onSlotDragOver,
  onSlotDrop,
}: BlockItemProps) {
  const label = blockTypeLabel(block);
  const errorId = `${block.key}-error`;
  const messages = flattenBlockErrors(errors);
  const hasErrors = messages.length > 0;
  const describedBy = hasErrors ? errorId : undefined;
  const position = index + 1;
  const itemClassName = ["post-block", dragging ? "post-block--dragging" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <li className={itemClassName} data-block-index={index}>
      <InsertionSlot
        index={index}
        placement="top"
        active={slotBeforeActive}
        uploading={slotBeforeUploading}
        onDragOver={onSlotDragOver}
        onDrop={onSlotDrop}
      />
      <div className="post-block__header">
        <div className="post-block__heading">
          <button
            type="button"
            className="post-block__handle"
            draggable={!dragDisabled}
            disabled={dragDisabled}
            aria-label="Drag to reorder block"
            title="Drag to reorder block"
            onDragStart={(event) => onBlockDragStart(event, block.key)}
            onDragEnd={onBlockDragEnd}
          >
            ⋮⋮
          </button>
          <span className="post-block__type">{label}</span>
        </div>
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
      {index === total - 1 && (
        <InsertionSlot
          index={index + 1}
          placement="bottom"
          active={slotAfterActive}
          uploading={slotAfterUploading}
          onDragOver={onSlotDragOver}
          onDrop={onSlotDrop}
        />
      )}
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
