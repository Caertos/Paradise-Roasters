import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../lib/api";
import {
  createAdminProduct,
  getAdminProduct,
  listAdminCategories,
  updateAdminProduct,
  type AdminCategory,
  type AdminProduct,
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
  };
});

const listAdminCategoriesMock = vi.mocked(listAdminCategories);
const getAdminProductMock = vi.mocked(getAdminProduct);
const createAdminProductMock = vi.mocked(createAdminProduct);
const updateAdminProductMock = vi.mocked(updateAdminProduct);

const categories: AdminCategory[] = [
  { id: 1, slug: "coffee", name: "Coffee", is_active: true },
  { id: 2, slug: "decaf", name: "Decaf", is_active: false },
];

const product: AdminProduct = {
  id: 5,
  category_id: 2,
  name: "Ethiopia Yirgacheffe",
  subtitle: "Bright and floral",
  slug: "ethiopia-yirgacheffe",
  sku: "ETH-YIR",
  tagline: "A morning favorite",
  description: "A bright washed coffee.",
  price_cents: 1899,
  currency: "USD",
  stock: 12,
  weight_grams: 340,
  roast_level: "light",
  grind: "whole_bean",
  process: "Washed",
  varietal: "Heirloom",
  origin: "Ethiopia",
  altitude_ft: 1900,
  tasting_notes: ["Jasmine", "Blueberry"],
  tasting_summary: "Floral and juicy.",
  is_active: true,
  is_featured: true,
  sort_order: 3,
  is_visible: true,
  images: [],
  updated_at: "2026-12-01T10:00:00Z",
};

const createdProduct: AdminProduct = {
  ...product,
  id: 42,
  category_id: 1,
  name: "Kenya AA",
  slug: "kenya-aa",
  sku: "KEN-AA",
  description: "A bright coffee.",
  is_featured: true,
  is_active: true,
  stock: 25,
  sort_order: 4,
};

function LocationProbe() {
  const location = useLocation();
  return (
    <div>
      <div data-testid="location">{location.pathname}</div>
      <div data-testid="location-url">
        {location.pathname}
        {location.search}
      </div>
      <div data-testid="location-state">{JSON.stringify(location.state)}</div>
    </div>
  );
}

function renderEditor(path: string, state?: unknown) {
  let entry: string | { pathname: string; search: string; state: unknown } =
    path;
  if (state !== undefined) {
    const [pathname, search] = path.split("?", 2);
    entry = {
      pathname,
      search: search ? `?${search}` : "",
      state,
    };
  }
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/admin/products/new" element={<AdminProductEditor />} />
        <Route
          path="/admin/products/:id/edit"
          element={
            <>
              <AdminProductEditor />
              <LocationProbe />
            </>
          }
        />
        <Route path="/admin/products" element={<div>Products admin list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function renderNewEditor() {
  const result = renderEditor("/admin/products/new");
  await screen.findByLabelText("Name");
  return result;
}

async function renderEditEditor(path = "/admin/products/5/edit") {
  const result = renderEditor(path);
  await screen.findByLabelText("Name");
  return result;
}

async function fillRequiredFields(
  user: ReturnType<typeof userEvent.setup>,
  options: {
    category?: string;
    name?: string;
    sku?: string;
    description?: string;
    price?: string;
    weight?: string;
    roast?: string;
    grind?: string;
  } = {},
) {
  await user.selectOptions(
    screen.getByLabelText("Category"),
    options.category ?? "1",
  );
  await user.type(screen.getByLabelText("Name"), options.name ?? "Kenya AA");
  await user.type(screen.getByLabelText("SKU"), options.sku ?? "KEN-AA");
  await user.type(
    screen.getByLabelText("Description"),
    options.description ?? "A bright coffee.",
  );
  await user.type(screen.getByLabelText("Price (USD)"), options.price ?? "18.99");
  await user.type(
    screen.getByLabelText("Weight (grams)"),
    options.weight ?? "340",
  );
  await user.selectOptions(
    screen.getByLabelText("Roast level"),
    options.roast ?? "medium",
  );
  await user.selectOptions(
    screen.getByLabelText("Grind"),
    options.grind ?? "ground",
  );
}

async function replaceValue(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  value: string,
) {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  if (value !== "") await user.type(field, value);
}

beforeEach(() => {
  vi.clearAllMocks();
  listAdminCategoriesMock.mockResolvedValue(categories);
  getAdminProductMock.mockResolvedValue(product);
  createAdminProductMock.mockResolvedValue(createdProduct);
  updateAdminProductMock.mockImplementation(async (_id, payload) => ({
    ...product,
    ...payload,
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AdminProductEditor — new product", () => {
  it("renders the shared admin navigation, header link, title and blank form defaults", async () => {
    document.title = "Previous tab";
    const { unmount } = await renderNewEditor();

    const adminNav = screen.getByRole("navigation", { name: "Admin sections" });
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
    expect(screen.getByRole("link", { name: /Back to Products/ })).toHaveAttribute(
      "href",
      "/admin/products",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "New product" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("New product — Products admin — Paradise Roasters");

    const category = screen.getByLabelText("Category") as HTMLSelectElement;
    expect(
      within(category)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Select a category", "Coffee", "Decaf (inactive)"]);
    expect(category.value).toBe("");

    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Subtitle")).toHaveValue("");
    expect(screen.getByLabelText("Slug")).toHaveValue("");
    expect(
      screen.getByText("Leave empty to generate it from the name."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("SKU")).toHaveValue("");
    expect(screen.getByLabelText("Tagline")).toHaveValue("");
    expect(screen.getByLabelText("Description")).toHaveValue("");
    expect(screen.getByLabelText("Price (USD)")).toHaveValue("");
    const currency = screen.getByLabelText("Currency");
    expect(currency).toHaveValue("USD");
    expect(currency).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Stock")).toHaveValue("0");
    expect(screen.getByLabelText("Weight (grams)")).toHaveValue("");
    expect(screen.getByLabelText("Roast level")).toHaveValue("");
    expect(screen.getByLabelText("Grind")).toHaveValue("");
    expect(screen.getByLabelText("Process")).toHaveValue("");
    expect(screen.getByLabelText("Varietal")).toHaveValue("");
    expect(screen.getByLabelText("Origin")).toHaveValue("");
    expect(screen.getByLabelText("Altitude (ft)")).toHaveValue("");
    expect(screen.getByLabelText("Tasting notes")).toHaveValue("");
    expect(screen.getByLabelText("Tasting summary")).toHaveValue("");
    expect(screen.getByLabelText("Active")).not.toBeChecked();
    expect(screen.getByLabelText("Featured")).not.toBeChecked();
    expect(
      screen.getByText("Home shows the first three featured products."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Sort order")).toHaveValue("0");
    expect(document.querySelector('input[type="file"]')).toBeNull();

    unmount();
    expect(document.title).toBe("Previous tab");
  });

  it("shows a loading skeleton for categories, aborts on unmount and retries after an error", async () => {
    listAdminCategoriesMock
      .mockImplementationOnce(() => new Promise<AdminCategory[]>(() => {}))
      .mockRejectedValueOnce(new Error("Server down"))
      .mockResolvedValueOnce(categories);
    const { unmount } = renderEditor("/admin/products/new");

    expect(
      screen.getByRole("status", { name: "Loading product form" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "New product" }),
    ).toBeInTheDocument();
    const signal = listAdminCategoriesMock.mock.calls[0]?.[0];
    expect(signal).toBeInstanceOf(AbortSignal);
    if (!signal) {
      throw new Error("Expected listAdminCategories to get a signal.");
    }
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);

    renderEditor("/admin/products/new");
    const user = userEvent.setup();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load the categories. Please try again.",
    );
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(3);
  });

  it("requires the required fields without sending a request and keeps typed content", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Tagline"), "Keep me");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a category.")).toBeInTheDocument();
    expect(screen.getByText("Name is required.")).toBeInTheDocument();
    expect(screen.getByText("SKU is required.")).toBeInTheDocument();
    expect(screen.getByText("Description is required.")).toBeInTheDocument();
    expect(
      screen.getByText("Enter a price in dollars with at most two decimals."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter a whole number between 1 and 65535."),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose a roast level.")).toBeInTheDocument();
    expect(screen.getByText("Choose a grind.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
      "Name is required.",
    );
    expect(screen.getByLabelText("Tagline")).toHaveValue("Keep me");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
  });

  it("focuses the first invalid field and shows the summary alert on an empty submit", async () => {
    await renderNewEditor();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Category")).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
    expect(screen.getByText("Choose a category.")).toBeInTheDocument();
    expect(screen.getByText("Name is required.")).toBeInTheDocument();
    expect(screen.getByText("Choose a roast level.")).toBeInTheDocument();
    expect(screen.getByText("Choose a grind.")).toBeInTheDocument();
  });

  it("focuses the Roast level select when only Roast level and Grind are missing", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user, { roast: "", grind: "" });

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Roast level")).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
    expect(screen.getByText("Choose a roast level.")).toBeInTheDocument();
    expect(screen.getByText("Choose a grind.")).toBeInTheDocument();
  });

  it.each([
    ["18.99", 1899],
    ["20", 2000],
    ["20.5", 2050],
  ])(
    "creates a product converting the price %s to %d cents, navigates to the edit page and reloads it from the API",
    async (price, cents) => {
      await renderNewEditor();
      getAdminProductMock.mockResolvedValue(createdProduct);
      const user = userEvent.setup();
      await fillRequiredFields(user, { price });

      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(createAdminProductMock).toHaveBeenCalledTimes(1);
      const payload = createAdminProductMock.mock.calls[0][0];
      expect(payload.price_cents).toBe(cents);
      expect(payload).not.toHaveProperty("slug");
      expect(payload).not.toHaveProperty("currency");

      expect(await screen.findByTestId("location")).toHaveTextContent(
        "/admin/products/42/edit",
      );
      expect(
        screen.getByRole("heading", { level: 1, name: "Edit product" }),
      ).toBeInTheDocument();
      expect(await screen.findByText("Product saved.")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
      expect(document.title).toBe("Edit product — Products admin — Paradise Roasters");
      expect(getAdminProductMock).toHaveBeenCalledTimes(1);
      expect(getAdminProductMock.mock.calls[0]?.[0]).toBe(42);
      expect(listAdminCategoriesMock).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText("Category")).toHaveValue("1");
      expect(screen.getByLabelText("Name")).toHaveValue("Kenya AA");
      await waitFor(() =>
        expect(screen.getByTestId("location-state")).toHaveTextContent("null"),
      );
      expect(screen.getByText("Product saved.")).toBeInTheDocument();
    },
  );

  it("sends the full create payload with trimmed strings, cents and normalized optionals", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user, { name: "  Kenya AA  " });
    await user.type(screen.getByLabelText("Subtitle"), "Bright");
    await user.type(screen.getByLabelText("Slug"), "kenya-aa");
    await user.type(screen.getByLabelText("Tagline"), "Morning");
    await user.type(screen.getByLabelText("Process"), "Washed");
    await user.type(screen.getByLabelText("Varietal"), "SL28");
    await user.type(screen.getByLabelText("Origin"), "Kenya");
    await user.type(screen.getByLabelText("Altitude (ft)"), "1750");
    fireEvent.change(screen.getByLabelText("Tasting notes"), {
      target: { value: "Blackcurrant\n\nCitrus\n" },
    });
    await user.type(screen.getByLabelText("Tasting summary"), "Juicy.");
    await replaceValue(user, "Stock", "25");
    await user.click(screen.getByLabelText("Active"));
    await user.click(screen.getByLabelText("Featured"));
    await replaceValue(user, "Sort order", "4");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).toHaveBeenCalledTimes(1);
    const payload = createAdminProductMock.mock.calls[0][0];
    expect(payload).toEqual({
      category_id: 1,
      name: "Kenya AA",
      subtitle: "Bright",
      slug: "kenya-aa",
      sku: "KEN-AA",
      tagline: "Morning",
      description: "A bright coffee.",
      price_cents: 1899,
      stock: 25,
      weight_grams: 340,
      roast_level: "medium",
      grind: "ground",
      process: "Washed",
      varietal: "SL28",
      origin: "Kenya",
      altitude_ft: 1750,
      tasting_notes: ["Blackcurrant", "Citrus"],
      tasting_summary: "Juicy.",
      is_active: true,
      is_featured: true,
      sort_order: 4,
    });
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("currency");
    expect(payload).not.toHaveProperty("is_visible");
    expect(payload).not.toHaveProperty("images");
    expect(payload).not.toHaveProperty("updated_at");
  });

  it("sends only required fields with blank optionals as null when those inputs stay empty", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).toHaveBeenCalledWith({
      category_id: 1,
      name: "Kenya AA",
      subtitle: null,
      sku: "KEN-AA",
      tagline: null,
      description: "A bright coffee.",
      price_cents: 1899,
      stock: 0,
      weight_grams: 340,
      roast_level: "medium",
      grind: "ground",
      process: null,
      varietal: null,
      origin: null,
      altitude_ft: null,
      tasting_notes: null,
      tasting_summary: null,
      is_active: false,
      is_featured: false,
      sort_order: 0,
    });
    expect(createAdminProductMock.mock.calls[0][0]).not.toHaveProperty("slug");
  });

  it("rejects more than two price decimals without sending a request", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user, { price: "18.999" });

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createAdminProductMock).not.toHaveBeenCalled();
    expect(
      screen.getByText("Enter a price in dollars with at most two decimals."),
    ).toBeInTheDocument();
    const price = screen.getByLabelText("Price (USD)");
    expect(price).toHaveAttribute("aria-invalid", "true");
    expect(price).toHaveValue("18.999");
    expect(price).toHaveAccessibleDescription(
      "Enter a price in dollars with at most two decimals.",
    );
  });

  it("prevents a double submit while creating", async () => {
    createAdminProductMock.mockImplementation(
      () => new Promise<AdminProduct>(() => {}),
    );
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user);

    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    fireEvent.click(save);

    expect(createAdminProductMock).toHaveBeenCalledTimes(1);
    expect(save).toBeDisabled();
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByLabelText("Category")).toBeDisabled();
  });

  it("shows 422 field errors inline, including nested tasting-note keys, keeps content and alerts on unmapped errors", async () => {
    createAdminProductMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        name: ["The name has already been taken."],
        price_cents: ["The price must be at least 1 cent."],
        "tasting_notes.0": ["The tasting note field is required."],
        images: ["Too many images."],
      }),
    );
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user, { name: "Keep this name" });
    fireEvent.change(screen.getByLabelText("Tasting notes"), {
      target: { value: "Keep this note" },
    });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const name = screen.getByLabelText("Name");
    expect(name).toHaveValue("Keep this name");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(
      "The name has already been taken.",
    );
    const price = screen.getByLabelText("Price (USD)");
    expect(price).toHaveAttribute("aria-invalid", "true");
    expect(price).toHaveAccessibleDescription(
      "The price must be at least 1 cent.",
    );
    const notes = screen.getByLabelText("Tasting notes");
    expect(notes).toHaveValue("Keep this note");
    expect(notes).toHaveAttribute("aria-invalid", "true");
    expect(notes).toHaveAccessibleDescription(
      "The tasting note field is required.",
    );

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
    expect(alerts[1]).toHaveTextContent("Too many images.");
    expect(alerts[1]).not.toHaveTextContent(
      "The name has already been taken.",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("warns when a new product is marked Featured before it is Active", async () => {
    await renderNewEditor();
    const user = userEvent.setup();
    const warning = "Featured on Home, but hidden: customers will not see it.";

    await user.click(screen.getByLabelText("Featured"));
    expect(screen.getByText(warning)).toBeInTheDocument();

    await user.click(screen.getByLabelText("Active"));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  it("keeps typed content and shows an alert when a network save fails", async () => {
    createAdminProductMock.mockRejectedValueOnce(new Error("Server down"));
    await renderNewEditor();
    const user = userEvent.setup();
    await fillRequiredFields(user, { name: "Don't lose me" });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't save the product. Please try again.",
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Don't lose me");
    expect(screen.getByLabelText("Price (USD)")).toHaveValue("18.99");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

describe("AdminProductEditor — editing an existing product", () => {
  it("loads the product and categories from the API even when history state carries stale data", async () => {
    const staleProduct: AdminProduct = {
      ...product,
      name: "Stale product",
      price_cents: 999,
      images: [],
    };
    const staleCategories: AdminCategory[] = [
      { id: 99, slug: "stale", name: "Stale category", is_active: true },
    ];
    const apiProduct: AdminProduct = {
      ...product,
      price_cents: 2499,
      images: [
        {
          id: 77,
          side: "front",
          alt: "Fresh front photo",
          is_primary: true,
          urls: {
            sm: "/images/sm.webp",
            md: "/images/md.webp",
            lg: "/images/lg.webp",
            png: "/images/png.png",
          },
        },
      ],
    };
    getAdminProductMock.mockResolvedValueOnce(apiProduct);

    renderEditor("/admin/products/5/edit", {
      product: staleProduct,
      categories: staleCategories,
      saved: true,
    });

    expect(await screen.findByLabelText("Name")).toHaveValue(product.name);
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(getAdminProductMock.mock.calls[0]?.[0]).toBe(5);
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Price (USD)")).toHaveValue("24.99");
    expect(screen.queryByDisplayValue("9.99")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Stale product")).not.toBeInTheDocument();
    const photo = screen.getByRole("img", { name: "Fresh front photo" });
    expect(photo).toHaveAttribute("src", "/images/sm.webp");
    expect(screen.getByLabelText("Alt text for photo 77")).toHaveValue(
      "Fresh front photo",
    );
    const category = screen.getByLabelText("Category") as HTMLSelectElement;
    expect(
      within(category)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Select a category", "Coffee", "Decaf (inactive)"]);
  });

  it("consumes the saved notice once and clears the history state while keeping the message visible", async () => {
    renderEditor("/admin/products/5/edit?tab=basics", { saved: true });

    expect(await screen.findByText("Product saved.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
    await waitFor(() =>
      expect(screen.getByTestId("location-state")).toHaveTextContent("null"),
    );
    expect(screen.getByTestId("location-url")).toHaveTextContent(
      "/admin/products/5/edit?tab=basics",
    );
    expect(screen.getByText("Product saved.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);
  });

  it("clears legacy product and categories history state without treating it as a saved notice", async () => {
    renderEditor("/admin/products/5/edit", {
      product,
      categories,
    });

    expect(await screen.findByLabelText("Name")).toHaveValue(product.name);
    await waitFor(() =>
      expect(screen.getByTestId("location-state")).toHaveTextContent("null"),
    );
    expect(screen.queryByText("Product saved.")).not.toBeInTheDocument();
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);
  });

  it("shows a loading skeleton while fetching, sets the title and aborts on unmount", () => {
    getAdminProductMock.mockImplementation(
      () => new Promise<AdminProduct>(() => {}),
    );
    const { unmount } = renderEditor("/admin/products/5/edit");

    expect(
      screen.getByRole("status", { name: "Loading product form" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit product" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Edit product — Products admin — Paradise Roasters");
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    const [id, signal] = getAdminProductMock.mock.calls[0];
    expect(id).toBe(5);
    expect(signal).toBeInstanceOf(AbortSignal);
    if (!signal) throw new Error("Expected getAdminProduct to get a signal.");
    expect(signal.aborted).toBe(false);
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("loads and fills every field from getAdminProduct with USD read-only", async () => {
    await renderEditEditor();

    expect(screen.getByLabelText("Category")).toHaveValue("2");
    expect(screen.getByLabelText("Name")).toHaveValue("Ethiopia Yirgacheffe");
    expect(screen.getByLabelText("Subtitle")).toHaveValue("Bright and floral");
    expect(screen.getByLabelText("Slug")).toHaveValue("ethiopia-yirgacheffe");
    expect(
      screen.getByText("Lowercase letters, numbers and hyphens."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("SKU")).toHaveValue("ETH-YIR");
    expect(screen.getByLabelText("Tagline")).toHaveValue("A morning favorite");
    expect(screen.getByLabelText("Description")).toHaveValue(
      "A bright washed coffee.",
    );
    expect(screen.getByLabelText("Price (USD)")).toHaveValue("18.99");
    const currency = screen.getByLabelText("Currency");
    expect(currency).toHaveValue("USD");
    expect(currency).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Stock")).toHaveValue("12");
    expect(screen.getByLabelText("Weight (grams)")).toHaveValue("340");
    expect(screen.getByLabelText("Roast level")).toHaveValue("light");
    expect(screen.getByLabelText("Grind")).toHaveValue("whole_bean");
    expect(screen.getByLabelText("Process")).toHaveValue("Washed");
    expect(screen.getByLabelText("Varietal")).toHaveValue("Heirloom");
    expect(screen.getByLabelText("Origin")).toHaveValue("Ethiopia");
    expect(screen.getByLabelText("Altitude (ft)")).toHaveValue("1900");
    expect(screen.getByLabelText("Tasting notes")).toHaveValue(
      "Jasmine\nBlueberry",
    );
    expect(screen.getByLabelText("Tasting summary")).toHaveValue(
      "Floral and juicy.",
    );
    expect(screen.getByLabelText("Active")).toBeChecked();
    expect(screen.getByLabelText("Featured")).toBeChecked();
    expect(screen.getByLabelText("Sort order")).toHaveValue("3");
    expect(document.title).toBe("Edit product — Products admin — Paradise Roasters");
    expect(document.querySelector('[name="is_visible"]')).toBeNull();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
    expect(
      screen.getByRole("heading", { level: 2, name: "Photos" }),
    ).toBeInTheDocument();
  });

  it("shows the featured rule and warns when the loaded product is featured but hidden", async () => {
    getAdminProductMock.mockResolvedValueOnce({
      ...product,
      is_featured: true,
      is_active: true,
      is_visible: false,
    });
    await renderEditEditor();

    expect(
      screen.getByText("Home shows the first three featured products."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Featured on Home, but hidden: customers will not see it.",
      ),
    ).toBeInTheDocument();
  });

  it("warns when Active is unchecked while Featured is checked and clears it when Active is restored", async () => {
    await renderEditEditor();
    const user = userEvent.setup();
    const warning = "Featured on Home, but hidden: customers will not see it.";

    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("Active"));
    expect(screen.getByText(warning)).toBeInTheDocument();
    await user.click(screen.getByLabelText("Active"));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  it("shows empty inputs for nullable fields", async () => {
    getAdminProductMock.mockResolvedValueOnce({
      ...product,
      category_id: 1,
      subtitle: null,
      tagline: null,
      process: null,
      varietal: null,
      origin: null,
      altitude_ft: null,
      tasting_notes: null,
      tasting_summary: null,
      stock: 0,
      sort_order: 0,
      is_active: false,
      is_featured: false,
    });
    await renderEditEditor();

    expect(screen.getByLabelText("Category")).toHaveValue("1");
    expect(screen.getByLabelText("Subtitle")).toHaveValue("");
    expect(screen.getByLabelText("Tagline")).toHaveValue("");
    expect(screen.getByLabelText("Process")).toHaveValue("");
    expect(screen.getByLabelText("Varietal")).toHaveValue("");
    expect(screen.getByLabelText("Origin")).toHaveValue("");
    expect(screen.getByLabelText("Altitude (ft)")).toHaveValue("");
    expect(screen.getByLabelText("Tasting notes")).toHaveValue("");
    expect(screen.getByLabelText("Tasting summary")).toHaveValue("");
    expect(screen.getByLabelText("Stock")).toHaveValue("0");
    expect(screen.getByLabelText("Sort order")).toHaveValue("0");
    expect(screen.getByLabelText("Active")).not.toBeChecked();
    expect(screen.getByLabelText("Featured")).not.toBeChecked();
  });

  it("sends only changed fields, keeps the saved values and updates the baseline", async () => {
    await renderEditEditor();
    const user = userEvent.setup();

    await replaceValue(user, "Name", "New name");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    const [id, firstPayload] = updateAdminProductMock.mock.calls[0];
    expect(id).toBe(5);
    expect(firstPayload).toEqual({ name: "New name" });
    expect(Object.keys(firstPayload)).toEqual(["name"]);
    expect(await screen.findByText("Product saved.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
    expect(screen.getByLabelText("Name")).toHaveValue("New name");
    expect(screen.getByLabelText("Stock")).toHaveValue("12");

    await replaceValue(user, "Stock", "31");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledTimes(2);
    expect(updateAdminProductMock.mock.calls[1]).toEqual([5, { stock: 31 }]);
    expect(await screen.findByText("Product saved.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(
      "No changes to save.",
    );
  });

  it("edits every write field and sends all changed values without read-only fields", async () => {
    await renderEditEditor();
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText("Category"), "1");
    await replaceValue(user, "Name", "Kenya AA");
    await replaceValue(user, "Subtitle", "New subtitle");
    await replaceValue(user, "Slug", "kenya-aa");
    await replaceValue(user, "SKU", "KEN-AA");
    await replaceValue(user, "Tagline", "New tagline");
    await replaceValue(user, "Description", "New description.");
    await replaceValue(user, "Price (USD)", "20.5");
    await replaceValue(user, "Stock", "30");
    await replaceValue(user, "Weight (grams)", "500");
    await user.selectOptions(screen.getByLabelText("Roast level"), "dark");
    await user.selectOptions(screen.getByLabelText("Grind"), "ground");
    await replaceValue(user, "Process", "Natural");
    await replaceValue(user, "Varietal", "SL28");
    await replaceValue(user, "Origin", "Kenya");
    await replaceValue(user, "Altitude (ft)", "1750");
    fireEvent.change(screen.getByLabelText("Tasting notes"), {
      target: { value: "Blackcurrant\nCitrus" },
    });
    await replaceValue(user, "Tasting summary", "New summary.");
    await user.click(screen.getByLabelText("Active"));
    await user.click(screen.getByLabelText("Featured"));
    await replaceValue(user, "Sort order", "4");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    const [id, payload] = updateAdminProductMock.mock.calls[0];
    expect(id).toBe(5);
    expect(payload).toEqual({
      category_id: 1,
      name: "Kenya AA",
      subtitle: "New subtitle",
      slug: "kenya-aa",
      sku: "KEN-AA",
      tagline: "New tagline",
      description: "New description.",
      price_cents: 2050,
      stock: 30,
      weight_grams: 500,
      roast_level: "dark",
      grind: "ground",
      process: "Natural",
      varietal: "SL28",
      origin: "Kenya",
      altitude_ft: 1750,
      tasting_notes: ["Blackcurrant", "Citrus"],
      tasting_summary: "New summary.",
      is_active: false,
      is_featured: false,
      sort_order: 4,
    });
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("currency");
    expect(payload).not.toHaveProperty("is_visible");
    expect(payload).not.toHaveProperty("images");
    expect(payload).not.toHaveProperty("updated_at");
  });

  it("clears a nullable field by sending null when it is emptied", async () => {
    await renderEditEditor();
    const user = userEvent.setup();

    await replaceValue(user, "Altitude (ft)", "");
    await replaceValue(user, "Tasting notes", "");
    await replaceValue(user, "Subtitle", "   ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateAdminProductMock).toHaveBeenCalledWith(5, {
      subtitle: null,
      altitude_ft: null,
      tasting_notes: null,
    });
  });

  it("shows 422 field errors inline without a general alert and keeps edited content", async () => {
    updateAdminProductMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        name: ["The name field is required."],
        "tasting_notes.0": ["The tasting note field is required."],
      }),
    );
    await renderEditEditor();
    const user = userEvent.setup();
    await replaceValue(user, "Name", "Keep me");
    fireEvent.change(screen.getByLabelText("Tasting notes"), {
      target: { value: "Keep notes" },
    });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const name = screen.getByLabelText("Name");
    expect(name).toHaveValue("Keep me");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("The name field is required.");
    const notes = screen.getByLabelText("Tasting notes");
    expect(notes).toHaveValue("Keep notes");
    expect(notes).toHaveAttribute("aria-invalid", "true");
    expect(notes).toHaveAccessibleDescription(
      "The tasting note field is required.",
    );
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
    expect(alerts[0]).not.toHaveTextContent(
      "The name field is required.",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("focuses SKU and shows the summary alert after a 422 on sku", async () => {
    updateAdminProductMock.mockRejectedValueOnce(
      new ApiError(422, "The given data was invalid.", {
        sku: ["The sku has already been taken."],
      }),
    );
    await renderEditEditor();
    const user = userEvent.setup();
    await replaceValue(user, "SKU", "DUP-SKU");

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByLabelText("SKU")).toHaveFocus());
    expect(updateAdminProductMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please fix the highlighted fields.",
    );
    const sku = screen.getByLabelText("SKU");
    expect(sku).toHaveValue("DUP-SKU");
    expect(sku).toHaveAttribute("aria-invalid", "true");
    expect(sku).toHaveAccessibleDescription(
      "The sku has already been taken.",
    );
  });

  it("keeps the edited content and shows a general alert on network errors", async () => {
    updateAdminProductMock.mockRejectedValueOnce(new Error("Server down"));
    await renderEditEditor();
    const user = userEvent.setup();

    await replaceValue(user, "Name", "Don't lose me");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't save the product. Please try again.",
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Don't lose me");
    expect(screen.getByLabelText("Stock")).toHaveValue("12");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an alert with the API message on a non-422 API error and keeps content", async () => {
    updateAdminProductMock.mockRejectedValueOnce(
      new ApiError(503, "We couldn't save the product right now."),
    );
    await renderEditEditor();
    const user = userEvent.setup();

    await replaceValue(user, "Name", "Keep me");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't save the product right now.",
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Keep me");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("shows a not-found state with a link back to the admin list on 404", async () => {
    getAdminProductMock.mockRejectedValueOnce(
      new ApiError(404, "Product not found."),
    );
    renderEditor("/admin/products/999/edit");

    expect(await screen.findByText("Product not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Products" })).toHaveAttribute(
      "href",
      "/admin/products",
    );
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit product" }),
    ).toBeInTheDocument();
  });

  it.each(["not-a-number", "0", "1.5"])(
    "treats the invalid id %s as not found without calling the API",
    (idParam) => {
      renderEditor(`/admin/products/${idParam}/edit`);

      expect(screen.getByText("Product not found")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Back to Products" }),
      ).toHaveAttribute("href", "/admin/products");
      expect(getAdminProductMock).not.toHaveBeenCalled();
      expect(listAdminCategoriesMock).not.toHaveBeenCalled();
    },
  );

  it("shows a load error with Try again that retries the request", async () => {
    getAdminProductMock
      .mockRejectedValueOnce(new Error("Server down"))
      .mockResolvedValueOnce(product);
    renderEditor("/admin/products/5/edit");
    const user = userEvent.setup();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We couldn't load this product. Please try again.",
    );
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Name")).toHaveValue(
      "Ethiopia Yirgacheffe",
    );
    expect(getAdminProductMock).toHaveBeenCalledTimes(2);
  });

  it("disables the form while a save is pending and announces when it settles", async () => {
    let resolveUpdate: (value: AdminProduct) => void = () => {};
    updateAdminProductMock.mockReturnValueOnce(
      new Promise<AdminProduct>((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    await renderEditEditor();
    const user = userEvent.setup();
    await replaceValue(user, "Name", "Pending name");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByLabelText("Category")).toBeDisabled();

    resolveUpdate({ ...product, name: "Pending name" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
  });
});
