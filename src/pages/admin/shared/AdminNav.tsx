import { NavLink } from "react-router-dom";

import "./admin-nav.css";

/** Small shared navigation between the admin sections. */
export default function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Admin sections">
      <NavLink to="/admin/products" className="admin-nav__link">
        Products
      </NavLink>
      <NavLink to="/admin/blog" className="admin-nav__link">
        Blog
      </NavLink>
    </nav>
  );
}
