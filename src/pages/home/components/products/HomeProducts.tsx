import { useProducts } from "@/lib/catalogApi";
import { comingSoon, mergePresentation } from "./data";
import ProductCard, {
  ComingSoonCard,
  ProductCardPlaceholder,
} from "./ProductCard";

const FEATURED = { featured: true } as const;
/** The scene has room for three products (five cards with Conch and Turtle). */
const MAX_PRODUCTS = 3;

/** Product slots reserved while loading or when the request fails. */
function placeholderSlots() {
  return Array.from({ length: MAX_PRODUCTS }, (_, i) => (
    <ProductCardPlaceholder key={`placeholder-${i}`} />
  ));
}

/**
 * The cards over the home scene: the first featured product, the
 * "Coming soon" cards, then the remaining featured products. The order keeps
 * the original layout (flamingo, conch, turtle, grouper, marlin), whose
 * positions are set per slot in home.css.
 */
export default function HomeProducts() {
  const { data, status, reload } = useProducts(FEATURED);
  const soon = comingSoon.map((item) => (
    <ComingSoonCard key={item.id} item={item} />
  ));

  if (status === "loading" || status === "error") {
    const slots = placeholderSlots();
    return (
      <div className="products-overlay">
        {slots[0]}
        {soon}
        {slots.slice(1)}
        {status === "error" && (
          <div className="products-error" role="alert">
            <p>We couldn't load the featured products.</p>
            <button type="button" className="button" onClick={reload}>
              Try again
            </button>
          </div>
        )}
      </div>
    );
  }

  const cards = (data?.data ?? [])
    .slice(0, MAX_PRODUCTS)
    .map((product) => (
      <ProductCard key={product.slug} product={mergePresentation(product)} />
    ));

  return (
    <div className="products-overlay">
      {cards.slice(0, 1)}
      {soon}
      {cards.slice(1)}
    </div>
  );
}
