import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { useCart } from "../../cart/useCart";
import { cartItem, navItems, type NavItem } from "./nav.config";

import "./navbar.css";

const guestItems: NavItem[] = [
  { label: "Login", href: "/login" },
  { label: "Register", href: "/register" },
];

/** "Cart", or "Cart, 3 items" when it holds something. */
function cartLinkLabel(units: number): string {
  if (units === 0) return "Cart";
  return `Cart, ${units} ${units === 1 ? "item" : "items"}`;
}

const Navbar = () => {
  const [open, setOpen] = useState(false);
  const { status, user, logout } = useAuth();
  const { units } = useCart();
  const navigate = useNavigate();

  const close = () => setOpen(false);

  const renderLink = (item: NavItem) => (
    <li key={item.href} className="nav-item">
      <NavLink to={item.href} className="nav-link" onClick={close}>
        {item.label}
      </NavLink>
    </li>
  );

  async function handleLogout() {
    close();
    await logout();
    navigate("/");
  }

  return (
    <nav className="navbar">
      <button
        className={`hamburger ${open ? "hamburger--open" : ""}`}
        onClick={() => setOpen(!open)}
        aria-label="Toggle menu"
        type="button"
      >
        <span />
        <span />
        <span />
      </button>
      <button
        type="button"
        className={`nav-backdrop ${open ? "nav-backdrop--visible" : ""}`}
        onClick={close}
        aria-label="Close menu"
      />
      <ul className={`nav-list ${open ? "nav-list--open" : ""}`}>
        {navItems.map(renderLink)}
        {status === "guest" && guestItems.map(renderLink)}
        {status === "authenticated" && user && (
          <>
            {user.role === "admin" && (
              <li className="nav-item">
                <NavLink to="/admin/blog" className="nav-link" onClick={close}>
                  Admin
                </NavLink>
              </li>
            )}
            <li className="nav-item">
              <NavLink
                to="/user"
                className="nav-link nav-link--user"
                onClick={close}
                title={user.name}
              >
                <span className="nav-link__name">{user.name}</span>
              </NavLink>
            </li>
            <li className="nav-item">
              <button
                type="button"
                className="nav-link nav-link--button"
                onClick={handleLogout}
              >
                Logout
              </button>
            </li>
          </>
        )}
        <li className="nav-item">
          <NavLink
            to={cartItem.href}
            className="nav-link"
            onClick={close}
            aria-label={cartLinkLabel(units)}
          >
            {cartItem.label}
            {units > 0 && (
              <span className="cart-badge" aria-hidden="true">
                {units > 99 ? "99+" : units}
              </span>
            )}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
};

export default Navbar;
