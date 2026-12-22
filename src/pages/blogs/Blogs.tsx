import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  useFeaturedPost,
  usePosts,
  type PostCover,
  type PostSummary,
} from "@/lib/blogApi";
import "./blogs.css";

const SITE_NAME = "Paradise Roasters";
const PAGE_TITLE = `Our Blog — ${SITE_NAME}`;
const PER_PAGE = 6;
const GRID_SKELETON_COUNT = 6;
const FEATURED_SIZES = "(max-width: 768px) 100vw, 560px";
const CARD_SIZES = "(max-width: 560px) 100vw, (max-width: 1024px) 50vw, 360px";

/** "July 6, 2026" in UTC so a late/early timestamp never shifts the day. */
function formatPostDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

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

/** The requested page from the URL query; invalid values fall back to 1. */
function readPage(search: URLSearchParams): number {
  const page = Number(search.get("page"));
  return Number.isInteger(page) && page > 1 ? page : 1;
}

export default function Blogs() {
  useDocumentTitle(PAGE_TITLE);
  const [search, setSearch] = useSearchParams();
  const page = readPage(search);
  const featured = useFeaturedPost();
  const posts = usePosts({
    exclude: featured.data?.slug,
    per_page: PER_PAGE,
    page,
  });

  function goToPage(next: number) {
    const nextSearch = new URLSearchParams(search);
    if (next > 1) nextSearch.set("page", String(next));
    else nextSearch.delete("page");
    setSearch(nextSearch);
  }

  const noPostsAtAll = featured.status === "success" && featured.data === null;

  return (
    <div className="blogs page-bg">
      {/* ── Hero ── */}
      <section className="page-hero">
        <div className="container">
          <h1 className="page-hero__title">Our Blog</h1>
          <p className="page-hero__subtitle">
            Stories from the roastery, brewing tips, and the people behind every
            cup we serve.
          </p>
        </div>
      </section>

      {noPostsAtAll ? (
        <section className="blogs-grid-section">
          <div className="container">
            <div className="blogs-message">
              <p>No stories yet — check back soon.</p>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* ── Featured Post ── */}
          <section className="blogs-featured" aria-label="Featured story">
            <div className="container">
              {featured.status === "loading" && (
                <article
                  className="featured-card featured-card--skeleton"
                  role="status"
                  aria-label="Loading featured story"
                >
                  <div className="featured-card__media">
                    <div
                      className="image-placeholder featured-card__placeholder"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="featured-card__body" aria-hidden="true">
                    <div className="blogs-skeleton-line blogs-skeleton-line--date" />
                    <div className="blogs-skeleton-line blogs-skeleton-line--title" />
                    <div className="blogs-skeleton-line" />
                    <div className="blogs-skeleton-line blogs-skeleton-line--short" />
                  </div>
                </article>
              )}

              {featured.status === "error" && (
                <div className="blogs-message" role="alert">
                  <p>We couldn't load the featured story. Please try again.</p>
                  <button
                    type="button"
                    className="blogs-message__button"
                    onClick={featured.reload}
                  >
                    Try again
                  </button>
                </div>
              )}

              {featured.status === "success" && featured.data && (
                <FeaturedCard post={featured.data} />
              )}
            </div>
          </section>

          {/* ── More Stories ── */}
          <MoreStories
            posts={posts}
            page={page}
            onPage={goToPage}
            featuredPending={featured.status === "loading"}
          />
        </>
      )}
    </div>
  );
}

function PostImage({
  cover,
  sizes,
  loading,
  className,
}: {
  cover: PostCover;
  sizes: string;
  loading: "lazy" | "eager";
  className?: string;
}) {
  const { sm, md, lg } = cover.urls;
  return (
    <img
      src={md}
      srcSet={`${sm} 400w, ${md} 800w, ${lg} 1600w`}
      sizes={sizes}
      alt={cover.alt}
      width={cover.width}
      height={cover.height}
      loading={loading}
      decoding="async"
      className={className}
    />
  );
}

function FeaturedCard({ post }: { post: PostSummary }) {
  return (
    <article className="featured-card">
      <div className="featured-card__media">
        {post.cover ? (
          <PostImage
            cover={post.cover}
            sizes={FEATURED_SIZES}
            loading="eager"
            className="featured-card__cover"
          />
        ) : (
          <div
            className="image-placeholder featured-card__placeholder"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="featured-card__body">
        <time className="featured-card__date" dateTime={post.published_at}>
          {formatPostDate(post.published_at)}
        </time>
        <h2 className="featured-card__title">{post.title}</h2>
        <p className="featured-card__excerpt">{post.excerpt}</p>
        <Link to={`/blogs/${post.slug}`} className="featured-card__link">
          Read More →
        </Link>
      </div>
    </article>
  );
}

function BlogCard({ post }: { post: PostSummary }) {
  return (
    <article className="blog-card">
      <div className="blog-card__media">
        {post.cover ? (
          <PostImage
            cover={post.cover}
            sizes={CARD_SIZES}
            loading="lazy"
            className="blog-card__cover"
          />
        ) : (
          <div
            className="image-placeholder blog-card__placeholder"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="blog-card__body">
        <time className="blog-card__date" dateTime={post.published_at}>
          {formatPostDate(post.published_at)}
        </time>
        <h3 className="blog-card__title">{post.title}</h3>
        <p className="blog-card__excerpt">{post.excerpt}</p>
        <Link to={`/blogs/${post.slug}`} className="blog-card__link">
          Read More →
        </Link>
      </div>
    </article>
  );
}

interface MoreStoriesProps {
  posts: ReturnType<typeof usePosts>;
  page: number;
  onPage: (page: number) => void;
  featuredPending: boolean;
}

function MoreStories({
  posts,
  page,
  onPage,
  featuredPending,
}: MoreStoriesProps) {
  const heading = (
    <h2 className="section-title section-title--center">More Stories</h2>
  );

  if (featuredPending || posts.status === "loading") {
    return (
      <section className="blogs-grid-section" aria-label="More stories">
        <div className="container">
          {heading}
          <div
            className="blogs-grid"
            role="status"
            aria-label="Loading stories"
          >
            {Array.from({ length: GRID_SKELETON_COUNT }, (_, i) => (
              <div
                key={i}
                className="blog-card blog-card--skeleton"
                aria-hidden="true"
              >
                <div className="image-placeholder blog-card__placeholder" />
                <div className="blog-card__body">
                  <div className="blogs-skeleton-line blogs-skeleton-line--date" />
                  <div className="blogs-skeleton-line blogs-skeleton-line--title" />
                  <div className="blogs-skeleton-line" />
                  <div className="blogs-skeleton-line blogs-skeleton-line--short" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (posts.status === "error") {
    return (
      <section className="blogs-grid-section" aria-label="More stories">
        <div className="container">
          {heading}
          <div className="blogs-message" role="alert">
            <p>We couldn't load the stories. Please try again.</p>
            <button
              type="button"
              className="blogs-message__button"
              onClick={posts.reload}
            >
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (posts.status !== "success" || !posts.data) return null;

  const { data: stories, meta } = posts.data;

  if (stories.length === 0) {
    if (page > meta.last_page || page > 1) {
      return (
        <section className="blogs-grid-section" aria-label="More stories">
          <div className="container">
            {heading}
            <div className="blogs-message">
              <p>This page doesn't exist.</p>
              <Link to="/blogs" className="blogs-message__button">
                Back to page 1
              </Link>
            </div>
          </div>
        </section>
      );
    }
    // The featured post is the only published one: hide the empty grid.
    return null;
  }

  return (
    <section className="blogs-grid-section" aria-label="More stories">
      <div className="container">
        {heading}
        <div className="blogs-grid">
          {stories.map((post) => (
            <BlogCard key={post.slug} post={post} />
          ))}
        </div>
        <Pagination meta={meta} onPage={onPage} />
      </div>
    </section>
  );
}

function Pagination({
  meta,
  onPage,
}: {
  meta: { current_page: number; last_page: number };
  onPage: (page: number) => void;
}) {
  const { current_page: current, last_page: last } = meta;
  if (last <= 1) return null;
  return (
    <nav className="blogs-pagination" aria-label="Pagination">
      <button
        type="button"
        className="blogs-pagination__button"
        aria-label="Previous page"
        disabled={current <= 1}
        onClick={() => onPage(current - 1)}
      >
        ← Prev
      </button>
      <span className="blogs-pagination__status">
        Page {current} of {last}
      </span>
      <button
        type="button"
        className="blogs-pagination__button"
        aria-label="Next page"
        disabled={current >= last}
        onClick={() => onPage(current + 1)}
      >
        Next →
      </button>
    </nav>
  );
}
