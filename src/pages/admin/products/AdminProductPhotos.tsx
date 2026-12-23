import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type KeyboardEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import { ApiError } from "../../../lib/api";
import type { ImageSide } from "../../../lib/catalogApi";
import {
  deleteAdminProductImage,
  getAdminProduct,
  updateAdminProductImage,
  uploadAdminProductImage,
  type AdminProductImage,
} from "../../../lib/productAdminApi";
import {
  PHOTO_ACCEPT,
  PHOTO_ALT_MAX,
  PHOTO_ALT_MAX_MESSAGE,
  PHOTO_ALT_REQUIRED,
  PHOTO_SIDE_LABELS,
  PHOTO_SIDE_OPTIONS,
  addImage,
  partitionPhotoUploadErrors,
  removeImage,
  replaceImage,
  validatePhotoUpload,
  type PhotoUploadFieldErrors,
} from "./adminProductPhotosModel";

const PHOTOS_HELP =
  "Use a photo with a transparent background: it looks best on the product cards. JPEG, PNG or WebP, up to 8 MB each, up to 10 photos per product.";
const UPLOAD_FALLBACK = "We couldn't upload the photo. Please try again.";
const ALT_FALLBACK = "We couldn't save the alt text. Please try again.";
const PRIMARY_FALLBACK =
  "We couldn't make this photo primary. Please try again.";
const DELETE_FALLBACK = "We couldn't delete the photo. Please try again.";
const REFRESH_WARNING =
  "We couldn't refresh the photo list. Reload the page to see the latest photo order and primary photo.";
const UPLOAD_STATUS = "Photo uploaded.";
const ALT_STATUS = "Alt text saved.";
const PRIMARY_STATUS = "Primary photo updated.";
const DELETE_STATUS = "Photo deleted.";

interface AdminProductPhotosProps {
  productId: number;
  images: AdminProductImage[];
  setImages: Dispatch<SetStateAction<AdminProductImage[]>>;
}

function actionErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) {
    const messages = caught.errors ? Object.values(caught.errors).flat() : [];
    if (messages.length > 0) return messages.join(" ");
    if (caught.message) return caught.message;
  }
  return fallback;
}

function fieldErrorMessage(messages?: string[]): string | null {
  return messages?.join(" ") ?? null;
}

function withoutUploadFieldError(
  errors: PhotoUploadFieldErrors,
  key: keyof PhotoUploadFieldErrors,
): PhotoUploadFieldErrors {
  if (!(key in errors)) return errors;
  const next = { ...errors };
  delete next[key];
  return next;
}

function firstFileOf(files: FileList | null): File | null {
  return files?.[0] ?? null;
}

interface UploadFailure {
  fields: PhotoUploadFieldErrors;
  message: string | null;
}

function resolveUploadFailure(caught: unknown): UploadFailure {
  if (
    caught instanceof ApiError &&
    caught.status === 422 &&
    caught.errors &&
    Object.keys(caught.errors).length > 0
  ) {
    const { fields, general } = partitionPhotoUploadErrors(caught.errors);
    if (general.length > 0) {
      return { fields, message: general.join(" ") };
    }
    if (Object.keys(fields).length === 0) {
      return { fields, message: caught.message || UPLOAD_FALLBACK };
    }
    return { fields, message: null };
  }
  return {
    fields: {},
    message:
      caught instanceof ApiError && caught.message
        ? caught.message
        : UPLOAD_FALLBACK,
  };
}

/**
 * Photos section of the product editor: upload, edit alt text, make a front
 * photo primary, and delete with inline confirmation.
 */
export default function AdminProductPhotos({
  productId,
  images,
  setImages,
}: AdminProductPhotosProps) {
  const baseId = useId();
  const ids = {
    title: `${baseId}-title`,
    hint: `${baseId}-hint`,
  };
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);

  async function refreshImages(): Promise<void> {
    try {
      const refreshed = await getAdminProduct(productId);
      setImages(refreshed.images);
      setRefreshWarning(null);
    } catch {
      setRefreshWarning(REFRESH_WARNING);
    }
  }

  return (
    <section
      className="product-editor__section product-photos"
      aria-labelledby={ids.title}
    >
      <h2 id={ids.title} className="product-editor__section-title">
        Photos
      </h2>
      <p id={ids.hint} className="product-editor__hint">
        {PHOTOS_HELP}
      </p>

      <PhotoUploadForm
        productId={productId}
        setImages={setImages}
        hintId={ids.hint}
        statusMessage={statusMessage}
        onStatusMessage={setStatusMessage}
      />

      {refreshWarning && (
        <p className="product-editor__warning" role="alert">
          {refreshWarning}
        </p>
      )}

      {images.length === 0 ? (
        <p className="product-photos__empty">No photos yet.</p>
      ) : (
        <ul className="product-photos__list" aria-label="Product photos">
          {images.map((image) => (
            <PhotoCard
              key={image.id}
              productId={productId}
              image={image}
              setImages={setImages}
              onAnnounce={(message) => setStatusMessage(message)}
              onRefreshImages={refreshImages}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface PhotoUploadFormProps {
  productId: number;
  setImages: Dispatch<SetStateAction<AdminProductImage[]>>;
  hintId: string;
  statusMessage: string | null;
  onStatusMessage: (message: string | null) => void;
}

function PhotoUploadForm({
  productId,
  setImages,
  hintId,
  statusMessage,
  onStatusMessage,
}: PhotoUploadFormProps) {
  const baseId = useId();
  const ids = {
    file: `${baseId}-file`,
    fileError: `${baseId}-file-error`,
    side: `${baseId}-side`,
    sideError: `${baseId}-side-error`,
    alt: `${baseId}-alt`,
    altError: `${baseId}-alt-error`,
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const uploadingRef = useRef(false);
  const [side, setSide] = useState<ImageSide | "">("");
  const [alt, setAlt] = useState("");
  const [fieldErrors, setFieldErrors] = useState<PhotoUploadFieldErrors>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const fileError = fieldErrorMessage(fieldErrors.file);
  const sideError = fieldErrorMessage(fieldErrors.side);
  const altError = fieldErrorMessage(fieldErrors.alt);

  function clearFieldError(key: keyof PhotoUploadFieldErrors) {
    setFieldErrors((current) => withoutUploadFieldError(current, key));
  }

  async function submitUpload() {
    if (uploadingRef.current) return;
    const file = fileRef.current;
    const validation = validatePhotoUpload({ file, side, alt });
    if (Object.keys(validation).length > 0) {
      setFieldErrors(validation);
      setUploadError(null);
      onStatusMessage(null);
      return;
    }
    if (file === null || side === "") return;

    uploadingRef.current = true;
    setUploading(true);
    setFieldErrors({});
    setUploadError(null);
    onStatusMessage(null);
    try {
      const uploaded = await uploadAdminProductImage(productId, {
        file,
        side,
        alt: alt.trim(),
      });
      setImages((current) => addImage(current, uploaded));
      fileRef.current = null;
      setSide("");
      setAlt("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      onStatusMessage(UPLOAD_STATUS);
    } catch (caught) {
      const outcome = resolveUploadFailure(caught);
      setFieldErrors(outcome.fields);
      setUploadError(outcome.message);
    }
    uploadingRef.current = false;
    setUploading(false);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    fileRef.current = firstFileOf(event.target.files);
    clearFieldError("file");
    setUploadError(null);
  }

  function handleSideChange(event: ChangeEvent<HTMLSelectElement>) {
    setSide(event.target.value as ImageSide | "");
    clearFieldError("side");
    setUploadError(null);
  }

  function handleAltChange(event: ChangeEvent<HTMLInputElement>) {
    setAlt(event.target.value);
    clearFieldError("alt");
    setUploadError(null);
  }

  function handleUploadKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void submitUpload();
  }

  return (
    <>
      <div
        className="product-photos__upload"
        role="group"
        aria-label="Add a photo"
      >
        <h3 className="product-photos__subtitle">Add a photo</h3>
        <div className="product-photos__upload-grid">
          <PhotoFileField
            id={ids.file}
            errorId={ids.fileError}
            hintId={hintId}
            error={fileError}
            disabled={uploading}
            inputRef={fileInputRef}
            onChange={handleFileChange}
          />
          <PhotoSideField
            id={ids.side}
            errorId={ids.sideError}
            error={sideError}
            value={side}
            disabled={uploading}
            onChange={handleSideChange}
          />
          <PhotoAltField
            id={ids.alt}
            errorId={ids.altError}
            hintId={hintId}
            error={altError}
            value={alt}
            disabled={uploading}
            onChange={handleAltChange}
            onKeyDown={handleUploadKeyDown}
          />
          <div className="product-photos__upload-actions">
            <button
              type="button"
              className="product-editor__button"
              disabled={uploading}
              onClick={() => void submitUpload()}
            >
              Upload photo
            </button>
          </div>
        </div>
      </div>

      {uploading && (
        <p className="product-editor__status" role="status">
          Uploading photo…
        </p>
      )}
      {!uploading && statusMessage && (
        <p className="product-editor__status" role="status">
          {statusMessage}
        </p>
      )}
      {uploadError && (
        <p className="product-editor__alert" role="alert">
          {uploadError}
        </p>
      )}
    </>
  );
}

function UploadFieldError({
  id,
  message,
}: {
  id: string;
  message: string | null;
}) {
  if (!message) return null;
  return (
    <p id={id} className="product-editor__field-error">
      {message}
    </p>
  );
}

interface PhotoFileFieldProps {
  id: string;
  errorId: string;
  hintId: string;
  error: string | null;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function PhotoFileField({
  id,
  errorId,
  hintId,
  error,
  disabled,
  inputRef,
  onChange,
}: PhotoFileFieldProps) {
  return (
    <div className="product-editor__field">
      <label className="product-editor__label" htmlFor={id}>
        Photo file
      </label>
      <input
        ref={inputRef}
        id={id}
        name="file"
        type="file"
        className={`product-photos__file${error ? " product-editor__input--invalid" : ""}`}
        accept={PHOTO_ACCEPT}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hintId}
        onChange={onChange}
      />
      <UploadFieldError id={errorId} message={error} />
    </div>
  );
}

interface PhotoSideFieldProps {
  id: string;
  errorId: string;
  error: string | null;
  value: ImageSide | "";
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
}

function PhotoSideField({
  id,
  errorId,
  error,
  value,
  disabled,
  onChange,
}: PhotoSideFieldProps) {
  return (
    <div className="product-editor__field">
      <label className="product-editor__label" htmlFor={id}>
        Side
      </label>
      <select
        id={id}
        name="side"
        className={`product-editor__input product-editor__select${error ? " product-editor__input--invalid" : ""}`}
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={onChange}
      >
        <option value="">Select a side</option>
        {PHOTO_SIDE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <UploadFieldError id={errorId} message={error} />
    </div>
  );
}

interface PhotoAltFieldProps {
  id: string;
  errorId: string;
  hintId: string;
  error: string | null;
  value: string;
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

function PhotoAltField({
  id,
  errorId,
  hintId,
  error,
  value,
  disabled,
  onChange,
  onKeyDown,
}: PhotoAltFieldProps) {
  return (
    <div className="product-editor__field">
      <label className="product-editor__label" htmlFor={id}>
        Alt text
      </label>
      <input
        id={id}
        name="alt"
        type="text"
        className={`product-editor__input${error ? " product-editor__input--invalid" : ""}`}
        value={value}
        maxLength={PHOTO_ALT_MAX}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hintId}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      <UploadFieldError id={errorId} message={error} />
    </div>
  );
}

interface PhotoCardProps {
  productId: number;
  image: AdminProductImage;
  setImages: Dispatch<SetStateAction<AdminProductImage[]>>;
  onAnnounce: (message: string) => void;
  onRefreshImages: () => Promise<void>;
}

function PhotoCard({
  productId,
  image,
  setImages,
  onAnnounce,
  onRefreshImages,
}: PhotoCardProps) {
  const altId = useId();
  const altErrorId = `${altId}-error`;
  const busyRef = useRef(false);
  const [altDraft, setAltDraft] = useState(image.alt);
  const [altError, setAltError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"alt" | "primary" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const disabled = busy !== null;

  function applyAltError(caught: unknown) {
    if (caught instanceof ApiError && caught.status === 422 && caught.errors) {
      const altMessages: string[] = [];
      const general: string[] = [];
      for (const [key, messages] of Object.entries(caught.errors)) {
        if (key === "alt") altMessages.push(...messages);
        else general.push(...messages);
      }
      if (altMessages.length > 0) setAltError(altMessages.join(" "));
      if (general.length > 0) {
        setActionError(general.join(" "));
      } else if (altMessages.length === 0) {
        setActionError(caught.message || ALT_FALLBACK);
      }
      return;
    }
    setActionError(
      caught instanceof ApiError && caught.message
        ? caught.message
        : ALT_FALLBACK,
    );
  }

  async function saveAlt() {
    if (busyRef.current) return;
    const trimmed = altDraft.trim();
    if (trimmed === "") {
      setAltError(PHOTO_ALT_REQUIRED);
      return;
    }
    if (trimmed.length > PHOTO_ALT_MAX) {
      setAltError(PHOTO_ALT_MAX_MESSAGE);
      return;
    }
    busyRef.current = true;
    setBusy("alt");
    setAltError(null);
    setActionError(null);
    try {
      const updated = await updateAdminProductImage(productId, image.id, {
        alt: trimmed,
      });
      setImages((current) => replaceImage(current, updated));
      setAltDraft(updated.alt);
      onAnnounce(ALT_STATUS);
    } catch (caught) {
      applyAltError(caught);
    }
    busyRef.current = false;
    setBusy(null);
  }

  function handleAltKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void saveAlt();
  }

  async function handleMakePrimary() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("primary");
    setActionError(null);
    try {
      const updated = await updateAdminProductImage(productId, image.id, {
        is_primary: true,
      });
      setImages((current) => replaceImage(current, updated));
      onAnnounce(PRIMARY_STATUS);
      await onRefreshImages();
    } catch (caught) {
      setActionError(actionErrorMessage(caught, PRIMARY_FALLBACK));
    }
    busyRef.current = false;
    setBusy(null);
  }

  async function handleConfirmDelete() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("delete");
    setConfirming(false);
    setActionError(null);
    try {
      await deleteAdminProductImage(productId, image.id);
      setImages((current) => removeImage(current, image.id));
      onAnnounce(DELETE_STATUS);
      if (image.is_primary) await onRefreshImages();
    } catch (caught) {
      setActionError(actionErrorMessage(caught, DELETE_FALLBACK));
    }
    busyRef.current = false;
    setBusy(null);
  }

  return (
    <li className="product-photo" aria-label={`Photo ${image.id}`}>
      <div className="product-photo__media">
        <img
          className="product-photo__preview"
          src={image.urls.sm}
          srcSet={`${image.urls.sm} 400w, ${image.urls.md} 800w`}
          sizes="(max-width: 560px) 7rem, 5rem"
          alt={image.alt}
          loading="lazy"
          decoding="async"
        />
      </div>

      <div className="product-photo__body">
        <div className="product-photo__meta">
          <span className="product-photo__side">
            {PHOTO_SIDE_LABELS[image.side]}
          </span>
          {image.is_primary && (
            <span className="product-photo__primary">Primary</span>
          )}
        </div>

        <div className="product-photo__alt">
          <label className="product-editor__label" htmlFor={altId}>
            Alt text for photo {image.id}
          </label>
          <div className="product-photo__alt-row">
            <input
              id={altId}
              name={`alt-${image.id}`}
              type="text"
              className={`product-editor__input${altError ? " product-editor__input--invalid" : ""}`}
              value={altDraft}
              maxLength={PHOTO_ALT_MAX}
              disabled={disabled}
              aria-invalid={altError ? true : undefined}
              aria-describedby={altError ? altErrorId : undefined}
              onChange={(event) => {
                setAltDraft(event.target.value);
                if (altError) setAltError(null);
              }}
              onKeyDown={handleAltKeyDown}
            />
            <button
              type="button"
              className="product-photo__action"
              disabled={disabled}
              aria-label={`Save alt: photo ${image.id}`}
              onClick={() => void saveAlt()}
            >
              Save alt
            </button>
          </div>
          {altError && (
            <p id={altErrorId} className="product-editor__field-error">
              {altError}
            </p>
          )}
        </div>

        <div className="product-photo__actions">
          {image.side === "front" && !image.is_primary && (
            <button
              type="button"
              className="product-photo__action"
              disabled={disabled}
              aria-label={`Make primary: photo ${image.id}`}
              onClick={() => void handleMakePrimary()}
            >
              Make primary
            </button>
          )}
          {confirming ? (
            <div
              className="product-photo__confirm"
              role="group"
              aria-label={`Confirm delete photo ${image.id}`}
            >
              <button
                type="button"
                className="product-photo__action product-photo__action--confirm"
                disabled={disabled}
                aria-label={`Confirm delete photo ${image.id}`}
                onClick={() => void handleConfirmDelete()}
              >
                Confirm delete
              </button>
              <button
                type="button"
                className="product-photo__action"
                disabled={disabled}
                aria-label={`Cancel delete photo ${image.id}`}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="product-photo__action"
              disabled={disabled}
              aria-label={`Delete photo ${image.id}`}
              onClick={() => {
                setActionError(null);
                setConfirming(true);
              }}
            >
              Delete
            </button>
          )}
        </div>

        {actionError && (
          <p className="product-photo__error" role="alert">
            {actionError}
          </p>
        )}
      </div>
    </li>
  );
}
