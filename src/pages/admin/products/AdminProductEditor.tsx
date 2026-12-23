import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError, type FieldErrors } from "../../../lib/api";
import {
  createAdminProduct,
  getAdminProduct,
  listAdminCategories,
  updateAdminProduct,
  type AdminCategory,
  type AdminProduct,
  type AdminProductImage,
} from "../../../lib/productAdminApi";
import AdminNav from "../shared/AdminNav";
import AdminProductPhotos from "./AdminProductPhotos";
import {
  buildCreatePayload,
  buildUpdatePayload,
  createBlankProductForm,
  formFromProduct,
  isFeaturedButHidden,
  partitionProductServerErrors,
  validateProductForm,
  type ProductFormState,
} from "./adminProductEditorModel";

import "./product-editor.css";

const NEW_TITLE = "New product — Products admin — Paradise Roasters";
const EDIT_TITLE = "Edit product — Products admin — Paradise Roasters";
const SAVE_FALLBACK = "We couldn't save the product. Please try again.";
const LOAD_ERROR = "We couldn't load this product. Please try again.";
const CATEGORIES_LOAD_ERROR =
  "We couldn't load the categories. Please try again.";
const SAVED_MESSAGE = "Product saved.";
const NO_CHANGES_MESSAGE = "No changes to save.";
const SLUG_HELP_NEW = "Leave empty to generate it from the name.";
const SLUG_HELP_EDIT = "Lowercase letters, numbers and hyphens.";
const TASTING_NOTES_HELP =
  "One note per line, up to 10 notes of 60 characters each.";
const SKELETON_LABEL = "Loading product form";
const FEATURED_RULE = "Home shows the first three featured products.";
const FEATURED_HIDDEN_WARNING =
  "Featured on Home, but hidden: customers will not see it.";
const FIELD_ERROR_SUMMARY = "Please fix the highlighted fields.";
/** Visual (DOM) order of the editable fields, used to focus the first error. */
const FIELD_FOCUS_ORDER = [
  "category_id",
  "name",
  "subtitle",
  "slug",
  "sku",
  "tagline",
  "description",
  "price_cents",
  "stock",
  "weight_grams",
  "sort_order",
  "is_active",
  "is_featured",
  "roast_level",
  "grind",
  "process",
  "varietal",
  "origin",
  "altitude_ft",
  "tasting_notes",
  "tasting_summary",
] as const;

type LoadStatus = "loading" | "success" | "error" | "notfound";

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

function parseProductId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function readSavedFlag(state: unknown): boolean {
  if (!state || typeof state !== "object") return false;
  return (state as { saved?: unknown }).saved === true;
}

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return promise.then(
    (value): Settled<T> => ({ ok: true, value }),
    (error: unknown): Settled<T> => ({ ok: false, error }),
  );
}

export default function AdminProductEditor() {
  const { id } = useParams<{ id?: string }>();
  const isNew = id === undefined;
  useDocumentTitle(isNew ? NEW_TITLE : EDIT_TITLE);

  return (
    <div className="product-editor page-bg">
      <header className="product-editor__header">
        <div className="container product-editor__header-inner">
          <AdminNav />
          <Link to="/admin/products" className="product-editor__back">
            ← Back to Products
          </Link>
          <h1 className="product-editor__title">
            {isNew ? "New product" : "Edit product"}
          </h1>
        </div>
      </header>

      <main className="product-editor__main">
        <div className="container">
          {isNew ? <NewProductLoader /> : <EditLoader idParam={id ?? ""} />}
        </div>
      </main>
    </div>
  );
}

function NewProductLoader() {
  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    listAdminCategories(controller.signal)
      .then((data) => {
        if (!active) return;
        setCategories(data);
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

  if (loadStatus === "loading") return <ProductEditorSkeleton />;
  if (loadStatus === "error") {
    return <ProductLoadError message={CATEGORIES_LOAD_ERROR} onRetry={retry} />;
  }
  if (categories === null) return <ProductEditorSkeleton />;

  return (
    <ProductEditor
      productId={null}
      initialProduct={null}
      categories={categories}
      initialSaved={false}
    />
  );
}

function EditLoader({ idParam }: { idParam: string }) {
  const productId = parseProductId(idParam);
  if (productId === null) return <ProductNotFound />;
  return <EditProductLoader key={productId} productId={productId} />;
}

function EditProductLoader({ productId }: { productId: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const [initialSaved] = useState(() => readSavedFlag(location.state));
  const hasHistoryState =
    location.state !== null && location.state !== undefined;

  useEffect(() => {
    if (!hasHistoryState) return;
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
  }, [hasHistoryState, navigate, location.pathname, location.search]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    Promise.all([
      settle(getAdminProduct(productId, controller.signal)),
      settle(listAdminCategories(controller.signal)),
    ]).then(([productResult, categoriesResult]) => {
      if (!active) return;
      if (!productResult.ok) {
        if (
          productResult.error instanceof ApiError &&
          productResult.error.status === 404
        ) {
          setLoadStatus("notfound");
        } else {
          setLoadStatus("error");
        }
        return;
      }
      if (!categoriesResult.ok) {
        setLoadStatus("error");
        return;
      }
      setProduct(productResult.value);
      setCategories(categoriesResult.value);
      setLoadStatus("success");
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [productId, attempt]);

  function retry() {
    setLoadStatus("loading");
    setAttempt((count) => count + 1);
  }

  if (loadStatus === "loading") return <ProductEditorSkeleton />;
  if (loadStatus === "notfound") return <ProductNotFound />;
  if (loadStatus === "error") {
    return <ProductLoadError message={LOAD_ERROR} onRetry={retry} />;
  }
  if (product === null || categories === null) {
    return <ProductEditorSkeleton />;
  }

  return (
    <ProductEditor
      key={productId}
      productId={productId}
      initialProduct={product}
      categories={categories}
      initialSaved={initialSaved}
    />
  );
}

interface TextFieldProps {
  id: string;
  errorId: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string[];
  hint?: string;
  hintId?: string;
  maxLength?: number;
  inputMode?: "text" | "decimal" | "numeric";
  readOnly?: boolean;
  disabled: boolean;
}

function TextField({
  id,
  errorId,
  label,
  name,
  value,
  onChange,
  error,
  hint,
  hintId,
  maxLength,
  inputMode,
  readOnly = false,
  disabled,
}: TextFieldProps) {
  const hasError = Boolean(error && error.length > 0);
  const describedBy = hasError ? errorId : hintId;
  return (
    <div className="product-editor__field">
      <label className="product-editor__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="text"
        className={`product-editor__input${hasError ? " product-editor__input--invalid" : ""}${readOnly ? " product-editor__input--readonly" : ""}`}
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        readOnly={readOnly}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-readonly={readOnly || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {hasError && (
        <p id={errorId} className="product-editor__field-error">
          {error?.join(" ")}
        </p>
      )}
      {!hasError && hint && (
        <p id={hintId} className="product-editor__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface TextAreaFieldProps {
  id: string;
  errorId: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string[];
  hint?: string;
  hintId?: string;
  maxLength?: number;
  rows?: number;
  wide?: boolean;
  disabled: boolean;
}

function TextAreaField({
  id,
  errorId,
  label,
  name,
  value,
  onChange,
  error,
  hint,
  hintId,
  maxLength,
  rows = 3,
  wide = false,
  disabled,
}: TextAreaFieldProps) {
  const hasError = Boolean(error && error.length > 0);
  const describedBy = hasError ? errorId : hint ? hintId : undefined;
  return (
    <div
      className={`product-editor__field${wide ? " product-editor__field--wide" : ""}`}
    >
      <label className="product-editor__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        className={`product-editor__textarea${hasError ? " product-editor__input--invalid" : ""}`}
        rows={rows}
        maxLength={maxLength}
        value={value}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {hasError && (
        <p id={errorId} className="product-editor__field-error">
          {error?.join(" ")}
        </p>
      )}
      {!hasError && hint && (
        <p id={hintId} className="product-editor__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  id: string;
  errorId: string;
  label: string;
  name: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  error?: string[];
  disabled: boolean;
}

function SelectField({
  id,
  errorId,
  label,
  name,
  value,
  options,
  onChange,
  error,
  disabled,
}: SelectFieldProps) {
  const hasError = Boolean(error && error.length > 0);
  return (
    <div className="product-editor__field">
      <label className="product-editor__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        name={name}
        className={`product-editor__input product-editor__select${hasError ? " product-editor__input--invalid" : ""}`}
        value={value}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hasError && (
        <p id={errorId} className="product-editor__field-error">
          {error?.join(" ")}
        </p>
      )}
    </div>
  );
}

interface CheckboxFieldProps {
  id: string;
  errorId: string;
  label: string;
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string[];
  hint?: string;
  hintId?: string;
  disabled: boolean;
}

function CheckboxField({
  id,
  errorId,
  label,
  name,
  checked,
  onChange,
  error,
  hint,
  hintId,
  disabled,
}: CheckboxFieldProps) {
  const hasError = Boolean(error && error.length > 0);
  const describedBy = hasError ? errorId : hint ? hintId : undefined;
  return (
    <div className="product-editor__field">
      <label className="product-editor__checkbox" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          name={name}
          checked={checked}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{label}</span>
      </label>
      {hasError && (
        <p id={errorId} className="product-editor__field-error">
          {error?.join(" ")}
        </p>
      )}
      {!hasError && hint && (
        <p id={hintId} className="product-editor__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface ProductEditorProps {
  productId: number | null;
  initialProduct: AdminProduct | null;
  categories: AdminCategory[];
  initialSaved: boolean;
}

function ProductEditor({
  productId,
  initialProduct,
  categories,
  initialSaved,
}: ProductEditorProps) {
  const navigate = useNavigate();
  const baseId = useId();
  const fieldId = (name: string) => `${baseId}-${name}`;
  const errorId = (name: string) => `${baseId}-${name}-error`;
  const hintId = (name: string) => `${baseId}-${name}-hint`;
  const savingRef = useRef(false);
  const pendingFocusRef = useRef(false);

  const [form, setForm] = useState<ProductFormState>(() =>
    initialProduct ? formFromProduct(initialProduct) : createBlankProductForm(),
  );
  const [baseline, setBaseline] = useState<AdminProduct | null>(initialProduct);
  const [images, setImages] = useState<AdminProductImage[]>(
    () => initialProduct?.images ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialSaved ? SAVED_MESSAGE : null,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingFocusRef.current || saving) return;
    const firstInvalidField = FIELD_FOCUS_ORDER.find(
      (field) => (fieldErrors[field]?.length ?? 0) > 0,
    );
    if (firstInvalidField) {
      const control = document.getElementById(
        `${baseId}-${firstInvalidField}`,
      );
      if (control instanceof HTMLElement) control.focus();
    }
    pendingFocusRef.current = false;
  }, [baseId, fieldErrors, saving]);

  function clearFieldError(key: string) {
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function updateForm(patch: Partial<ProductFormState>, errorKey: string) {
    setForm((current) => ({ ...current, ...patch }));
    setStatusMessage(null);
    clearFieldError(errorKey);
  }

  function applySaveError(caught: unknown) {
    if (
      caught instanceof ApiError &&
      caught.status === 422 &&
      caught.errors &&
      Object.keys(caught.errors).length > 0
    ) {
      const { fields, general } = partitionProductServerErrors(caught.errors);
      setFieldErrors(fields);
      if (general.length > 0) {
        setGeneralError(general.join(" "));
      } else if (Object.keys(fields).length === 0) {
        setGeneralError(caught.message || SAVE_FALLBACK);
      }
      return;
    }
    if (caught instanceof ApiError && caught.message) {
      setGeneralError(caught.message);
    } else {
      setGeneralError(SAVE_FALLBACK);
    }
  }

  async function handleSave() {
    if (savingRef.current) return;
    pendingFocusRef.current = true;
    const validation = validateProductForm(
      form,
      productId === null ? "create" : "edit",
    );
    if (Object.keys(validation).length > 0) {
      setStatusMessage(null);
      setGeneralError(null);
      setFieldErrors(validation);
      return;
    }

    if (productId === null) {
      const payload = buildCreatePayload(form);
      savingRef.current = true;
      setSaving(true);
      setStatusMessage(null);
      setGeneralError(null);
      setFieldErrors({});
      try {
        const created = await createAdminProduct(payload);
        navigate(`/admin/products/${created.id}/edit`, {
          replace: true,
          state: { saved: true },
        });
      } catch (caught) {
        applySaveError(caught);
      }
      savingRef.current = false;
      setSaving(false);
      return;
    }

    if (baseline === null) {
      pendingFocusRef.current = false;
      return;
    }
    const payload = buildUpdatePayload(form, baseline);
    if (Object.keys(payload).length === 0) {
      setStatusMessage(NO_CHANGES_MESSAGE);
      setGeneralError(null);
      setFieldErrors({});
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setStatusMessage(null);
    setGeneralError(null);
    setFieldErrors({});
    try {
      const updated = await updateAdminProduct(productId, payload);
      setBaseline(updated);
      setForm(formFromProduct(updated));
      setStatusMessage(SAVED_MESSAGE);
    } catch (caught) {
      applySaveError(caught);
    }
    savingRef.current = false;
    setSaving(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSave();
  }

  const categoryOptions: SelectOption[] = [
    { value: "", label: "Select a category" },
    ...categories.map((category) => ({
      value: String(category.id),
      label: category.is_active ? category.name : `${category.name} (inactive)`,
    })),
  ];
  const isNew = productId === null;
  const featuredButHidden = isFeaturedButHidden(
    form.isFeatured,
    form.isActive,
    baseline ? baseline.is_visible : null,
  );
  const hasFieldErrors = Object.values(fieldErrors).some(
    (messages) => messages.length > 0,
  );

  return (
    <form className="product-editor__form" onSubmit={handleSubmit} noValidate>
      <div className="product-editor__actions">
        <button type="submit" className="product-editor__button" disabled={saving}>
          Save
        </button>
        {statusMessage && (
          <p className="product-editor__status" role="status">
            {statusMessage}
          </p>
        )}
      </div>
      {hasFieldErrors && (
        <p className="product-editor__alert" role="alert">
          {FIELD_ERROR_SUMMARY}
        </p>
      )}
      {generalError && (
        <p className="product-editor__alert" role="alert">
          {generalError}
        </p>
      )}

      <ProductBasicsSection
        form={form}
        fieldErrors={fieldErrors}
        disabled={saving}
        fieldId={fieldId}
        errorId={errorId}
        hintId={hintId}
        updateForm={updateForm}
        categoryOptions={categoryOptions}
        isNew={isNew}
      />

      <ProductPricingSection
        form={form}
        fieldErrors={fieldErrors}
        disabled={saving}
        fieldId={fieldId}
        errorId={errorId}
        hintId={hintId}
        updateForm={updateForm}
        featuredButHidden={featuredButHidden}
      />

      <ProductCoffeeSection
        form={form}
        fieldErrors={fieldErrors}
        disabled={saving}
        fieldId={fieldId}
        errorId={errorId}
        hintId={hintId}
        updateForm={updateForm}
      />

      {productId === null ? (
        <section
          className="product-editor__section product-photos"
          aria-labelledby={fieldId("photos")}
        >
          <h2
            id={fieldId("photos")}
            className="product-editor__section-title"
          >
            Photos
          </h2>
          <p className="product-editor__hint">
            You can add photos after you create the product.
          </p>
        </section>
      ) : (
        <AdminProductPhotos
          productId={productId}
          images={images}
          setImages={setImages}
        />
      )}
    </form>
  );
}

interface ProductSectionProps {
  form: ProductFormState;
  fieldErrors: FieldErrors;
  disabled: boolean;
  fieldId: (name: string) => string;
  errorId: (name: string) => string;
  hintId: (name: string) => string;
  updateForm: (patch: Partial<ProductFormState>, errorKey: string) => void;
}

interface ProductBasicsSectionProps extends ProductSectionProps {
  categoryOptions: SelectOption[];
  isNew: boolean;
}

function ProductBasicsSection({
  form,
  fieldErrors,
  disabled,
  fieldId,
  errorId,
  hintId,
  updateForm,
  categoryOptions,
  isNew,
}: ProductBasicsSectionProps) {
  return (
    <section
      className="product-editor__section"
      aria-labelledby={fieldId("basics")}
    >
      <h2 id={fieldId("basics")} className="product-editor__section-title">
        Basics
      </h2>
      <div className="product-editor__grid">
        <SelectField
          id={fieldId("category_id")}
          errorId={errorId("category_id")}
          label="Category"
          name="category_id"
          value={form.categoryId}
          options={categoryOptions}
          error={fieldErrors.category_id}
          disabled={disabled}
          onChange={(value) => updateForm({ categoryId: value }, "category_id")}
        />
        <TextField
          id={fieldId("name")}
          errorId={errorId("name")}
          label="Name"
          name="name"
          value={form.name}
          error={fieldErrors.name}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ name: value }, "name")}
        />
        <TextField
          id={fieldId("subtitle")}
          errorId={errorId("subtitle")}
          label="Subtitle"
          name="subtitle"
          value={form.subtitle}
          error={fieldErrors.subtitle}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ subtitle: value }, "subtitle")}
        />
        <TextField
          id={fieldId("slug")}
          errorId={errorId("slug")}
          label="Slug"
          name="slug"
          value={form.slug}
          error={fieldErrors.slug}
          hint={isNew ? SLUG_HELP_NEW : SLUG_HELP_EDIT}
          hintId={hintId("slug")}
          maxLength={200}
          disabled={disabled}
          onChange={(value) => updateForm({ slug: value }, "slug")}
        />
        <TextField
          id={fieldId("sku")}
          errorId={errorId("sku")}
          label="SKU"
          name="sku"
          value={form.sku}
          error={fieldErrors.sku}
          maxLength={64}
          disabled={disabled}
          onChange={(value) => updateForm({ sku: value }, "sku")}
        />
        <TextField
          id={fieldId("tagline")}
          errorId={errorId("tagline")}
          label="Tagline"
          name="tagline"
          value={form.tagline}
          error={fieldErrors.tagline}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ tagline: value }, "tagline")}
        />
        <TextAreaField
          id={fieldId("description")}
          errorId={errorId("description")}
          label="Description"
          name="description"
          value={form.description}
          error={fieldErrors.description}
          maxLength={5000}
          rows={4}
          wide
          disabled={disabled}
          onChange={(value) => updateForm({ description: value }, "description")}
        />
      </div>
    </section>
  );
}

interface ProductPricingSectionProps extends ProductSectionProps {
  featuredButHidden: boolean;
}

function ProductPricingSection({
  form,
  fieldErrors,
  disabled,
  fieldId,
  errorId,
  hintId,
  updateForm,
  featuredButHidden,
}: ProductPricingSectionProps) {
  return (
    <section
      className="product-editor__section"
      aria-labelledby={fieldId("pricing")}
    >
      <h2 id={fieldId("pricing")} className="product-editor__section-title">
        Pricing and inventory
      </h2>
      <div className="product-editor__grid">
        <TextField
          id={fieldId("price_cents")}
          errorId={errorId("price_cents")}
          label="Price (USD)"
          name="price_cents"
          value={form.price}
          error={fieldErrors.price_cents}
          inputMode="decimal"
          disabled={disabled}
          onChange={(value) => updateForm({ price: value }, "price_cents")}
        />
        <TextField
          id={fieldId("currency")}
          errorId={errorId("currency")}
          label="Currency"
          name="currency"
          value="USD"
          readOnly
          disabled={false}
          onChange={() => {}}
        />
        <TextField
          id={fieldId("stock")}
          errorId={errorId("stock")}
          label="Stock"
          name="stock"
          value={form.stock}
          error={fieldErrors.stock}
          inputMode="numeric"
          disabled={disabled}
          onChange={(value) => updateForm({ stock: value }, "stock")}
        />
        <TextField
          id={fieldId("weight_grams")}
          errorId={errorId("weight_grams")}
          label="Weight (grams)"
          name="weight_grams"
          value={form.weightGrams}
          error={fieldErrors.weight_grams}
          inputMode="numeric"
          disabled={disabled}
          onChange={(value) =>
            updateForm({ weightGrams: value }, "weight_grams")
          }
        />
        <TextField
          id={fieldId("sort_order")}
          errorId={errorId("sort_order")}
          label="Sort order"
          name="sort_order"
          value={form.sortOrder}
          error={fieldErrors.sort_order}
          inputMode="numeric"
          disabled={disabled}
          onChange={(value) => updateForm({ sortOrder: value }, "sort_order")}
        />
        <CheckboxField
          id={fieldId("is_active")}
          errorId={errorId("is_active")}
          label="Active"
          name="is_active"
          checked={form.isActive}
          error={fieldErrors.is_active}
          disabled={disabled}
          onChange={(checked) => updateForm({ isActive: checked }, "is_active")}
        />
        <CheckboxField
          id={fieldId("is_featured")}
          errorId={errorId("is_featured")}
          label="Featured"
          name="is_featured"
          checked={form.isFeatured}
          error={fieldErrors.is_featured}
          hint={FEATURED_RULE}
          hintId={hintId("is_featured")}
          disabled={disabled}
          onChange={(checked) => updateForm({ isFeatured: checked }, "is_featured")}
        />
      </div>
      {featuredButHidden && (
        <p className="product-editor__warning" aria-live="polite">
          {FEATURED_HIDDEN_WARNING}
        </p>
      )}
    </section>
  );
}

const ROAST_OPTIONS: SelectOption[] = [
  { value: "", label: "Select roast level" },
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "dark", label: "Dark" },
];

const GRIND_OPTIONS: SelectOption[] = [
  { value: "", label: "Select grind" },
  { value: "ground", label: "Ground" },
  { value: "whole_bean", label: "Whole bean" },
];

function ProductCoffeeSection({
  form,
  fieldErrors,
  disabled,
  fieldId,
  errorId,
  hintId,
  updateForm,
}: ProductSectionProps) {
  return (
    <section
      className="product-editor__section"
      aria-labelledby={fieldId("coffee")}
    >
      <h2 id={fieldId("coffee")} className="product-editor__section-title">
        Coffee details
      </h2>
      <div className="product-editor__grid">
        <SelectField
          id={fieldId("roast_level")}
          errorId={errorId("roast_level")}
          label="Roast level"
          name="roast_level"
          value={form.roastLevel}
          options={ROAST_OPTIONS}
          error={fieldErrors.roast_level}
          disabled={disabled}
          onChange={(value) =>
            updateForm(
              { roastLevel: value as ProductFormState["roastLevel"] },
              "roast_level",
            )
          }
        />
        <SelectField
          id={fieldId("grind")}
          errorId={errorId("grind")}
          label="Grind"
          name="grind"
          value={form.grind}
          options={GRIND_OPTIONS}
          error={fieldErrors.grind}
          disabled={disabled}
          onChange={(value) =>
            updateForm({ grind: value as ProductFormState["grind"] }, "grind")
          }
        />
        <TextField
          id={fieldId("process")}
          errorId={errorId("process")}
          label="Process"
          name="process"
          value={form.process}
          error={fieldErrors.process}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ process: value }, "process")}
        />
        <TextField
          id={fieldId("varietal")}
          errorId={errorId("varietal")}
          label="Varietal"
          name="varietal"
          value={form.varietal}
          error={fieldErrors.varietal}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ varietal: value }, "varietal")}
        />
        <TextField
          id={fieldId("origin")}
          errorId={errorId("origin")}
          label="Origin"
          name="origin"
          value={form.origin}
          error={fieldErrors.origin}
          maxLength={255}
          disabled={disabled}
          onChange={(value) => updateForm({ origin: value }, "origin")}
        />
        <TextField
          id={fieldId("altitude_ft")}
          errorId={errorId("altitude_ft")}
          label="Altitude (ft)"
          name="altitude_ft"
          value={form.altitudeFt}
          error={fieldErrors.altitude_ft}
          inputMode="numeric"
          disabled={disabled}
          onChange={(value) => updateForm({ altitudeFt: value }, "altitude_ft")}
        />
        <TextAreaField
          id={fieldId("tasting_notes")}
          errorId={errorId("tasting_notes")}
          label="Tasting notes"
          name="tasting_notes"
          value={form.tastingNotes}
          error={fieldErrors.tasting_notes}
          hint={TASTING_NOTES_HELP}
          hintId={hintId("tasting_notes")}
          rows={3}
          wide
          disabled={disabled}
          onChange={(value) =>
            updateForm({ tastingNotes: value }, "tasting_notes")
          }
        />
        <TextAreaField
          id={fieldId("tasting_summary")}
          errorId={errorId("tasting_summary")}
          label="Tasting summary"
          name="tasting_summary"
          value={form.tastingSummary}
          error={fieldErrors.tasting_summary}
          maxLength={2000}
          rows={3}
          wide
          disabled={disabled}
          onChange={(value) =>
            updateForm({ tastingSummary: value }, "tasting_summary")
          }
        />
      </div>
    </section>
  );
}

function ProductEditorSkeleton() {
  return (
    <div
      className="product-editor__skeleton"
      role="status"
      aria-label={SKELETON_LABEL}
    >
      <div className="product-editor__skeleton-line product-editor__skeleton-line--short" />
      <div className="product-editor__skeleton-line" />
      <div className="product-editor__skeleton-line product-editor__skeleton-line--title" />
      <div className="product-editor__skeleton-block" />
      <div className="product-editor__skeleton-block product-editor__skeleton-block--short" />
    </div>
  );
}

function ProductLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="product-editor__message" role="alert">
      <p>{message}</p>
      <button type="button" className="product-editor__button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function ProductNotFound() {
  return (
    <section className="product-editor__message">
      <h2 className="product-editor__message-title">Product not found</h2>
      <p>This product doesn't exist or may have been deleted.</p>
      <Link to="/admin/products" className="product-editor__button">
        Back to Products
      </Link>
    </section>
  );
}
