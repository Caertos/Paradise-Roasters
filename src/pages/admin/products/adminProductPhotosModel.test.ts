import { describe, expect, it } from "vitest";
import type { AdminProductImage } from "../../../lib/productAdminApi";
import {
  addImage,
  partitionPhotoUploadErrors,
  removeImage,
  replaceImage,
  validatePhotoUpload,
} from "./adminProductPhotosModel";

function makeImage(
  overrides: Partial<AdminProductImage> & Pick<AdminProductImage, "id" | "side">,
): AdminProductImage {
  const { id, side, ...rest } = overrides;
  return {
    alt: `${side} photo ${id}`,
    is_primary: false,
    urls: {
      sm: `sm-${id}`,
      md: `md-${id}`,
      lg: `lg-${id}`,
      png: `png-${id}`,
    },
    ...rest,
    id,
    side,
  };
}

const primaryFront = makeImage({ id: 11, side: "front", is_primary: true });
const back = makeImage({ id: 12, side: "back" });
const secondFront = makeImage({ id: 13, side: "front" });
const detail = makeImage({ id: 14, side: "detail" });
const images = [primaryFront, back, secondFront, detail];

describe("validatePhotoUpload", () => {
  it("requires the file, the side and the alt text", () => {
    expect(validatePhotoUpload({ file: null, side: "", alt: "   " })).toEqual({
      file: ["Choose a photo file."],
      side: ["Choose the side for this photo."],
      alt: ["Alt text is required."],
    });
  });

  it("accepts a complete draft and rejects an alt longer than 255 characters", () => {
    const file = new File(["x"], "x.jpg", { type: "image/jpeg" });
    expect(
      validatePhotoUpload({ file, side: "front", alt: "  Bag  " }),
    ).toEqual({});
    expect(
      validatePhotoUpload({ file, side: "front", alt: "a".repeat(256) }),
    ).toEqual({ alt: ["Alt text must be 255 characters or fewer."] });
  });
});

describe("partitionPhotoUploadErrors", () => {
  it("keeps file, side and alt as field errors and the rest as general messages", () => {
    expect(
      partitionPhotoUploadErrors({
        file: ["Bad file."],
        side: ["Bad side."],
        alt: ["Bad alt."],
        images: ["Too many images."],
      }),
    ).toEqual({
      fields: { file: ["Bad file."], side: ["Bad side."], alt: ["Bad alt."] },
      general: ["Too many images."],
    });
  });
});

describe("photo list invariants", () => {
  it("appends a non-primary upload last and puts a primary upload first, demoting the old primary", () => {
    const appended = addImage(images, makeImage({ id: 15, side: "detail" }));
    expect(appended.map((item) => item.id)).toEqual([11, 12, 13, 14, 15]);

    const promoted = addImage(
      images,
      makeImage({ id: 16, side: "front", is_primary: true }),
    );
    expect(promoted.map((item) => item.id)).toEqual([16, 11, 12, 13, 14]);
    expect(
      promoted.filter((item) => item.is_primary).map((item) => item.id),
    ).toEqual([16]);
  });

  it("replaces the edited image in place and moves a new primary first", () => {
    const edited = replaceImage(images, { ...back, alt: "New back" });
    expect(edited.map((item) => item.id)).toEqual([11, 12, 13, 14]);
    expect(edited.find((item) => item.id === 12)?.alt).toBe("New back");

    const promoted = replaceImage(images, {
      ...secondFront,
      is_primary: true,
    });
    expect(promoted.map((item) => item.id)).toEqual([13, 11, 12, 14]);
    expect(
      promoted.filter((item) => item.is_primary).map((item) => item.id),
    ).toEqual([13]);
  });

  it("promotes the next front image when the primary is removed and leaves no primary without a front", () => {
    const withoutPrimary = removeImage(images, 11);
    expect(withoutPrimary.map((item) => item.id)).toEqual([13, 12, 14]);
    expect(
      withoutPrimary.filter((item) => item.is_primary).map((item) => item.id),
    ).toEqual([13]);

    expect(removeImage(images, 12).map((item) => item.id)).toEqual([
      11, 13, 14,
    ]);

    const noFront = removeImage([primaryFront, back, detail], 11);
    expect(noFront.map((item) => item.id)).toEqual([12, 14]);
    expect(noFront.some((item) => item.is_primary)).toBe(false);
  });
});
