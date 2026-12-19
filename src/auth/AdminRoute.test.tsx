import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import AdminRoute from "./AdminRoute";
import type { AuthContextValue } from "./authContext";
import { makeAuth, testUser, withAuth } from "./testAuth";

const adminUser = { ...testUser, role: "admin" };

function LoginProbe() {
  const location = useLocation();
  return (
    <p data-testid="login-location">{`${location.pathname}${location.search}`}</p>
  );
}

function renderAt(path: string, auth: AuthContextValue) {
  return render(
    withAuth(
      auth,
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/admin/blog"
            element={
              <AdminRoute>
                <p>Admin area</p>
              </AdminRoute>
            }
          />
          <Route path="/login" element={<LoginProbe />} />
          <Route path="/" element={<p>Public home</p>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
}

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

describe("AdminRoute", () => {
  it("renders its children for an authenticated admin", () => {
    renderAt(
      "/admin/blog",
      makeAuth({ status: "authenticated", user: adminUser }),
    );

    expect(screen.getByText("Admin area")).toBeInTheDocument();
  });

  it("redirects guests to /login preserving the intended path and query", () => {
    renderAt("/admin/blog?page=2", makeAuth({ status: "guest" }));

    expect(screen.queryByText("Admin area")).not.toBeInTheDocument();
    expect(screen.getByTestId("login-location")).toHaveTextContent(
      `/login?redirect=${encodeURIComponent("/admin/blog?page=2")}`,
    );
  });

  it("redirects authenticated customers to / without rendering admin UI", () => {
    renderAt(
      "/admin/blog",
      makeAuth({ status: "authenticated", user: testUser }),
    );

    expect(screen.queryByText("Admin area")).not.toBeInTheDocument();
    expect(screen.getByText("Public home")).toBeInTheDocument();
  });

  it("renders neither admin content nor a redirect while the session is loading", () => {
    renderAt("/admin/blog", makeAuth({ status: "loading" }));

    expect(screen.queryByText("Admin area")).not.toBeInTheDocument();
    expect(screen.queryByTestId("login-location")).not.toBeInTheDocument();
    expect(screen.queryByText("Public home")).not.toBeInTheDocument();
  });
});
