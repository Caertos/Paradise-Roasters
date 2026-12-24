import {
  useEffect,
  useId,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import { Link } from "react-router-dom";
import {
  deleteAdminProduct,
  listAdminProducts,
  updateAdminProduct,
  type AdminProduct,
  type AdminProductImage,
} from "../../../lib/productAdminApi";
import AdminNav from "../shared/AdminNav";
import {
  formatPriceCents,
  parseStockInput,
  STOCK_MAX,
  stockMarkerLabel,
} from "./adminProductFormat";

import "./admin-products.css";

const TITLE = "Products admin — Paradise Roasters";
const SKELETON_ROWS = 3;
const INVALID_STOCK = "Enter a whole number between 0 and 1000000.";
const FEATURED_ERROR =
  "We couldn't update the featured product. Please try again.";
const STOCK_ERROR = "We couldn't update the stock. Please try again.";
const DELETE_ERROR = "We couldn't delete the product. Please try again.";
const FEATURED_RULE = "Home shows the first three featured products.";
const FEATURED_HIDDEN_WARNING =
  "Featured on Home, but hidden: customers will not see it.";

type LoadStatus = "loading" | "success" | "error";
type SetProducts = Dispatch<SetStateAction<AdminProduct[] | null>>;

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

/** Loads the admin product list, aborting the request on unmount or retry. */
function useAdminProducts() {
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    listAdminProducts(controller.signal)
      .then((data) => {
        if (!active) return;
        setProducts(data);
        setLoadStatus("success");
      })
      .catch(() => {
        if (!active) return;
        setLoadStatus("error");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  function retry() {
    setLoadStatus("loading");
    setAttempt((count) => count + 1);
  }

  return { products, setProducts, loadStatus, retry };
}

/** Featured toggle, quick stock edit and delete with optimistic rollback. */
function useProductMutations(
  setProducts: SetProducts,
  pendingIds: number[],
  setPendingIds: Dispatch<SetStateAction<number[]>>,
) {
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function markPending(id: number, pending: boolean) {
    setPendingIds((ids) =>
      pending
        ? [...ids.filter((item) => item !== id), id]
        : ids.filter((item) => item !== id),
    );
  }

  function patchProduct(id: number, patch: Partial<AdminProduct>) {
    setProducts((current) =>
      current
        ? current.map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          )
        : current,
    );
  }

  function replaceProduct(updated: AdminProduct) {
    setProducts((current) =>
      current
        ? current.map((item) =>
            item.id === updated.id ? { ...item, ...updated } : item,
          )
        : current,
    );
  }

  function toggleFeatured(product: AdminProduct) {
    if (pendingIds.includes(product.id)) return;
    const nextFeatured = !product.is_featured;
    setActionError(null);
    patchProduct(product.id, { is_featured: nextFeatured });
    markPending(product.id, true);
    updateAdminProduct(product.id, { is_featured: nextFeatured })
      .then((updated) => {
        if (updated && typeof updated === "object") {
          replaceProduct(updated);
        }
      })
      .catch(() => {
        patchProduct(product.id, { is_featured: product.is_featured });
        setActionError(FEATURED_ERROR);
      })
      .finally(() => {
        markPending(product.id, false);
      });
  }

  function saveStock(product: AdminProduct, stock: number) {
    if (pendingIds.includes(product.id)) return;
    setActionError(null);
    patchProduct(product.id, { stock });
    markPending(product.id, true);
    updateAdminProduct(product.id, { stock })
      .then((updated) => {
        if (updated && typeof updated === "object") {
          replaceProduct(updated);
        }
      })
      .catch(() => {
        patchProduct(product.id, { stock: product.stock });
        setActionError(STOCK_ERROR);
      })
      .finally(() => {
        markPending(product.id, false);
      });
  }

  function deleteProduct(product: AdminProduct) {
    if (pendingIds.includes(product.id)) return;
    setActionError(null);
    setConfirmingId(null);
    markPending(product.id, true);
    deleteAdminProduct(product.id)
      .then(() => {
        setProducts((current) =>
          current ? current.filter((item) => item.id !== product.id) : current,
        );
      })
      .catch(() => {
        setActionError(DELETE_ERROR);
      })
      .finally(() => {
        markPending(product.id, false);
      });
  }

  return {
    confirmingId,
    setConfirmingId,
    actionError,
    toggleFeatured,
    saveStock,
    deleteProduct,
  };
}

function primaryImageOf(images: AdminProductImage[]): AdminProductImage | null {
  return images.find((image) => image.is_primary) ?? images[0] ?? null;
}

export default function AdminProductList() {
  useDocumentTitle(TITLE);
  const { products, setProducts, loadStatus, retry } = useAdminProducts();
  const [pendingIds, setPendingIds] = useState<number[]>([]);
  const {
    confirmingId,
    setConfirmingId,
    actionError,
    toggleFeatured,
    saveStock,
    deleteProduct,
  } = useProductMutations(setProducts, pendingIds, setPendingIds);

  const rows = products ?? [];
  const pending = new Set(pendingIds);

  return (
    <div className="admin-products page-bg">
      <header className="admin-products__header">
        <div className="container admin-products__header-inner">
          <AdminNav />
          <h1 className="admin-products__title">Products</h1>
          <Link to="/admin/products/new" className="admin-products__new">
            New product
          </Link>
        </div>
      </header>

      <main className="admin-products__main">
        <div className="container">
          {actionError && (
            <p className="admin-products__error" role="alert">
              {actionError}
            </p>
          )}

          {loadStatus === "success" && (
            <p className="admin-products__hint">{FEATURED_RULE}</p>
          )}

          {loadStatus === "loading" && <AdminProductsSkeleton />}
          {loadStatus === "error" && <AdminProductsLoadError onRetry={retry} />}
          {loadStatus === "success" && rows.length === 0 && (
            <AdminProductsEmpty />
          )}

          {loadStatus === "success" && rows.length > 0 && (
            <ul className="admin-products__list">
              {rows.map((product) => (
                <AdminProductRow
                  key={product.id}
                  product={product}
                  pending={pending.has(product.id)}
                  confirming={confirmingId === product.id}
                  onToggleFeatured={() => toggleFeatured(product)}
                  onSaveStock={(stock) => saveStock(product, stock)}
                  onAskDelete={() => setConfirmingId(product.id)}
                  onCancelDelete={() => setConfirmingId(null)}
                  onConfirmDelete={() => deleteProduct(product)}
                />
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}

function AdminProductsSkeleton() {
  return (
    <div
      className="admin-products__list admin-products__list--skeleton"
      role="status"
      aria-label="Loading products"
    >
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div
          key={`skeleton-${index}`}
          className="admin-product admin-product--skeleton"
          aria-hidden="true"
        >
          <div className="admin-product__thumb">
            <div
              className="image-placeholder admin-product__placeholder"
              aria-hidden="true"
            />
          </div>
          <div className="admin-product__main">
            <div className="admin-product-skeleton__line" />
            <div className="admin-product-skeleton__line admin-product-skeleton__line--short" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AdminProductsLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="admin-products__message" role="alert">
      <p>We couldn't load the products. Please try again.</p>
      <button type="button" className="admin-products__button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function AdminProductsEmpty() {
  return (
    <div className="admin-products__message">
      <p>No products yet — add the first one.</p>
      <Link to="/admin/products/new" className="admin-products__button">
        New product
      </Link>
    </div>
  );
}

interface AdminProductStockFormProps {
  product: AdminProduct;
  pending: boolean;
  onSaveStock: (stock: number) => void;
}

function AdminProductStockForm({
  product,
  pending,
  onSaveStock,
}: AdminProductStockFormProps) {
  const stockInputId = useId();
  const stockErrorId = `${stockInputId}-error`;
  const [stockDraft, setStockDraft] = useState<string | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);
  const stockValue = stockDraft ?? String(product.stock);

  function handleStockChange(value: string) {
    setStockDraft(value);
    if (stockError) setStockError(null);
  }

  function handleStockSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = parseStockInput(stockValue);
    if (value === null) {
      setStockError(INVALID_STOCK);
      return;
    }
    setStockError(null);
    setStockDraft(null);
    if (value === product.stock) return;
    onSaveStock(value);
  }

  return (
    <form
      className="admin-product__stock"
      onSubmit={handleStockSubmit}
      noValidate
    >
      <label className="admin-product__stock-label" htmlFor={stockInputId}>
        Stock for {product.name}
      </label>
      <input
        id={stockInputId}
        className={`admin-product__stock-input${stockError ? " admin-product__stock-input--invalid" : ""}`}
        type="number"
        inputMode="numeric"
        min={0}
        max={STOCK_MAX}
        step={1}
        value={stockValue}
        disabled={pending}
        aria-invalid={stockError ? true : undefined}
        aria-describedby={stockError ? stockErrorId : undefined}
        onChange={(event) => handleStockChange(event.target.value)}
      />
      <button
        type="submit"
        className="admin-product__save"
        disabled={pending}
        aria-label={`Save stock for ${product.name}`}
      >
        Save
      </button>
      {stockError && (
        <p
          id={stockErrorId}
          className="admin-product__stock-error"
          role="alert"
        >
          {stockError}
        </p>
      )}
    </form>
  );
}

interface AdminProductRowProps {
  product: AdminProduct;
  pending: boolean;
  confirming: boolean;
  onToggleFeatured: () => void;
  onSaveStock: (stock: number) => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

function AdminProductRow({
  product,
  pending,
  confirming,
  onToggleFeatured,
  onSaveStock,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: AdminProductRowProps) {
  const primary = primaryImageOf(product.images);
  const marker = stockMarkerLabel(product.stock);
  const markerVariant = product.stock <= 0 ? "out" : "low";

  return (
    <li className="admin-product">
      <div className="admin-product__thumb">
        {primary ? (
          <img
            className="admin-product__photo"
            src={primary.urls.sm}
            alt={primary.alt}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div
            className="image-placeholder admin-product__placeholder"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="admin-product__main">
        <h2 className="admin-product__title">{product.name}</h2>
        <div className="admin-product__meta">
          <span className="admin-product__sku">SKU: {product.sku}</span>
          <span className="admin-product__price">
            {formatPriceCents(product.price_cents)}
          </span>
          <span
            className={`admin-product__status admin-product__status--${product.is_visible ? "visible" : "hidden"}`}
          >
            {product.is_visible ? "Visible" : "Hidden"}
          </span>
          {marker && (
            <span
              className={`admin-product__stock-state admin-product__stock-state--${markerVariant}`}
            >
              {marker}
            </span>
          )}
        </div>
        {product.is_featured && !product.is_visible && (
          <p className="admin-product__warning">{FEATURED_HIDDEN_WARNING}</p>
        )}
      </div>

      <div className="admin-product__actions">
        <button
          type="button"
          className={`admin-product__featured${product.is_featured ? " admin-product__featured--on" : ""}`}
          aria-pressed={product.is_featured}
          aria-label={`Feature ${product.name}`}
          disabled={pending}
          onClick={onToggleFeatured}
        >
          {product.is_featured ? "★ Featured" : "☆ Feature"}
        </button>

        <AdminProductStockForm
          product={product}
          pending={pending}
          onSaveStock={onSaveStock}
        />

        <Link to={`/admin/products/${product.id}/edit`} className="admin-product__link">
          Edit
        </Link>

        {confirming ? (
          <div
            className="admin-product__confirm"
            role="group"
            aria-label={`Confirm delete ${product.name}`}
          >
            <button
              type="button"
              className="admin-product__delete admin-product__delete--confirm"
              disabled={pending}
              onClick={onConfirmDelete}
            >
              Confirm delete
            </button>
            <button
              type="button"
              className="admin-product__cancel"
              disabled={pending}
              onClick={onCancelDelete}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="admin-product__delete"
            disabled={pending}
            onClick={onAskDelete}
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}
