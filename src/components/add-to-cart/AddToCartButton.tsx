import { useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/catalogApi";
import { toApiError } from "@/lib/cartApi";
import { useCart } from "@/cart/useCart";
import Button from "@/components/button/Button";

import "./add-to-cart.css";

/** How long "Added to cart" stays on screen. */
const CONFIRMATION_MS = 3000;

type Feedback =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "success" }
  | { kind: "error"; message: string };

interface AddToCartButtonProps {
  product: Product;
  className?: string;
}

/**
 * Adds one unit of `product` to the cart. Disabled while the product is out
 * of stock and while an add is in flight; the outcome is announced politely.
 */
export default function AddToCartButton({
  product,
  className,
}: AddToCartButtonProps) {
  const { add } = useCart();
  const [feedback, setFeedback] = useState<Feedback>({ kind: "idle" });
  // A ref, not state: a second click in the same tick must see the flag.
  const pendingRef = useRef(false);

  useEffect(() => {
    if (feedback.kind !== "success") return;
    const timer = window.setTimeout(
      () => setFeedback({ kind: "idle" }),
      CONFIRMATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const pending = feedback.kind === "pending";
  const outOfStock = product.stock_status === "out_of_stock";

  function handleClick() {
    if (pendingRef.current || outOfStock) return;
    pendingRef.current = true;
    setFeedback({ kind: "pending" });
    add(product)
      .then(() => {
        pendingRef.current = false;
        setFeedback({ kind: "success" });
      })
      .catch((error: unknown) => {
        pendingRef.current = false;
        setFeedback({ kind: "error", message: toApiError(error).message });
      });
  }

  let message = "";
  if (feedback.kind === "success") message = "Added to cart";
  else if (feedback.kind === "error") message = feedback.message;

  return (
    <div className="add-to-cart">
      <Button
        className={className}
        disabled={outOfStock || pending}
        aria-busy={pending}
        onClick={handleClick}
      >
        {pending ? "Adding…" : "Add to cart"}
      </Button>
      <p
        className={`add-to-cart__status${feedback.kind === "error" ? " add-to-cart__status--error" : ""}`}
        aria-live="polite"
      >
        {message}
      </p>
    </div>
  );
}
