import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import ProductPhoto from "@/components/product-photo/ProductPhoto";
import { useCart } from "@/cart/useCart";
import { toApiError, type Cart, type CartLine } from "@/lib/cartApi";
import type { Product } from "@/lib/catalogApi";

/** The thumbnail is 5rem wide (4–4.5rem on phones). */
const THUMB_SIZES = "80px";

interface LineActions {
  pending: boolean;
  error: string | null;
  /** Runs one cart action at a time; a failure is kept for the line. */
  run: (action: () => Promise<Cart>) => void;
}

/** One action at a time per line, with the API message kept on failure. */
function useLineActions(): LineActions {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not state: a second click in the same tick must see the flag.
  const pendingRef = useRef(false);

  function run(action: () => Promise<Cart>) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    action().then(
      () => {
        pendingRef.current = false;
        setPending(false);
      },
      (reason: unknown) => {
        pendingRef.current = false;
        setPending(false);
        setError(toApiError(reason).message);
      },
    );
  }

  return { pending, error, run };
}

function productPath(product: Product): string {
  return `/products/${encodeURIComponent(product.slug)}`;
}

function LineThumb({ product }: { product: Product | null }) {
  if (!product?.image) {
    return (
      <div className="cart-item__thumb">
        <div className="image-placeholder cart-item__placeholder" />
      </div>
    );
  }
  // The name link next to it is the accessible one; this is a mouse shortcut.
  return (
    <Link
      to={productPath(product)}
      className="cart-item__thumb"
      tabIndex={-1}
      aria-hidden="true"
    >
      <ProductPhoto image={product.image} sizes={THUMB_SIZES} />
    </Link>
  );
}

interface StepperProps {
  line: CartLine;
  name: string;
  actions: LineActions;
}

/** − / value / +. "−" is disabled at 1: only "Remove" takes a line out. */
function Stepper({ line, name, actions }: StepperProps) {
  const { setQuantity } = useCart();
  const { pending, run } = actions;
  const { product_id: productId, quantity } = line;

  return (
    <div
      className="cart-item__qty"
      role="group"
      aria-label={`Quantity of ${name}`}
    >
      <button
        type="button"
        className="qty-btn"
        aria-label={`Decrease quantity of ${name}`}
        disabled={pending || quantity <= 1}
        onClick={() => run(() => setQuantity(productId, quantity - 1))}
      >
        −
      </button>
      <span className="qty-value">{quantity}</span>
      <button
        type="button"
        className="qty-btn"
        aria-label={`Increase quantity of ${name}`}
        disabled={pending}
        onClick={() => run(() => setQuantity(productId, quantity + 1))}
      >
        +
      </button>
    </div>
  );
}

function statusNotice(line: CartLine): string | null {
  switch (line.status) {
    case "quantity_adjusted":
      return `Only ${line.quantity} available — we updated your cart.`;
    case "out_of_stock":
      return "Out of stock";
    case "unavailable":
      return "This product is no longer available";
    default:
      return null;
  }
}

/**
 * One cart line. Purchasable lines (available, adjusted) get the stepper and
 * a line total; out-of-stock and unavailable lines can only be removed.
 */
export default function CartLineItem({ line }: { line: CartLine }) {
  const { remove } = useCart();
  const actions = useLineActions();
  const { product } = line;
  const purchasable =
    line.status === "available" || line.status === "quantity_adjusted";
  const name = product?.name ?? "unavailable product";
  const notice = statusNotice(line);

  return (
    <li className={`cart-item${purchasable ? "" : " cart-item--inactive"}`}>
      <LineThumb product={line.status === "unavailable" ? null : product} />
      <div className="cart-item__main">
        {product && line.status !== "unavailable" && (
          <Link to={productPath(product)} className="cart-item__link">
            <h3 className="cart-item__name">{product.name}</h3>
            {product.subtitle && (
              <span className="cart-item__subtitle">{product.subtitle}</span>
            )}
          </Link>
        )}
        {line.unit_price && (
          <p className="cart-item__unit">{`${line.unit_price.formatted} each`}</p>
        )}
        {notice && (
          <p
            className={`cart-item__notice cart-item__notice--${line.status}`}
          >
            {notice}
          </p>
        )}
        {actions.error && (
          <p className="cart-item__error" role="alert">
            {actions.error}
          </p>
        )}
      </div>
      {purchasable && <Stepper line={line} name={name} actions={actions} />}
      {purchasable && line.line_total && (
        <div className="cart-item__subtotal">{line.line_total.formatted}</div>
      )}
      <button
        type="button"
        className="cart-item__remove"
        aria-label={`Remove ${name}`}
        disabled={actions.pending}
        onClick={() => actions.run(() => remove(line.product_id))}
      >
        Remove
      </button>
    </li>
  );
}
