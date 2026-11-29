import { Link } from "react-router-dom";

const SKELETON_LINES = 2;

/** Reserves the cart layout (lines + summary) while the first cart loads. */
export function CartSkeleton() {
  return (
    <div
      className="cart-layout cart-layout--skeleton"
      role="status"
      aria-label="Loading your cart"
    >
      <div className="cart-items">
        <h2 className="section-title">Items</h2>
        <div className="cart-items__list">
          {Array.from({ length: SKELETON_LINES }, (_, i) => (
            <div key={i} className="cart-item cart-item--skeleton">
              <div className="cart-item__thumb">
                <div className="image-placeholder cart-item__placeholder" />
              </div>
              <div className="cart-item__main">
                <div className="cart-skeleton-line" />
                <div className="cart-skeleton-line cart-skeleton-line--short" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="cart-summary">
        <div className="cart-summary__card cart-summary__card--skeleton">
          <div className="cart-skeleton-line" />
          <div className="cart-skeleton-line cart-skeleton-line--short" />
          <div className="cart-skeleton-line" />
        </div>
      </div>
    </div>
  );
}

export function CartLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="cart-message" role="alert">
      <p>We couldn't load your cart. Please try again.</p>
      <button type="button" className="cart-message__button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function CartEmpty() {
  return (
    <div className="cart-message">
      <p>Your cart is empty.</p>
      <Link to="/products" className="cart-message__button">
        Browse our coffees
      </Link>
    </div>
  );
}
