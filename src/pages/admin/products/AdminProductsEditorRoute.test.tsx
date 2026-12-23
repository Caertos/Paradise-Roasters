import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../../App";
import type { AuthContextValue } from "../../../auth/authContext";
import { makeAuth, testUser, withAuth } from "../../../auth/testAuth";
import {
  createAdminProduct,
  getAdminProduct,
  listAdminCategories,
  updateAdminProduct,
  type AdminCategory,
  type AdminProduct,
} from "../../../lib/productAdminApi";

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

function renderApp(path: string, auth: AuthContextValue) {
  return render(
    withAuth(
      auth,
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    ),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listAdminCategoriesMock.mockResolvedValue(categories);
  getAdminProductMock.mockResolvedValue(product);
  createAdminProductMock.mockResolvedValue(product);
  updateAdminProductMock.mockResolvedValue(product);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              items: [],
              summary: {
                lines: 0,
                units: 0,
                subtotal: { amount: 0, currency: "USD", formatted: "$0.00" },
              },
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("App routes /admin/products/new and /admin/products/:id/edit", () => {
  it("renders the new product editor for an authenticated admin", async () => {
    renderApp(
      "/admin/products/new",
      makeAuth({
        status: "authenticated",
        user: { ...testUser, role: "admin" },
      }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "New product" }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    expect(document.title).toBe("New product — Products admin — Paradise Roasters");
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);
    expect(getAdminProductMock).not.toHaveBeenCalled();
    expect(createAdminProductMock).not.toHaveBeenCalled();
    expect(updateAdminProductMock).not.toHaveBeenCalled();
  });

  it("renders the edit product editor for an authenticated admin", async () => {
    renderApp(
      "/admin/products/5/edit",
      makeAuth({
        status: "authenticated",
        user: { ...testUser, role: "admin" },
      }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Edit product" }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText("Name")).toHaveValue(
      "Ethiopia Yirgacheffe",
    );
    expect(document.title).toBe("Edit product — Products admin — Paradise Roasters");
    expect(getAdminProductMock).toHaveBeenCalledTimes(1);
    expect(getAdminProductMock.mock.calls[0][0]).toBe(5);
    expect(getAdminProductMock.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
    expect(listAdminCategoriesMock).toHaveBeenCalledTimes(1);
  });

  it("keeps both editor routes behind AdminRoute for guests", async () => {
    const guest = makeAuth({ status: "guest" });

    const newRoute = renderApp("/admin/products/new", guest);
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 1, name: "New product" }),
    ).not.toBeInTheDocument();
    expect(listAdminCategoriesMock).not.toHaveBeenCalled();
    newRoute.unmount();

    renderApp("/admin/products/5/edit", guest);
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 1, name: "Edit product" }),
    ).not.toBeInTheDocument();
    expect(getAdminProductMock).not.toHaveBeenCalled();
    expect(listAdminCategoriesMock).not.toHaveBeenCalled();
  });
});
