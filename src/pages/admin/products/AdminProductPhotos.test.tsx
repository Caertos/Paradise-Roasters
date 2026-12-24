import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../lib/api";
import {
  createAdminProduct,
  deleteAdminProductImage,
  getAdminProduct,
  listAdminCategories,
  updateAdminProduct,
  updateAdminProductImage,
  uploadAdminProductImage,
  type AdminCategory,
  type AdminProduct,
  type AdminProductImage,
} from "../../../lib/productAdminApi";
import AdminProductEditor from "./AdminProductEditor";

vi.mock("../../../lib/productAdminApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/productAdminApi")>();
  return {
    ...actual,
    listAdminCategories: vi.fn(),
    getAdminProduct: vi.fn(),
    createAdminProduct: vi.fn(),
    updateAdminProduct: vi.fn(),
    uploadAdminProductImage: vi.fn(),
    updateAdminProductImage: vi.fn(),
    deleteAdminProductImage: vi.fn(),
  };
});

const listAdminCategoriesMock = vi.mocked(listAdminCategories);
const getAdminProductMock = vi.mocked(getAdminProduct);
const createAdminProductMock = vi.mocked(createAdminProduct);
const updateAdminProductMock = vi.mocked(updateAdminProduct);
const uploadAdminProductImageMock = vi.mocked(uploadAdminProductImage);
const updateAdminProductImageMock = vi.mocked(updateAdminProductImage);
const deleteAdminProductImageMock = vi.mocked(deleteAdminProductImage);

const categories: AdminCategory[] = [
  { id: 1, slug: "coffee", name: "Coffee", is_active: true },
];

function makeImage(
  overrides: Partial<AdminProductImage> & Pick<AdminProductImage, "id" | "side">,
): AdminProductImage {
  const { id, side, ...rest } = overrides;
  return {
    alt: `${side} photo ${id}`,
    is_primary: false,
    urls: {
      sm: `http://api.test/storage/products/media/p${id}/photo-400.webp`,
      md: `http://api.test/storage/products/media/p${id}/photo-800.webp`,
      lg: `http://api.test/storage/products/media/p${id}/photo-1600.webp`,
      png: `http://api.test/storage/products/media/p${id}/photo-1600.png`,
    },
    ...rest,
    id,
    side,
  };
}

const frontPrimary = makeImage({
  id: 11,
  side: "front",
  alt: "Front of bag",
  is_primary: true,
});
const backPhoto = makeImage({ id: 12, side: "back", alt: "Back of bag" });
const secondFront = makeImage({ id: 13, side: "front", alt: "Second front" });
const detailPhoto = makeImage({ id: 14, side: "detail", alt: "Beans close-up" });

const baseProduct: AdminProduct = {
  id: 5,
  category_id: 1,
  name: "Ethiopia Yirgacheffe",
  subtitle: null,
  slug: "ethiopia-yirgacheffe",
  sku: "ETH-YIR",
  tagline: null,
  description: "A bright washed coffee.",
  price_cents: 1899,
  currency: "USD",
  stock: 12,
  weight_grams: 340,
  roast_level: "light",
  grind: "whole_bean",
  process: null,
  varietal: null,
  origin: null,
  altitude_ft: null,
  tasting_notes: null,
  tasting_summary: null,
  is_active: true,
  is_featured: false,
  sort_order: 0,
  is_visible: true,
  images: [],
  updated_at: "2026-12-01T10:00:00Z",
};

const productWithPhotos: AdminProduct = {
  ...baseProduct,
  images: [frontPrimary, backPhoto, secondFront, detailPhoto],
};

function renderEditor(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/products/new" element={<AdminProductEditor />} />
        <Route
          path="/admin/products/:id/edit"
          element={<AdminProductEditor />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function renderPhotoEditor(product: AdminProduct = productWithPhotos) {
  getAdminProductMock.mockResolvedValueOnce(product);
  const result = renderEditor("/admin/products/5/edit");
  await screen.findByLabelText("Name");
  return result;
}

function photosList(): HTMLElement {
  return screen.getByRole("list", { name: "Product photos" });
}

function photoIds(): number[] {
  return within(photosList())
    .getAllByRole("listitem")
    .map((item) =>
      Number(item.getAttribute("aria-label")?.replace("Photo ", "")),
    );
}

function photoCard(id: number): HTMLElement {
  const item = within(photosList())
    .getAllByRole("listitem")
    .find((element) => element.getAttribute("aria-label") === `Photo ${id}`);
  if (!item) throw new Error(`No photo card found for id ${id}.`);
  return item;
}

beforeEach(() => {
  vi.clearAllMocks();
  listAdminCategoriesMock.mockResolvedValue(categories);
  getAdminProductMock.mockResolvedValue(productWithPhotos);
  createAdminProductMock.mockResolvedValue(productWithPhotos);
  updateAdminProductMock.mockResolvedValue(productWithPhotos);
  uploadAdminProductImageMock.mockResolvedValue(
    makeImage({ id: 99, side: "back", alt: "Uploaded" }),
  );
  updateAdminProductImageMock.mockImplementation(async (_productId, imageId, payload) => {
    const current = productWithPhotos.images.find((item) => item.id === imageId);
    if (!current) throw new Error(`Unknown image id ${imageId}`);
    return { ...current, ...payload } as AdminProductImage;
  });
  deleteAdminProductImageMock.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("AdminProductEditor — photos", () => {
  it("renders the photos section on edit with previews, side labels, primary badge, alt editor, actions and helper copy", async () => {
    await renderPhotoEditor();

    expect(
      screen.getByRole("heading", { level: 2, name: "Photos" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/transparent background/i)).toBeInTheDocument();
    expect(
      screen.getByText(/JPEG, PNG or WebP, up to 8 MB/i),
    ).toBeInTheDocument();

    const fileInput = screen.getByLabelText("Photo file");
    expect(fileInput).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp",
    );
    expect(fileInput).toHaveAttribute("type", "file");
    expect(screen.getByLabelText("Side")).toBeInTheDocument();
    expect(screen.getByLabelText("Alt text")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("img", { name: "Front of bag" })).toHaveAttribute(
      "src",
      frontPrimary.urls.sm,
    );
    expect(screen.getByRole("img", { name: "Back of bag" })).toBeInTheDocument();
    expect(photoIds()).toEqual([11, 12, 13, 14]);

    const card11 = photoCard(11);
    expect(within(card11).getByText("Front")).toBeInTheDocument();
    expect(within(card11).getByText("Primary")).toBeInTheDocument();
    expect(
      within(card11).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();

    expect(within(photoCard(12)).getByText("Back")).toBeInTheDocument();
    expect(within(photoCard(12)).queryByText("Primary")).not.toBeInTheDocument();
    expect(
      within(photoCard(12)).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();

    expect(
      within(photoCard(13)).getByRole("button", {
        name: "Make primary: photo 13",
      }),
    ).toBeInTheDocument();

    expect(within(photoCard(14)).getByText("Detail")).toBeInTheDocument();
    expect(
      within(photoCard(14)).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();

    expect(screen.getByLabelText("Alt text for photo 11")).toHaveValue(
      "Front of bag",
    );
    expect(
      screen.getByRole("button", { name: "Save alt: photo 12" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Delete photo 12" }),
    ).toBeInTheDocument();
  });

  it("validates the upload form, sends the file, side and alt, then shows the new photo and keeps the existing ones", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    const uploadButton = screen.getByRole("button", { name: "Upload photo" });

    await user.click(uploadButton);

    expect(uploadAdminProductImageMock).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a photo file.")).toBeInTheDocument();
    expect(
      screen.getByText("Choose the side for this photo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Alt text is required.")).toBeInTheDocument();
    expect(screen.getByLabelText("Photo file")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Alt text")).toHaveAccessibleDescription(
      "Alt text is required.",
    );
    expect(photoIds()).toEqual([11, 12, 13, 14]);

    const file = new File(["jpeg-bytes"], "bag.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Photo file"), file);
    await user.selectOptions(screen.getByLabelText("Side"), "back");
    await user.type(screen.getByLabelText("Alt text"), "  Brewed cup  ");

    const uploaded = makeImage({
      id: 15,
      side: "back",
      alt: "Brewed cup",
    });
    uploadAdminProductImageMock.mockResolvedValueOnce(uploaded);
    await user.click(uploadButton);

    expect(uploadAdminProductImageMock).toHaveBeenCalledTimes(1);
    expect(uploadAdminProductImageMock).toHaveBeenCalledWith(5, {
      file,
      side: "back",
      alt: "Brewed cup",
    });
    expect(
      await screen.findByRole("img", { name: "Brewed cup" }),
    ).toBeInTheDocument();
    expect(photoIds()).toEqual([11, 12, 13, 14, 15]);
    expect(screen.getByRole("status")).toHaveTextContent("Photo uploaded.");
    expect(screen.getByLabelText("Side")).toHaveValue("");
    expect(screen.getByLabelText("Alt text")).toHaveValue("");
    expect(uploadButton).toBeEnabled();

    for (const alt of [
      "Front of bag",
      "Back of bag",
      "Second front",
      "Beans close-up",
    ]) {
      expect(screen.getByRole("img", { name: alt })).toBeInTheDocument();
    }
  });

  it("shows 422 upload errors inline and keeps the draft and the existing photos", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    uploadAdminProductImageMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        file: ["The file must be a JPEG, PNG or WebP image."],
        alt: ["The alt field is required."],
      }),
    );
    const file = new File(["text"], "fake.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Photo file"), file);
    await user.selectOptions(screen.getByLabelText("Side"), "front");
    await user.type(screen.getByLabelText("Alt text"), "Keep this alt");

    await user.click(screen.getByRole("button", { name: "Upload photo" }));

    expect(
      await screen.findByText("The file must be a JPEG, PNG or WebP image."),
    ).toBeInTheDocument();
    expect(screen.getByText("The alt field is required.")).toBeInTheDocument();
    const fileInput = screen.getByLabelText("Photo file");
    expect(fileInput).toHaveAttribute("aria-invalid", "true");
    expect(fileInput).toHaveAccessibleDescription(
      "The file must be a JPEG, PNG or WebP image.",
    );
    const altInput = screen.getByLabelText("Alt text");
    expect(altInput).toHaveAttribute("aria-invalid", "true");
    expect(altInput).toHaveValue("Keep this alt");
    expect(screen.getByLabelText("Side")).toHaveValue("front");
    expect(photoIds()).toEqual([11, 12, 13, 14]);
    expect(
      screen.queryByRole("img", { name: "Keep this alt" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeEnabled();
  });

  it("shows the API message on an upload 503 and keeps the existing photos", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    uploadAdminProductImageMock.mockRejectedValueOnce(
      new ApiError(
        503,
        "We couldn't process the image right now. Please try again.",
      ),
    );
    await user.upload(
      screen.getByLabelText("Photo file"),
      new File(["x"], "x.png", { type: "image/png" }),
    );
    await user.selectOptions(screen.getByLabelText("Side"), "detail");
    await user.type(screen.getByLabelText("Alt text"), "Detail shot");

    await user.click(screen.getByRole("button", { name: "Upload photo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't process the image right now. Please try again.",
    );
    expect(photoIds()).toEqual([11, 12, 13, 14]);
    expect(screen.getByLabelText("Alt text")).toHaveValue("Detail shot");
    expect(
      screen.getByRole("button", { name: "Upload photo" }),
    ).toBeEnabled();
  });

  it("shows the upload-in-progress state and blocks a double submit", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    let resolveUpload: (value: AdminProductImage) => void = () => {};
    uploadAdminProductImageMock.mockReturnValueOnce(
      new Promise<AdminProductImage>((resolve) => {
        resolveUpload = resolve;
      }),
    );
    await user.upload(
      screen.getByLabelText("Photo file"),
      new File(["x"], "x.webp", { type: "image/webp" }),
    );
    await user.selectOptions(screen.getByLabelText("Side"), "back");
    await user.type(screen.getByLabelText("Alt text"), "Pending photo");
    const uploadButton = screen.getByRole("button", { name: "Upload photo" });

    await user.click(uploadButton);

    expect(uploadButton).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Uploading photo…");
    expect(uploadAdminProductImageMock).toHaveBeenCalledTimes(1);
    fireEvent.click(uploadButton);
    expect(uploadAdminProductImageMock).toHaveBeenCalledTimes(1);

    resolveUpload(makeImage({ id: 16, side: "back", alt: "Pending photo" }));

    expect(
      await screen.findByRole("img", { name: "Pending photo" }),
    ).toBeInTheDocument();
    expect(photoIds()).toEqual([11, 12, 13, 14, 16]);
    expect(screen.getByRole("status")).toHaveTextContent("Photo uploaded.");
    expect(uploadButton).toBeEnabled();
  });

  it("saves an edited alt text and updates the preview", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    updateAdminProductImageMock.mockResolvedValueOnce({
      ...backPhoto,
      alt: "New back alt",
    });
    const input = screen.getByLabelText("Alt text for photo 12");

    await user.clear(input);
    await user.type(input, "  New back alt  ");
    await user.click(screen.getByRole("button", { name: "Save alt: photo 12" }));

    expect(updateAdminProductImageMock).toHaveBeenCalledWith(5, 12, {
      alt: "New back alt",
    });
    expect(
      await screen.findByRole("img", { name: "New back alt" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Alt text saved.");
  });

  it("requires alt text before saving a photo edit", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    const input = screen.getByLabelText("Alt text for photo 12");

    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "Save alt: photo 12" }));

    expect(updateAdminProductImageMock).not.toHaveBeenCalled();
    expect(screen.getByText("Alt text is required.")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("shows inline 422 alt errors and the API message on 404, keeping the draft and the image", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    updateAdminProductImageMock
      .mockRejectedValueOnce(
        new ApiError(422, "The given data was invalid.", {
          alt: ["The alt text must not be greater than 255 characters."],
        }),
      )
      .mockRejectedValueOnce(new ApiError(404, "Image not found."));
    const input = screen.getByLabelText("Alt text for photo 12");
    await user.clear(input);
    await user.type(input, "Keep this draft");
    const save = screen.getByRole("button", { name: "Save alt: photo 12" });

    await user.click(save);

    expect(
      await screen.findByText(
        "The alt text must not be greater than 255 characters.",
      ),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveValue("Keep this draft");
    expect(screen.getByRole("img", { name: "Back of bag" })).toBeInTheDocument();

    await user.click(save);

    expect(await within(photoCard(12)).findByRole("alert")).toHaveTextContent(
      "Image not found.",
    );
    expect(input).toHaveValue("Keep this draft");
    expect(screen.getByRole("img", { name: "Back of bag" })).toBeInTheDocument();
    expect(save).toBeEnabled();
  });

  it("makes a non-primary front image primary, sends is_primary and moves it first", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    let resolveUpdate: (value: AdminProductImage) => void = () => {};
    updateAdminProductImageMock.mockReturnValueOnce(
      new Promise<AdminProductImage>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    const button = screen.getByRole("button", {
      name: "Make primary: photo 13",
    });

    await user.click(button);

    expect(updateAdminProductImageMock).toHaveBeenCalledWith(5, 13, {
      is_primary: true,
    });
    expect(button).toBeDisabled();
    expect(screen.getByLabelText("Alt text for photo 13")).toBeDisabled();

    getAdminProductMock.mockResolvedValueOnce({
      ...productWithPhotos,
      images: [
        { ...secondFront, is_primary: true },
        { ...frontPrimary, is_primary: false },
        backPhoto,
        detailPhoto,
      ],
    });
    resolveUpdate({ ...secondFront, is_primary: true });

    await waitFor(() => expect(photoIds()).toEqual([13, 11, 12, 14]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(2);
    const card13 = photoCard(13);
    expect(within(card13).getByText("Primary")).toBeInTheDocument();
    expect(
      within(card13).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();
    expect(within(photoCard(11)).queryByText("Primary")).not.toBeInTheDocument();
    expect(
      within(photoCard(11)).getByRole("button", {
        name: "Make primary: photo 11",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Primary photo updated.",
    );
  });

  it("shows the backend rejection when making a photo primary fails and keeps the order", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    updateAdminProductImageMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        is_primary: ["Only a front image can be primary."],
      }),
    );

    await user.click(
      screen.getByRole("button", { name: "Make primary: photo 13" }),
    );

    expect(await within(photoCard(13)).findByRole("alert")).toHaveTextContent(
      "Only a front image can be primary.",
    );
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(photoIds()).toEqual([11, 12, 13, 14]);
    expect(within(photoCard(11)).getByText("Primary")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Make primary: photo 13" }),
    ).toBeEnabled();
  });

  it("asks for confirmation inline, cancels without a request and removes the photo on confirm", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    deleteAdminProductImageMock.mockResolvedValueOnce(undefined);
    const card = photoCard(12);

    await user.click(
      within(card).getByRole("button", { name: "Delete photo 12" }),
    );

    expect(deleteAdminProductImageMock).not.toHaveBeenCalled();
    expect(
      within(card).getByRole("button", { name: "Confirm delete photo 12" }),
    ).toBeInTheDocument();
    expect(
      within(card).queryByRole("button", { name: "Delete photo 12" }),
    ).not.toBeInTheDocument();

    await user.click(
      within(card).getByRole("button", { name: "Cancel delete photo 12" }),
    );
    expect(deleteAdminProductImageMock).not.toHaveBeenCalled();
    expect(
      within(card).getByRole("button", { name: "Delete photo 12" }),
    ).toBeInTheDocument();

    await user.click(
      within(card).getByRole("button", { name: "Delete photo 12" }),
    );
    await user.click(
      within(card).getByRole("button", { name: "Confirm delete photo 12" }),
    );

    expect(deleteAdminProductImageMock).toHaveBeenCalledWith(5, 12);
    await waitFor(() => expect(photoIds()).toEqual([11, 13, 14]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Photo deleted.");
  });

  it("promotes the next front image when the primary is deleted", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    deleteAdminProductImageMock.mockResolvedValueOnce(undefined);
    getAdminProductMock.mockResolvedValueOnce({
      ...productWithPhotos,
      images: [{ ...secondFront, is_primary: true }, backPhoto, detailPhoto],
    });
    const card = photoCard(11);

    await user.click(
      within(card).getByRole("button", { name: "Delete photo 11" }),
    );
    await user.click(
      within(card).getByRole("button", { name: "Confirm delete photo 11" }),
    );

    expect(deleteAdminProductImageMock).toHaveBeenCalledWith(5, 11);
    await waitFor(() => expect(photoIds()).toEqual([13, 12, 14]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(2);
    const card13 = photoCard(13);
    expect(within(card13).getByText("Primary")).toBeInTheDocument();
    expect(
      within(card13).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("Primary")).toHaveLength(1);
  });

  it("keeps the photo and shows the API error when deleting fails", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    deleteAdminProductImageMock.mockRejectedValueOnce(
      new ApiError(
        503,
        "We couldn't delete the image right now. Please try again.",
      ),
    );
    const card = photoCard(12);

    await user.click(
      within(card).getByRole("button", { name: "Delete photo 12" }),
    );
    await user.click(
      within(card).getByRole("button", { name: "Confirm delete photo 12" }),
    );

    expect(deleteAdminProductImageMock).toHaveBeenCalledWith(5, 12);
    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "We couldn't delete the image right now. Please try again.",
    );
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(photoIds()).toEqual([11, 12, 13, 14]);
    expect(
      within(photoCard(12)).getByRole("button", { name: "Delete photo 12" }),
    ).toBeEnabled();
  });

  it("uses the server photo order after making C primary, then B primary, then deleting B", async () => {
    const photoA = makeImage({
      id: 21,
      side: "front",
      alt: "Photo A",
      is_primary: true,
    });
    const photoB = makeImage({ id: 22, side: "front", alt: "Photo B" });
    const photoC = makeImage({ id: 23, side: "front", alt: "Photo C" });
    const abcProduct: AdminProduct = {
      ...baseProduct,
      images: [photoA, photoB, photoC],
    };
    await renderPhotoEditor(abcProduct);
    const user = userEvent.setup();
    expect(photoIds()).toEqual([21, 22, 23]);
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);

    updateAdminProductImageMock.mockResolvedValueOnce({
      ...photoC,
      is_primary: true,
    });
    getAdminProductMock.mockResolvedValueOnce({
      ...abcProduct,
      images: [
        { ...photoC, is_primary: true },
        { ...photoA, is_primary: false },
        photoB,
      ],
    });
    await user.click(
      screen.getByRole("button", { name: "Make primary: photo 23" }),
    );
    await waitFor(() => expect(photoIds()).toEqual([23, 21, 22]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(2);
    expect(getAdminProductMock).toHaveBeenLastCalledWith(5);
    expect(within(photoCard(23)).getByText("Primary")).toBeInTheDocument();
    expect(within(photoCard(21)).queryByText("Primary")).not.toBeInTheDocument();
    expect(
      within(photoCard(21)).getByRole("button", {
        name: "Make primary: photo 21",
      }),
    ).toBeInTheDocument();

    updateAdminProductImageMock.mockResolvedValueOnce({
      ...photoB,
      is_primary: true,
    });
    getAdminProductMock.mockResolvedValueOnce({
      ...abcProduct,
      images: [
        { ...photoB, is_primary: true },
        { ...photoA, is_primary: false },
        photoC,
      ],
    });
    await user.click(
      screen.getByRole("button", { name: "Make primary: photo 22" }),
    );
    await waitFor(() => expect(photoIds()).toEqual([22, 21, 23]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(3);
    expect(within(photoCard(22)).getByText("Primary")).toBeInTheDocument();
    expect(within(photoCard(23)).queryByText("Primary")).not.toBeInTheDocument();

    getAdminProductMock.mockResolvedValueOnce({
      ...abcProduct,
      images: [{ ...photoA, is_primary: true }, photoC],
    });
    const cardB = photoCard(22);
    await user.click(
      within(cardB).getByRole("button", { name: "Delete photo 22" }),
    );
    await user.click(
      within(cardB).getByRole("button", { name: "Confirm delete photo 22" }),
    );
    await waitFor(() => expect(photoIds()).toEqual([21, 23]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(4);
    expect(within(photoCard(21)).getByText("Primary")).toBeInTheDocument();
    expect(within(photoCard(23)).queryByText("Primary")).not.toBeInTheDocument();
    expect(
      within(photoCard(21)).queryByRole("button", { name: /make primary/i }),
    ).not.toBeInTheDocument();
  });

  it("keeps the local photo order and warns to reload when the refresh fails after making a photo primary", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    getAdminProductMock.mockRejectedValueOnce(new Error("Refresh down"));

    await user.click(
      screen.getByRole("button", { name: "Make primary: photo 13" }),
    );

    await waitFor(() => expect(photoIds()).toEqual([13, 11, 12, 14]));
    expect(within(photoCard(13)).getByText("Primary")).toBeInTheDocument();
    expect(within(photoCard(11)).queryByText("Primary")).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /reload the page/i,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Primary photo updated.",
    );
  });

  it("keeps the local photo change and warns to reload when the refresh fails after deleting the primary", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    getAdminProductMock.mockRejectedValueOnce(new Error("Refresh down"));
    const card = photoCard(11);

    await user.click(
      within(card).getByRole("button", { name: "Delete photo 11" }),
    );
    await user.click(
      within(card).getByRole("button", { name: "Confirm delete photo 11" }),
    );

    await waitFor(() => expect(photoIds()).toEqual([13, 12, 14]));
    expect(within(photoCard(13)).getByText("Primary")).toBeInTheDocument();
    expect(screen.getAllByText("Primary")).toHaveLength(1);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /reload the page/i,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Photo deleted.");
  });

  it("keeps unsaved metadata fields and the baseline when a photo refresh returns a different product", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Unsaved draft name");
    getAdminProductMock.mockResolvedValueOnce({
      ...productWithPhotos,
      name: "Server name",
      stock: 99,
      images: [
        { ...secondFront, is_primary: true },
        backPhoto,
        detailPhoto,
        { ...frontPrimary, is_primary: false, alt: "Server alt for photo 11" },
      ],
    });

    await user.click(
      screen.getByRole("button", { name: "Make primary: photo 13" }),
    );

    await waitFor(() => expect(photoIds()).toEqual([13, 12, 14, 11]));
    expect(getAdminProductMock).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("img", { name: "Server alt for photo 11" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Unsaved draft name");
    expect(screen.getByLabelText("Stock")).toHaveValue("12");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    expect(updateAdminProductMock).toHaveBeenCalledWith(5, {
      name: "Unsaved draft name",
    });
  });

  it("shows only a note on the new product page and makes no photo request", async () => {
    renderEditor("/admin/products/new");
    await screen.findByLabelText("Name");

    expect(
      screen.getByRole("heading", { level: 2, name: "Photos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "You can add photos after you create the product.",
      ),
    ).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByLabelText("Photo file")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Side")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /upload/i }),
    ).not.toBeInTheDocument();
    expect(uploadAdminProductImageMock).not.toHaveBeenCalled();
    expect(updateAdminProductImageMock).not.toHaveBeenCalled();
    expect(deleteAdminProductImageMock).not.toHaveBeenCalled();
  });

  it("labels the photo controls and follows a keyboard tab order from the upload form", async () => {
    await renderPhotoEditor();
    const user = userEvent.setup();
    screen.getByLabelText("Photo file").focus();

    expect(screen.getByLabelText("Photo file")).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Side")).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Alt text")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Upload photo" })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Alt text for photo 11")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Save alt: photo 11" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Delete photo 11" })).toHaveFocus();
  });
});
