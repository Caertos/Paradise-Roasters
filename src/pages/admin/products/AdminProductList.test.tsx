import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteAdminProduct,
  listAdminProducts,
  updateAdminProduct,
  type AdminProduct,
  type AdminProductImage,
} from "../../../lib/productAdminApi";
import AdminProductList from "./AdminProductList";

vi.mock("../../../lib/productAdminApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/productAdminApi")>();
  return {
    ...actual,
    listAdminProducts: vi.fn(),
    updateAdminProduct: vi.fn(),
    deleteAdminProduct: vi.fn(),
  };
});

const listAdminProductsMock = vi.mocked(listAdminProducts);
const updateAdminProductMock = vi.mocked(updateAdminProduct);
const deleteAdminProductMock = vi.mocked(deleteAdminProduct);

const primaryImage: AdminProductImage = {
  id: 11,
  side: "front",
  alt: "Bag of Ethiopia Yirgacheffe",
  is_primary: true,
  urls: {
    sm: "http://api.test/storage/products/media/eth/photo-400.webp",
    md: "http://api.test/storage/products/media/eth/photo-800.webp",
    lg: "http://api.test/storage/products/media/eth/photo-1600.webp",
    png: "http://api.test/storage/products/media/eth/photo-1600.png",
  },
};

function makeAdminProduct(
  overrides: Partial<AdminProduct> & Pick<AdminProduct, "id" | "name">,
): AdminProduct {
  const { id, name, ...rest } = overrides;
  return {
    category_id: 1,
    subtitle: null,
    slug: `product-${id}`,
    sku: `SKU-${id}`,
    tagline: null,
    description: "A coffee.",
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
    ...rest,
    id,
    name,
  };
}

const ethiopia = makeAdminProduct({
  id: 5,
  name: "Ethiopia Yirgacheffe",
  sku: "ETH-YIR",
  price_cents: 1899,
  stock: 12,
  is_featured: false,
  is_visible: true,
  images: [primaryImage],
});

const decaf = makeAdminProduct({
  id: 6,
  name: "Midnight Decaf",
  sku: "MID-DEC",
  price_cents: 125,
  stock: 3,
  is_featured: true,
  is_visible: false,
});

const kenya = makeAdminProduct({
  id: 7,
  name: "Kenya AA",
  sku: "KEN-AA",
  price_cents: 2050,
  stock: 0,
  is_featured: false,
  is_visible: true,
});

const allProducts = [ethiopia, decaf, kenya];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/products"]}>
      <AdminProductList />
    </MemoryRouter>,
  );
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("li");
  if (!row) throw new Error(`No row found for "${name}".`);
  return row;
}

beforeEach(() => {
  vi.clearAllMocks();
  listAdminProductsMock.mockResolvedValue(allProducts);
  updateAdminProductMock.mockImplementation(async (id, payload) => {
    const product = allProducts.find((item) => item.id === id);
    if (!product) throw new Error(`Unknown product id ${id}`);
    return { ...product, ...payload } as AdminProduct;
  });
  deleteAdminProductMock.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("/admin/products", () => {
  it("renders product rows with photo or placeholder, SKU, price, stock markers, status, controls and Edit links", async () => {
    renderPage();

    expect(await screen.findByText("Ethiopia Yirgacheffe")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Products" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New product" })).toHaveAttribute(
      "href",
      "/admin/products/new",
    );
    expect(listAdminProductsMock).toHaveBeenCalledTimes(1);
    expect(listAdminProductsMock.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    const ethiopiaRow = rowOf("Ethiopia Yirgacheffe");
    expect(within(ethiopiaRow).getByText("SKU: ETH-YIR")).toBeInTheDocument();
    expect(within(ethiopiaRow).getByText("$18.99")).toBeInTheDocument();
    expect(within(ethiopiaRow).getByText("Visible")).toBeInTheDocument();
    expect(
      within(ethiopiaRow).queryByText("Low stock"),
    ).not.toBeInTheDocument();
    expect(
      within(ethiopiaRow).queryByText("Out of stock"),
    ).not.toBeInTheDocument();
    expect(
      within(ethiopiaRow).getByRole("img", { name: primaryImage.alt }),
    ).toHaveAttribute("src", primaryImage.urls.sm);
    expect(
      within(ethiopiaRow).getByLabelText("Stock for Ethiopia Yirgacheffe"),
    ).toHaveValue(12);
    expect(
      within(ethiopiaRow).getByRole("button", {
        name: "Feature Ethiopia Yirgacheffe",
      }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      within(ethiopiaRow).getByRole("link", { name: "Edit" }),
    ).toHaveAttribute("href", "/admin/products/5/edit");
    expect(
      within(ethiopiaRow).getByRole("button", { name: "Delete" }),
    ).toBeEnabled();
    expect(
      ethiopiaRow.querySelector(".image-placeholder"),
    ).toBeNull();

    const decafRow = rowOf("Midnight Decaf");
    expect(within(decafRow).getByText("SKU: MID-DEC")).toBeInTheDocument();
    expect(within(decafRow).getByText("$1.25")).toBeInTheDocument();
    expect(within(decafRow).getByText("Hidden")).toBeInTheDocument();
    expect(within(decafRow).getByText("Low stock")).toBeInTheDocument();
    expect(within(decafRow).queryByRole("img")).not.toBeInTheDocument();
    expect(decafRow.querySelector(".image-placeholder")).not.toBeNull();
    expect(
      within(decafRow).getByLabelText("Stock for Midnight Decaf"),
    ).toHaveValue(3);
    expect(
      within(decafRow).getByRole("button", { name: "Feature Midnight Decaf" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(decafRow).getByRole("link", { name: "Edit" }),
    ).toHaveAttribute("href", "/admin/products/6/edit");

    const kenyaRow = rowOf("Kenya AA");
    expect(within(kenyaRow).getByText("SKU: KEN-AA")).toBeInTheDocument();
    expect(within(kenyaRow).getByText("$20.50")).toBeInTheDocument();
    expect(within(kenyaRow).getByText("Visible")).toBeInTheDocument();
    expect(within(kenyaRow).getByText("Out of stock")).toBeInTheDocument();
    expect(within(kenyaRow).queryByText("Low stock")).not.toBeInTheDocument();
    expect(within(kenyaRow).queryByRole("img")).not.toBeInTheDocument();
    expect(kenyaRow.querySelector(".image-placeholder")).not.toBeNull();
    expect(
      within(kenyaRow).getByLabelText("Stock for Kenya AA"),
    ).toHaveValue(0);
    expect(
      within(kenyaRow).getByRole("link", { name: "Edit" }),
    ).toHaveAttribute("href", "/admin/products/7/edit");

    const adminNav = screen.getByRole("navigation", {
      name: "Admin sections",
    });
    expect(
      within(adminNav).getByRole("link", { name: "Products" }),
    ).toHaveAttribute("href", "/admin/products");
    expect(
      within(adminNav).getByRole("link", { name: "Products" }),
    ).toHaveAttribute("aria-current", "page");
    expect(within(adminNav).getByRole("link", { name: "Blog" })).toHaveAttribute(
      "href",
      "/admin/blog",
    );
    expect(
      within(adminNav).getByRole("link", { name: "Blog" }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  it("reaches the shared admin navigation links with the keyboard", async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");

    await user.tab();
    expect(screen.getByRole("link", { name: "Products" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "Blog" })).toHaveFocus();
  });

  it("reserves the layout with a skeleton while loading and aborts on unmount", () => {
    listAdminProductsMock.mockImplementation(
      () => new Promise<AdminProduct[]>(() => {}),
    );
    const { unmount } = renderPage();

    expect(
      screen.getByRole("status", { name: "Loading products" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Products" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    const signal = listAdminProductsMock.mock.calls[0]?.[0];
    expect(signal).toBeInstanceOf(AbortSignal);
    if (!signal) {
      throw new Error("Expected listAdminProducts to get a signal.");
    }
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("shows an error with Try again that reloads the list", async () => {
    listAdminProductsMock
      .mockRejectedValueOnce(new Error("Server down"))
      .mockResolvedValueOnce([ethiopia]);
    renderPage();
    const user = userEvent.setup();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load the products. Please try again.",
    );
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Ethiopia Yirgacheffe")).toBeInTheDocument();
    expect(listAdminProductsMock).toHaveBeenCalledTimes(2);
  });

  it("shows the empty state with a New product action", async () => {
    listAdminProductsMock.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText("No products yet — add the first one."),
    ).toBeInTheDocument();
    const newProductLinks = screen.getAllByRole("link", {
      name: "New product",
    });
    expect(newProductLinks).toHaveLength(2);
    for (const link of newProductLinks) {
      expect(link).toHaveAttribute("href", "/admin/products/new");
    }
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("shows the featured rule and warns about featured products that are hidden", async () => {
    renderPage();
    await screen.findByText("Ethiopia Yirgacheffe");

    expect(
      screen.getByText("Home shows the first three featured products."),
    ).toBeInTheDocument();
    const warning = "Featured on Home, but hidden: customers will not see it.";
    expect(
      within(rowOf("Midnight Decaf")).getByText(warning),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Ethiopia Yirgacheffe")).queryByText(warning),
    ).not.toBeInTheDocument();
    expect(
      within(rowOf("Kenya AA")).queryByText(warning),
    ).not.toBeInTheDocument();
  });

  it("toggles featured optimistically, disables controls while pending and reconciles the response", async () => {
    let resolveUpdate: (value: AdminProduct) => void = () => {};
    updateAdminProductMock.mockReturnValueOnce(
      new Promise<AdminProduct>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");

    const toggle = screen.getByRole("button", {
      name: "Feature Ethiopia Yirgacheffe",
    });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);

    expect(updateAdminProductMock).toHaveBeenCalledWith(5, {
      is_featured: true,
    });
    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toBeDisabled();
    expect(
      screen.getByRole("button", {
        name: "Save stock for Ethiopia Yirgacheffe",
      }),
    ).toBeDisabled();

    resolveUpdate({ ...ethiopia, is_featured: true });

    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("rolls back the featured toggle and shows an alert when the update fails", async () => {
    updateAdminProductMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Midnight Decaf");

    const toggle = screen.getByRole("button", {
      name: "Feature Midnight Decaf",
    });
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    await user.click(toggle);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't update the featured product. Please try again.",
    );
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(updateAdminProductMock).toHaveBeenCalledWith(6, {
      is_featured: false,
    });
    await waitFor(() => expect(toggle).toBeEnabled());
  });

  it("saves a valid stock value optimistically and reconciles the server response", async () => {
    let resolveUpdate: (value: AdminProduct) => void = () => {};
    updateAdminProductMock.mockReturnValueOnce(
      new Promise<AdminProduct>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");

    const row = rowOf("Ethiopia Yirgacheffe");
    const input = within(row).getByLabelText("Stock for Ethiopia Yirgacheffe");
    const save = within(row).getByRole("button", {
      name: "Save stock for Ethiopia Yirgacheffe",
    });

    await user.clear(input);
    await user.type(input, "25");
    await user.click(save);

    expect(updateAdminProductMock).toHaveBeenCalledWith(5, { stock: 25 });
    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue(25);
    expect(input).toBeDisabled();
    expect(save).toBeDisabled();
    expect(
      within(row).getByRole("button", {
        name: "Feature Ethiopia Yirgacheffe",
      }),
    ).toBeDisabled();

    resolveUpdate({ ...ethiopia, stock: 30 });

    await waitFor(() => {
      expect(input).toBeEnabled();
      expect(input).toHaveValue(30);
    });
    expect(save).toBeEnabled();
  });

  it("rolls back the stock and shows an alert when the stock update fails", async () => {
    updateAdminProductMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");

    const row = rowOf("Ethiopia Yirgacheffe");
    const input = within(row).getByLabelText("Stock for Ethiopia Yirgacheffe");
    const save = within(row).getByRole("button", {
      name: "Save stock for Ethiopia Yirgacheffe",
    });

    await user.clear(input);
    await user.type(input, "25");
    await user.click(save);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't update the stock. Please try again.",
    );
    expect(updateAdminProductMock).toHaveBeenCalledWith(5, { stock: 25 });
    await waitFor(() => expect(input).toHaveValue(12));
    await waitFor(() => expect(input).toBeEnabled());
    expect(save).toBeEnabled();
  });

  it("rejects an invalid stock value without sending a request", async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");

    const row = rowOf("Ethiopia Yirgacheffe");
    const input = within(row).getByLabelText("Stock for Ethiopia Yirgacheffe");
    const save = within(row).getByRole("button", {
      name: "Save stock for Ethiopia Yirgacheffe",
    });

    for (const invalid of ["", "1.5", "-1", "1000001"]) {
      fireEvent.change(input, { target: { value: invalid } });
      await user.click(save);
      expect(updateAdminProductMock).not.toHaveBeenCalled();
      expect(await within(row).findByRole("alert")).toHaveTextContent(
        "Enter a whole number between 0 and 1000000.",
      );
    }
  });

  it("asks for confirmation inside the row, cancel keeps the product and confirm deletes it", async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");
    const row = rowOf("Ethiopia Yirgacheffe");

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    expect(deleteAdminProductMock).not.toHaveBeenCalled();
    expect(
      within(row).getByRole("button", { name: "Confirm delete" }),
    ).toBeEnabled();
    expect(
      within(row).queryByRole("button", { name: "Delete" }),
    ).not.toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(deleteAdminProductMock).not.toHaveBeenCalled();
    expect(
      within(row).getByRole("button", { name: "Delete" }),
    ).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    await user.click(
      within(row).getByRole("button", { name: "Confirm delete" }),
    );

    expect(deleteAdminProductMock).toHaveBeenCalledWith(5);
    await waitFor(() =>
      expect(
        screen.queryByText("Ethiopia Yirgacheffe"),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("keeps the row and shows an alert when deleting fails", async () => {
    deleteAdminProductMock.mockRejectedValueOnce(new Error("Server down"));
    renderPage();
    const user = userEvent.setup();
    await screen.findByText("Ethiopia Yirgacheffe");
    const row = rowOf("Ethiopia Yirgacheffe");

    await user.click(within(row).getByRole("button", { name: "Delete" }));
    await user.click(
      within(row).getByRole("button", { name: "Confirm delete" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't delete the product. Please try again.",
    );
    expect(screen.getByText("Ethiopia Yirgacheffe")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(row).getByRole("button", { name: "Delete" }),
      ).toBeEnabled(),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("sets the tab title while mounted and restores the previous one on unmount", async () => {
    document.title = "Previous tab";
    const { unmount } = renderPage();

    expect(document.title).toBe("Products admin — Paradise Roasters");
    await screen.findByText("Ethiopia Yirgacheffe");
    unmount();
    expect(document.title).toBe("Previous tab");
  });
});
