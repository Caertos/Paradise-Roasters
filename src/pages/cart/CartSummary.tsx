import { useId } from "react";
import { Link } from "react-router-dom";
import type { CartSummary as CartSummaryData } from "@/lib/cartApi";
import { unitsLabel } from "./cartFormat";

interface CartSummaryProps {
  summary: CartSummaryData;
  /** Guests get a note inviting them to log in. */
  isGuest: boolean;
}

/** Units, subtotal and the (not yet available) checkout. */
export default function CartSummary({ summary, isGuest }: CartSummaryProps) {
  const titleId = useId();
  const noteId = useId();

  return (
    <aside className="cart-summary" aria-labelledby={titleId}>
      <div className="cart-summary__card">
        <h2 id={titleId} className="cart-summary__title">
          Order summary
        </h2>
        <div className="cart-summary__row">
          <span>Items</span>
          <span>{unitsLabel(summary.units)}</span>
        </div>
        <div className="cart-summary__divider" />
        <div className="cart-summary__row cart-summary__row--total">
          <span>Subtotal</span>
          <span>{summary.subtotal.formatted}</span>
        </div>
        <p className="cart-summary__shipping">
          Shipping: Calculated at checkout
        </p>
        {/* TODO(module 4): enable checkout once orders exist. */}
        <button
          type="button"
          className="cart-summary__checkout"
          disabled
          aria-describedby={noteId}
        >
          Proceed to checkout
        </button>
        <p id={noteId} className="cart-summary__soon">
          Checkout is coming soon
        </p>
        <Link to="/products" className="cart-summary__continue">
          ← Continue shopping
        </Link>
      </div>
      {isGuest && (
        <p className="cart-summary__login">
          Have an account? <Link to="/login?redirect=/cart">Log in</Link> to
          save your cart across devices.
        </p>
      )}
    </aside>
  );
}
