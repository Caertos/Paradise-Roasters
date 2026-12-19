import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { buildLoginUrl } from "../lib/api";
import { useAuth } from "./useAuth";

/** Renders its children only for an authenticated admin. */
export default function AdminRoute({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return null;
  if (status === "guest") {
    return (
      <Navigate
        to={buildLoginUrl(`${location.pathname}${location.search}`)}
        replace
      />
    );
  }
  if (user?.role !== "admin") {
    return <Navigate to="/" replace />;
  }
  return children;
}
