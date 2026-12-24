import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../../App";
import type { AuthContextValue } from "../../../auth/authContext";
import { makeAuth, testUser, withAuth } from "../../../auth/testAuth";
import {
  listAdminProducts,
  type AdminProduct,
} from "../../../lib/productAdminApi";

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
  listAdminProductsMock.mockResolvedValue([product]);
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

describe("App route /admin/products", () => {
  it("renders the products admin list for an authenticated admin", async () => {
    renderApp(
      "/admin/products",
      makeAuth({
        status: "authenticated",
        user: { ...testUser, role: "admin" },
      }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Products" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Ethiopia Yirgacheffe")).toBeInTheDocument();
    expect(listAdminProductsMock).toHaveBeenCalledTimes(1);
    expect(document.title).toBe("Products admin — Paradise Roasters");
  });

  it("keeps /admin/products behind AdminRoute for guests", async () => {
    renderApp("/admin/products", makeAuth({ status: "guest" }));

    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 1, name: "Products" }),
    ).not.toBeInTheDocument();
    expect(listAdminProductsMock).not.toHaveBeenCalled();
  });
});
