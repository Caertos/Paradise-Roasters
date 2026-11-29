import { useEffect } from "react";
import { useAuth } from "@/auth/useAuth";
import { useCart } from "@/cart/useCart";
import type { Cart as CartData } from "@/lib/cartApi";
import CartLineItem from "./CartLineItem";
import { CartEmpty, CartLoadError, CartSkeleton } from "./CartStates";
import CartSummary from "./CartSummary";
import { unitsLabel } from "./cartFormat";

import "./cart.css";

const TITLE = "Your cart — Paradise Roasters";

/** Sets the tab title while mounted and restores the previous one after. */
function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

function heroSubtitle(cart: CartData | null): string {
  if (cart === null) return "Gathering your coffees…";
  if (cart.items.length === 0) return "Your cart is empty — let's fix that.";
  if (cart.summary.units === 0) return "Some items need your attention.";
  return `You have ${unitsLabel(cart.summary.units)} ready to roast.`;
}

function CartBody() {
  const { cart, status, reload } = useCart();
  const { status: authStatus } = useAuth();
  const loadFailed = status === "error";

  if (cart === null || (loadFailed && cart.items.length === 0)) {
    return loadFailed ? <CartLoadError onRetry={reload} /> : <CartSkeleton />;
  }
  if (cart.items.length === 0) return <CartEmpty />;

  return (
    <>
      {loadFailed && <CartLoadError onRetry={reload} />}
      <div className="cart-layout">
        <div className="cart-items">
          <h2 className="section-title">Items</h2>
          <ul className="cart-items__list">
            {cart.items.map((line) => (
              <CartLineItem key={line.product_id} line={line} />
            ))}
          </ul>
        </div>
        <CartSummary
          summary={cart.summary}
          isGuest={authStatus === "guest"}
        />
      </div>
    </>
  );
}

export default function Cart() {
  const { cart } = useCart();
  useDocumentTitle(TITLE);

  return (
    <div className="cart page-bg">
      <section className="page-hero">
        <div className="container">
          <h1 className="page-hero__title">Your Cart</h1>
          <p className="page-hero__subtitle">{heroSubtitle(cart)}</p>
        </div>
      </section>

      <section className="cart-section">
        <div className="container">
          <CartBody />
        </div>
      </section>
    </div>
  );
}
