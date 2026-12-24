import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError, type FieldErrors } from "../../../lib/api";
import {
  createAdminPost,
  getAdminPost,
  updateAdminPost,
  uploadBlogMedia,
  type AdminPostDetail,
  type UploadedBlogMedia,
} from "../../../lib/blogAdminApi";
import BlockEditor from "./BlockEditor";
import AdminNav from "../shared/AdminNav";
import {
  buildPostPayload,
  createBlankForm,
  dataTransferHasFiles,
  formFromDetail,
  isoToLocalInput,
  localInputToIso,
  mediaFromUpload,
  partitionServerErrors,
  uploadErrorMessage,
  validatePostForm,
  type PostFormState,
} from "./adminPostModel";

import "./post-editor.css";

const NEW_TITLE = "New post — Blog admin — Paradise Roasters";
const EDIT_TITLE = "Edit post — Blog admin — Paradise Roasters";
const SAVE_FALLBACK = "We couldn't save the post. Please try again.";
const LOAD_ERROR = "We couldn't load this post. Please try again.";
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
const SLUG_HELP_NEW = "Leave empty to generate it from the title.";
const SLUG_HELP_EDIT = "Lowercase letters, numbers and hyphens.";
const PUBLISH_HELP =
  "Leave empty to keep it as a draft; a future date schedules it.";

type LoadStatus = "loading" | "success" | "error" | "notfound";

/** Sets the tab title while mounted and restores the previous one after. */
function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

function isInsideEditorCanvas(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("[data-blog-editor-canvas]") !== null
  );
}

/**
 * While the editor is mounted, stop the browser from navigating away when
 * files are dropped outside the block canvas. The canvas handles its own drops.
 */
function useWindowFileDropGuard() {
  useEffect(() => {
    function guard(event: DragEvent) {
      if (!dataTransferHasFiles(event.dataTransfer)) return;
      if (isInsideEditorCanvas(event.target)) return;
      event.preventDefault();
    }
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);
}

function parsePostId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readStatePost(state: unknown, postId: number): AdminPostDetail | null {
  if (!state || typeof state !== "object") return null;
  const candidate = (state as { post?: unknown }).post;
  if (!candidate || typeof candidate !== "object") return null;
  const post = candidate as Partial<AdminPostDetail>;
  if (post.id !== postId || !Array.isArray(post.blocks)) return null;
  return post as AdminPostDetail;
}

function readSavedFlag(state: unknown): boolean {
  if (!state || typeof state !== "object") return false;
  return (state as { saved?: unknown }).saved === true;
}

export default function AdminPostEditor() {
  const { id } = useParams<{ id?: string }>();
  const isNew = id === undefined;
  useDocumentTitle(isNew ? NEW_TITLE : EDIT_TITLE);
  useWindowFileDropGuard();

  return (
    <div className="post-editor page-bg">
      <header className="post-editor__header">
        <div className="container post-editor__header-inner">
          <AdminNav />
          <Link to="/admin/blog" className="post-editor__back">
            ← Back to Blog
          </Link>
          <h1 className="post-editor__title">
            {isNew ? "New post" : "Edit post"}
          </h1>
        </div>
      </header>

      <main className="post-editor__main">
        <div className="container">
          {isNew ? (
            <PostEditor
              postId={null}
              initialDetail={null}
              initialSaved={false}
            />
          ) : (
            <EditLoader idParam={id ?? ""} />
          )}
        </div>
      </main>
    </div>
  );
}

function EditLoader({ idParam }: { idParam: string }) {
  const postId = parsePostId(idParam);
  if (postId === null) return <PostNotFound />;
  return <EditPostLoader key={postId} postId={postId} />;
}

function EditPostLoader({ postId }: { postId: number }) {
  const location = useLocation();
  const statePost = readStatePost(location.state, postId);
  const [detail, setDetail] = useState<AdminPostDetail | null>(statePost);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(
    statePost ? "success" : "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [initialSaved] = useState(() => readSavedFlag(location.state));

  useEffect(() => {
    if (statePost && attempt === 0) return;
    const controller = new AbortController();
    let active = true;
    getAdminPost(postId, controller.signal)
      .then((loaded) => {
        if (!active) return;
        setDetail(loaded);
        setLoadStatus("success");
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setLoadStatus("notfound");
        } else {
          setLoadStatus("error");
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [postId, attempt, statePost]);

  function retry() {
    setDetail(null);
    setLoadStatus("loading");
    setAttempt((count) => count + 1);
  }

  if (loadStatus === "loading") return <PostEditorSkeleton />;
  if (loadStatus === "notfound") return <PostNotFound />;
  if (loadStatus === "error") return <PostLoadError onRetry={retry} />;
  if (detail === null) return <PostEditorSkeleton />;

  return (
    <PostEditor
      key={postId}
      postId={postId}
      initialDetail={detail}
      initialSaved={initialSaved}
    />
  );
}

interface EditorIds {
  title: string;
  titleError: string;
  slug: string;
  slugHelp: string;
  slugError: string;
  excerpt: string;
  excerptError: string;
  coverInput: string;
  coverAlt: string;
  coverAltError: string;
  coverMediaError: string;
  publish: string;
  publishHelp: string;
  publishError: string;
  featuredError: string;
}

function makeEditorIds(baseId: string): EditorIds {
  const idFor = (name: string) => `${baseId}-${name}`;
  return {
    title: idFor("title"),
    titleError: idFor("title-error"),
    slug: idFor("slug"),
    slugHelp: idFor("slug-help"),
    slugError: idFor("slug-error"),
    excerpt: idFor("excerpt"),
    excerptError: idFor("excerpt-error"),
    coverInput: idFor("cover"),
    coverAlt: idFor("cover-alt"),
    coverAltError: idFor("cover-alt-error"),
    coverMediaError: idFor("cover-media-error"),
    publish: idFor("publish"),
    publishHelp: idFor("publish-help"),
    publishError: idFor("publish-error"),
    featuredError: idFor("featured-error"),
  };
}

interface TextFieldProps {
  id: string;
  errorId: string;
  label: string;
  name: string;
  type?: "text" | "datetime-local";
  value: string;
  onChange: (value: string) => void;
  error?: string[];
  hint?: string;
  hintId?: string;
  maxLength?: number;
  disabled: boolean;
}

function TextField({
  id,
  errorId,
  label,
  name,
  type = "text",
  value,
  onChange,
  error,
  hint,
  hintId,
  maxLength,
  disabled,
}: TextFieldProps) {
  const hasError = Boolean(error && error.length > 0);
  const describedBy = hasError ? errorId : hintId;
  return (
    <div className="post-editor__field">
      <label className="post-editor__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        className={`post-editor__input${hasError ? " post-editor__input--invalid" : ""}`}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {hasError && (
        <p id={errorId} className="post-editor__field-error">
          {error?.join(" ")}
        </p>
      )}
      {!hasError && hint && (
        <p id={hintId} className="post-editor__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface MetadataHandlers {
  onTitleChange: (value: string) => void;
  onSlugChange: (value: string) => void;
  onExcerptChange: (value: string) => void;
  onFeaturedChange: (value: boolean) => void;
  onPublishDateChange: (value: string) => void;
}

interface MetadataSectionProps {
  form: PostFormState;
  fieldErrors: FieldErrors;
  saving: boolean;
  isNew: boolean;
  ids: EditorIds;
  handlers: MetadataHandlers;
}

function MetadataSection({
  form,
  fieldErrors,
  saving,
  isNew,
  ids,
  handlers,
}: MetadataSectionProps) {
  const excerptErrors = fieldErrors.excerpt;
  const featuredErrors = fieldErrors.is_featured;
  const hasExcerptError = Boolean(excerptErrors && excerptErrors.length > 0);
  const hasFeaturedError = Boolean(featuredErrors && featuredErrors.length > 0);

  return (
    <section className="post-editor__meta" aria-label="Post details">
      <TextField
        id={ids.title}
        errorId={ids.titleError}
        label="Title"
        name="title"
        value={form.title}
        onChange={handlers.onTitleChange}
        error={fieldErrors.title}
        maxLength={200}
        disabled={saving}
      />
      <TextField
        id={ids.slug}
        errorId={ids.slugError}
        label="Slug"
        name="slug"
        value={form.slug}
        onChange={handlers.onSlugChange}
        error={fieldErrors.slug}
        hint={isNew ? SLUG_HELP_NEW : SLUG_HELP_EDIT}
        hintId={ids.slugHelp}
        maxLength={200}
        disabled={saving}
      />
      <div className="post-editor__field">
        <label className="post-editor__label" htmlFor={ids.excerpt}>
          Excerpt
        </label>
        <textarea
          id={ids.excerpt}
          name="excerpt"
          className={`post-editor__textarea${hasExcerptError ? " post-editor__input--invalid" : ""}`}
          rows={3}
          maxLength={300}
          value={form.excerpt}
          disabled={saving}
          aria-invalid={hasExcerptError || undefined}
          aria-describedby={hasExcerptError ? ids.excerptError : undefined}
          onChange={(event) => handlers.onExcerptChange(event.target.value)}
        />
        <div className="post-editor__excerpt-footer">
          {hasExcerptError && (
            <p id={ids.excerptError} className="post-editor__field-error">
              {excerptErrors?.join(" ")}
            </p>
          )}
          <span className="post-editor__counter">
            {form.excerpt.length}/300
          </span>
        </div>
      </div>
      <TextField
        id={ids.publish}
        errorId={ids.publishError}
        label="Publish date"
        name="published_at"
        type="datetime-local"
        value={isoToLocalInput(form.publishedAt)}
        onChange={handlers.onPublishDateChange}
        error={fieldErrors.published_at}
        hint={PUBLISH_HELP}
        hintId={ids.publishHelp}
        disabled={saving}
      />
      <label className="post-editor__checkbox">
        <input
          type="checkbox"
          name="is_featured"
          checked={form.isFeatured}
          disabled={saving}
          aria-invalid={hasFeaturedError || undefined}
          aria-describedby={hasFeaturedError ? ids.featuredError : undefined}
          onChange={(event) => handlers.onFeaturedChange(event.target.checked)}
        />
        <span>Featured</span>
      </label>
      {hasFeaturedError && (
        <p id={ids.featuredError} className="post-editor__field-error">
          {featuredErrors?.join(" ")}
        </p>
      )}
    </section>
  );
}

interface CoverHandlers {
  onCoverAltChange: (value: string) => void;
  onRemoveCover: () => void;
}

interface CoverSectionProps {
  form: PostFormState;
  fieldErrors: FieldErrors;
  saving: boolean;
  coverUploading: boolean;
  coverError: string | null;
  ids: EditorIds;
  handlers: CoverHandlers;
  onCoverChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function CoverSection({
  form,
  fieldErrors,
  saving,
  coverUploading,
  coverError,
  ids,
  handlers,
  onCoverChange,
}: CoverSectionProps) {
  const coverMediaErrors = fieldErrors.cover_media_id;
  const coverAltErrors = fieldErrors.cover_alt;
  const hasCoverMediaError = Boolean(
    coverMediaErrors && coverMediaErrors.length > 0,
  );
  const uploadDisabled = saving || coverUploading;

  return (
    <section className="post-editor__meta" aria-label="Cover image">
      <div className="post-editor__field">
        <span className="post-editor__label">Cover image</span>
        <div className="post-editor__cover">
          {form.cover && (
            <img
              className="post-editor__cover-preview"
              src={form.cover.urls.md}
              srcSet={`${form.cover.urls.sm} 400w, ${form.cover.urls.md} 800w, ${form.cover.urls.lg} 1600w`}
              sizes="(max-width: 560px) 100vw, 320px"
              alt={form.coverAlt.trim() || "Cover preview"}
              width={form.cover.width}
              height={form.cover.height}
              decoding="async"
            />
          )}
          <div className="post-editor__cover-controls">
            <input
              id={ids.coverInput}
              type="file"
              className="post-editor__visually-hidden"
              accept={IMAGE_ACCEPT}
              disabled={uploadDisabled}
              aria-describedby={
                hasCoverMediaError ? ids.coverMediaError : undefined
              }
              onChange={onCoverChange}
            />
            <label
              htmlFor={ids.coverInput}
              className={`post-editor__upload${uploadDisabled ? " post-editor__upload--disabled" : ""}`}
            >
              Upload cover
            </label>
            {form.cover && (
              <button
                type="button"
                className="post-editor__button post-editor__button--secondary"
                disabled={saving}
                onClick={handlers.onRemoveCover}
              >
                Remove cover
              </button>
            )}
            {coverUploading && (
              <p className="post-editor__uploading" role="status">
                Uploading…
              </p>
            )}
          </div>
        </div>
        {hasCoverMediaError && (
          <p id={ids.coverMediaError} className="post-editor__field-error">
            {coverMediaErrors?.join(" ")}
          </p>
        )}
        {coverError && (
          <p className="post-editor__alert" role="alert">
            {coverError}
          </p>
        )}
      </div>
      <TextField
        id={ids.coverAlt}
        errorId={ids.coverAltError}
        label="Cover alt text"
        name="cover_alt"
        value={form.coverAlt}
        onChange={handlers.onCoverAltChange}
        error={coverAltErrors}
        maxLength={255}
        disabled={saving}
      />
    </section>
  );
}

interface PostActionsProps {
  saving: boolean;
  publishedSlug: string | null;
  statusMessage: string | null;
  generalError: string | null;
  onPublish: () => void;
}

function PostActions({
  saving,
  publishedSlug,
  statusMessage,
  generalError,
  onPublish,
}: PostActionsProps) {
  return (
    <>
      <div className="post-editor__actions">
        <button type="submit" className="post-editor__button" disabled={saving}>
          Save
        </button>
        <button
          type="button"
          className="post-editor__button post-editor__button--secondary"
          disabled={saving}
          onClick={onPublish}
        >
          Publish now
        </button>
        {publishedSlug !== null && (
          <a
            className="post-editor__view"
            href={`/blogs/${publishedSlug}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            View post
          </a>
        )}
      </div>
      {statusMessage && (
        <p className="post-editor__status" role="status">
          {statusMessage}
        </p>
      )}
      {generalError && (
        <p className="post-editor__alert" role="alert">
          {generalError}
        </p>
      )}
    </>
  );
}

interface PostEditorProps {
  postId: number | null;
  initialDetail: AdminPostDetail | null;
  initialSaved: boolean;
}

function PostEditor({ postId, initialDetail, initialSaved }: PostEditorProps) {
  const navigate = useNavigate();
  const baseId = useId();
  const ids = makeEditorIds(baseId);
  const savingRef = useRef(false);
  const [form, setForm] = useState<PostFormState>(() =>
    initialDetail ? formFromDetail(initialDetail) : createBlankForm(),
  );
  const [savedPost, setSavedPost] = useState<AdminPostDetail | null>(
    initialDetail,
  );
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialSaved ? "Post saved." : null,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  function clearFieldError(key: string) {
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function clearFieldErrors(keys: string[]) {
    const keySet = new Set(keys);
    setFieldErrors((current) => {
      let changed = false;
      const next: FieldErrors = {};
      for (const [key, value] of Object.entries(current)) {
        if (keySet.has(key)) {
          changed = true;
          continue;
        }
        next[key] = value;
      }
      return changed ? next : current;
    });
  }

  function clearBlockFieldErrors() {
    setFieldErrors((current) => {
      let changed = false;
      const next: FieldErrors = {};
      for (const [key, value] of Object.entries(current)) {
        if (key.startsWith("blocks.")) {
          changed = true;
          continue;
        }
        next[key] = value;
      }
      return changed ? next : current;
    });
  }

  function updateForm(patch: Partial<PostFormState>, errorKey?: string) {
    setForm((current) => ({ ...current, ...patch }));
    setStatusMessage(null);
    if (errorKey) clearFieldError(errorKey);
  }

  function handleBlocksChange(blocks: PostFormState["blocks"]) {
    setForm((current) => ({ ...current, blocks }));
    setStatusMessage(null);
    clearBlockFieldErrors();
  }

  async function handleCoverChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = "";
    if (!file) return;
    setCoverError(null);
    setCoverUploading(true);
    let uploaded: UploadedBlogMedia | null = null;
    try {
      uploaded = await uploadBlogMedia(file);
    } catch (caught) {
      setCoverError(uploadErrorMessage(caught));
    }
    setCoverUploading(false);
    if (uploaded) {
      const media = uploaded;
      setForm((current) => ({
        ...current,
        coverMediaId: media.id,
        cover: mediaFromUpload(media),
      }));
      setStatusMessage(null);
      clearFieldError("cover_media_id");
      clearFieldError("cover_alt");
    }
  }

  function handleRemoveCover() {
    setForm((current) => ({
      ...current,
      coverMediaId: null,
      cover: null,
      coverAlt: "",
    }));
    setCoverError(null);
    setStatusMessage(null);
    clearFieldErrors(["cover_media_id", "cover_alt"]);
  }

  function applySaveError(caught: unknown) {
    if (
      caught instanceof ApiError &&
      caught.status === 422 &&
      caught.errors &&
      Object.keys(caught.errors).length > 0
    ) {
      const { fields, general } = partitionServerErrors(caught.errors);
      setFieldErrors(fields);
      if (general.length > 0) {
        setGeneralError(general.join(" "));
      } else if (Object.keys(fields).length === 0) {
        setGeneralError(caught.message || SAVE_FALLBACK);
      }
      return;
    }
    if (caught instanceof ApiError && caught.message) {
      setGeneralError(caught.message);
    } else {
      setGeneralError(SAVE_FALLBACK);
    }
  }

  async function handleSave(mode: "save" | "publish") {
    if (savingRef.current) return;
    const validation = validatePostForm(form);
    if (Object.keys(validation).length > 0) {
      setStatusMessage(null);
      setGeneralError(null);
      setFieldErrors(validation);
      return;
    }
    const publishedOverride =
      mode === "publish" ? new Date().toISOString() : undefined;
    const payload = buildPostPayload(form, postId, publishedOverride);
    savingRef.current = true;
    setSaving(true);
    setStatusMessage(null);
    setGeneralError(null);
    setFieldErrors({});
    try {
      if (postId === null) {
        const created = await createAdminPost(payload);
        navigate(`/admin/blog/${created.id}/edit`, {
          replace: true,
          state: { post: created, saved: true },
        });
      } else {
        const updated = await updateAdminPost(postId, payload);
        setSavedPost(updated);
        setForm(formFromDetail(updated));
        setStatusMessage("Post saved.");
      }
    } catch (caught) {
      applySaveError(caught);
    }
    savingRef.current = false;
    setSaving(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSave("save");
  }

  const publishedSlug =
    savedPost !== null && savedPost.status === "published"
      ? savedPost.slug
      : null;

  const metadataHandlers: MetadataHandlers = {
    onTitleChange: (value) => updateForm({ title: value }, "title"),
    onSlugChange: (value) => updateForm({ slug: value }, "slug"),
    onExcerptChange: (value) => updateForm({ excerpt: value }, "excerpt"),
    onFeaturedChange: (value) =>
      updateForm({ isFeatured: value }, "is_featured"),
    onPublishDateChange: (value) =>
      updateForm({ publishedAt: localInputToIso(value) }, "published_at"),
  };

  const coverHandlers: CoverHandlers = {
    onCoverAltChange: (value) => updateForm({ coverAlt: value }, "cover_alt"),
    onRemoveCover: handleRemoveCover,
  };

  return (
    <form className="post-editor__form" onSubmit={handleSubmit} noValidate>
      <PostActions
        saving={saving}
        publishedSlug={publishedSlug}
        statusMessage={statusMessage}
        generalError={generalError}
        onPublish={() => {
          void handleSave("publish");
        }}
      />
      <MetadataSection
        form={form}
        fieldErrors={fieldErrors}
        saving={saving}
        isNew={postId === null}
        ids={ids}
        handlers={metadataHandlers}
      />
      <CoverSection
        form={form}
        fieldErrors={fieldErrors}
        saving={saving}
        coverUploading={coverUploading}
        coverError={coverError}
        ids={ids}
        handlers={coverHandlers}
        onCoverChange={handleCoverChange}
      />
      <section className="post-editor__blocks" aria-label="Post content">
        <h2 className="post-editor__section-title">Content blocks</h2>
        <BlockEditor
          blocks={form.blocks}
          onChange={handleBlocksChange}
          errors={fieldErrors}
          disabled={saving}
        />
      </section>
    </form>
  );
}

function PostEditorSkeleton() {
  return (
    <div
      className="post-editor__skeleton"
      role="status"
      aria-label="Loading post"
    >
      <div className="post-editor__skeleton-line post-editor__skeleton-line--short" />
      <div className="post-editor__skeleton-line" />
      <div className="post-editor__skeleton-line post-editor__skeleton-line--title" />
      <div className="post-editor__skeleton-line" />
      <div className="post-editor__skeleton-block" />
      <div className="post-editor__skeleton-block post-editor__skeleton-block--short" />
    </div>
  );
}

function PostLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="post-editor__message" role="alert">
      <p>{LOAD_ERROR}</p>
      <button type="button" className="post-editor__button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function PostNotFound() {
  return (
    <section className="post-editor__message">
      <h2 className="post-editor__message-title">Post not found</h2>
      <p>This post doesn't exist or may have been deleted.</p>
      <Link to="/admin/blog" className="post-editor__button">
        Back to Blog
      </Link>
    </section>
  );
}
