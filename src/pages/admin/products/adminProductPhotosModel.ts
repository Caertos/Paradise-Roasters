import type { FieldErrors } from "../../../lib/api";
import type { ImageSide } from "../../../lib/catalogApi";
import type { AdminProductImage } from "../../../lib/productAdminApi";

// --- Contract constants (§3) -------------------------------------------------

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
export const PHOTO_ALT_MAX = 255;
export const PHOTO_ALT_REQUIRED = "Alt text is required.";
export const PHOTO_ALT_MAX_MESSAGE = `Alt text must be ${PHOTO_ALT_MAX} characters or fewer.`;

export const PHOTO_SIDE_LABELS: Record<ImageSide, string> = {
  front: "Front",
  back: "Back",
  detail: "Detail",
};

export const PHOTO_SIDE_OPTIONS = (
  Object.entries(PHOTO_SIDE_LABELS) as [ImageSide, string][]
).map(([value, label]) => ({ value, label }));

// --- Upload validation -------------------------------------------------------

export interface PhotoUploadDraft {
  file: File | null;
  side: ImageSide | "";
  alt: string;
}

export interface PhotoUploadFieldErrors {
  file?: string[];
  side?: string[];
  alt?: string[];
}

/** Client-side checks for the upload form; the server stays authoritative. */
export function validatePhotoUpload(
  draft: PhotoUploadDraft,
): PhotoUploadFieldErrors {
  const errors: PhotoUploadFieldErrors = {};
  if (!draft.file) errors.file = ["Choose a photo file."];
  if (draft.side === "") errors.side = ["Choose the side for this photo."];
  const alt = draft.alt.trim();
  if (alt === "") {
    errors.alt = [PHOTO_ALT_REQUIRED];
  } else if (alt.length > PHOTO_ALT_MAX) {
    errors.alt = [PHOTO_ALT_MAX_MESSAGE];
  }
  return errors;
}

/**
 * Splits a 422 `errors` object into the upload fields that have a visible
 * input and general messages that need the alert area.
 */
export function partitionPhotoUploadErrors(errors: FieldErrors): {
  fields: PhotoUploadFieldErrors;
  general: string[];
} {
  const fields: PhotoUploadFieldErrors = {};
  const general: string[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    if (key === "file" || key === "side" || key === "alt") {
      fields[key] = [...(fields[key] ?? []), ...messages];
    } else {
      general.push(...messages);
    }
  }
  return { fields, general };
}

// --- Photo list invariants ---------------------------------------------------

function withOnlyPrimary(
  images: AdminProductImage[],
  primaryId: number,
): AdminProductImage[] {
  return images.map((image) =>
    image.id !== primaryId && image.is_primary
      ? { ...image, is_primary: false }
      : image,
  );
}

/** Appends an uploaded image last, or first when the server made it primary. */
export function addImage(
  images: AdminProductImage[],
  uploaded: AdminProductImage,
): AdminProductImage[] {
  const withoutUploaded = images.filter((image) => image.id !== uploaded.id);
  if (!uploaded.is_primary) return [...images, uploaded];
  return [uploaded, ...withOnlyPrimary(withoutUploaded, uploaded.id)];
}

/**
 * Replaces an image with the server response. If it became primary, the old
 * primary is demoted and the new one moves to the front of the list.
 */
export function replaceImage(
  images: AdminProductImage[],
  updated: AdminProductImage,
): AdminProductImage[] {
  const exists = images.some((image) => image.id === updated.id);
  const replaced = exists
    ? images.map((image) => (image.id === updated.id ? updated : image))
    : [...images, updated];
  if (!updated.is_primary) return replaced;
  const others = withOnlyPrimary(
    replaced.filter((image) => image.id !== updated.id),
    updated.id,
  );
  return [updated, ...others];
}

/**
 * Removes an image. Deleting the primary promotes the next front image in
 * list order, matching the server rule (next front by sort_order, id).
 */
export function removeImage(
  images: AdminProductImage[],
  imageId: number,
): AdminProductImage[] {
  const target = images.find((image) => image.id === imageId);
  if (!target) return images;
  const remaining = images.filter((image) => image.id !== imageId);
  if (!target.is_primary) return remaining;
  const nextFront = remaining.find((image) => image.side === "front");
  if (!nextFront) return remaining;
  const promoted = { ...nextFront, is_primary: true };
  const others = withOnlyPrimary(
    remaining.filter((image) => image.id !== nextFront.id),
    promoted.id,
  );
  return [promoted, ...others];
}
