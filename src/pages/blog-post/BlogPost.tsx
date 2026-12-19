import { useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { usePost, type BlogBlock, type PostDetail } from "@/lib/blogApi";
import "./blog-post.css";

const SITE_NAME = "Paradise Roasters";
const FALLBACK_TITLE = `Our Blog — ${SITE_NAME}`;
const COVER_SIZES = "(max-width: 768px) 100vw, 720px";
const IMAGE_SIZES = "(max-width: 768px) 100vw, 720px";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DROPPED_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "noscript",
  "template",
  "object",
  "embed",
  "svg",
  "math",
]);
const HTTP_HREF = /^https?:\/\//i;
const SAFE_HREF = /^(?:https?:\/\/|mailto:)/i;

/** Small deterministic hash for compact, content-derived React keys. */
function hashText(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 33) ^ text.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

interface KeyedItem<T> {
  key: string;
  value: T;
}

/**
 * Pairs each item with a stable key derived from its content. Repeated values
 * get a counter suffix so duplicates never collide and no array index is used.
 */
function withContentKeys<T>(
  items: T[],
  kind: string,
  represent: (item: T) => string,
): KeyedItem<T>[] {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const base = `${kind}:${hashText(represent(item))}`;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return { key: seen === 0 ? base : `${base}-${seen}`, value: item };
  });
}

interface InlineKeyState {
  counts: Map<string, number>;
}

function inlineKey(
  state: InlineKeyState,
  kind: string,
  content: string,
): string {
  const base = `${kind}:${hashText(content)}`;
  const seen = state.counts.get(base) ?? 0;
  state.counts.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen}`;
}

/** Only http(s) and mailto links survive; anything else unwraps to its text. */
function safeInlineHref(raw: string | null): string | null {
  if (raw === null) return null;
  const href = raw.trim();
  return SAFE_HREF.test(href) ? href : null;
}

/**
 * Walks the child nodes of an inert parsed document and maps the server
 * allow-list (`strong`, `em`, `code`, `br`, `a[href]`) to React elements.
 * Unknown tags are unwrapped; text stays text; attributes other than a safe
 * `href` are never copied.
 */
function renderInlineNodes(
  nodes: ChildNode[],
  state: InlineKeyState,
  insideAnchor: boolean,
): ReactNode[] {
  const output: ReactNode[] = [];
  for (const node of nodes) {
    if (node.nodeType === TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text) output.push(text);
      continue;
    }
    if (node.nodeType !== ELEMENT_NODE) continue;

    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (DROPPED_TAGS.has(tag)) continue;

    if (tag === "br") {
      output.push(<br key={inlineKey(state, "br", "")} />);
      continue;
    }

    if (tag === "a") {
      const href = safeInlineHref(element.getAttribute("href"));
      const canLink = href !== null && !insideAnchor;
      const children = renderInlineNodes(
        Array.from(element.childNodes),
        state,
        insideAnchor || canLink,
      );
      if (canLink) {
        output.push(
          <a
            key={inlineKey(state, `a:${href}`, element.textContent ?? "")}
            href={href}
            rel={HTTP_HREF.test(href) ? "noopener noreferrer" : undefined}
          >
            {children}
          </a>,
        );
      } else {
        output.push(...children);
      }
      continue;
    }

    if (tag === "strong" || tag === "em" || tag === "code") {
      const children = renderInlineNodes(
        Array.from(element.childNodes),
        state,
        insideAnchor,
      );
      const key = inlineKey(state, tag, element.textContent ?? "");
      if (tag === "strong") output.push(<strong key={key}>{children}</strong>);
      else if (tag === "em") output.push(<em key={key}>{children}</em>);
      else output.push(<code key={key}>{children}</code>);
      continue;
    }

    // Unknown tags are unwrapped; allow-listed descendants still render.
    output.push(
      ...renderInlineNodes(Array.from(element.childNodes), state, insideAnchor),
    );
  }
  return output;
}

/**
 * Renders the server-sanitized inline HTML as React nodes without injecting
 * raw HTML: DOMParser builds an inert document that never touches the live DOM.
 */
function InlineHtml({ html }: { html: string }) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const state: InlineKeyState = { counts: new Map() };
  const nodes = renderInlineNodes(
    Array.from(parsed.body.childNodes),
    state,
    false,
  );
  return <>{nodes}</>;
}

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

export default function BlogPost() {
  const { slug } = useParams();
  const { data, status, error, reload } = usePost(slug);

  let title = FALLBACK_TITLE;
  if (data) title = `${data.title} — ${SITE_NAME}`;
  else if (error?.status === 404) title = `Story not found — ${SITE_NAME}`;
  useDocumentTitle(title);

  return (
    <div className="blog-post page-bg">
      <div className="container blog-post__container">
        <Link to="/blogs" className="blog-post__back">
          ← All stories
        </Link>

        {status === "loading" && (
          <div
            className="blog-post__skeleton"
            role="status"
            aria-label="Loading story"
          >
            <div
              className="image-placeholder blog-post__skeleton-cover"
              aria-hidden="true"
            />
            <div className="blog-post__skeleton-line blog-post__skeleton-line--date" />
            <div className="blog-post__skeleton-line blog-post__skeleton-line--title" />
            <div className="blog-post__skeleton-line" />
            <div className="blog-post__skeleton-line" />
            <div className="blog-post__skeleton-line blog-post__skeleton-line--short" />
          </div>
        )}

        {status === "error" && error?.status === 404 && (
          <section className="blog-post__message">
            <h1 className="blog-post__message-title">Story not found</h1>
            <p>This story doesn't exist or is no longer available.</p>
            <Link to="/blogs" className="blog-post__message-button">
              Browse all stories
            </Link>
          </section>
        )}

        {status === "error" && error?.status !== 404 && (
          <section className="blog-post__message" role="alert">
            <p>We couldn't load this story. Please try again.</p>
            <button
              type="button"
              className="blog-post__message-button"
              onClick={reload}
            >
              Try again
            </button>
          </section>
        )}

        {status === "success" && data && <StoryView story={data} />}
      </div>
    </div>
  );
}

function StoryView({ story }: { story: PostDetail }) {
  const cover = story.cover;
  const keyedBlocks = withContentKeys(story.blocks, "block", (block) =>
    JSON.stringify(block),
  );
  return (
    <article className="blog-post__article">
      {cover && (
        <figure className="blog-post__cover">
          <img
            src={cover.urls.md}
            srcSet={`${cover.urls.sm} 400w, ${cover.urls.md} 800w, ${cover.urls.lg} 1600w`}
            sizes={COVER_SIZES}
            alt={cover.alt}
            width={cover.width}
            height={cover.height}
            loading="eager"
            decoding="async"
            className="blog-post__cover-image"
          />
        </figure>
      )}

      <header className="blog-post__header">
        <time className="blog-post__date" dateTime={story.published_at}>
          {formatPostDate(story.published_at)}
        </time>
        <h1 className="blog-post__title">{story.title}</h1>
        <p className="blog-post__excerpt">{story.excerpt}</p>
      </header>

      <div className="blog-post__blocks">
        {keyedBlocks.map(({ key, value: block }) => (
          <StoryBlock key={key} block={block} />
        ))}
      </div>
    </article>
  );
}

function StoryBlock({ block }: { block: BlogBlock }) {
  switch (block.type) {
    case "heading": {
      const Heading = block.level === 2 ? "h2" : "h3";
      return <Heading className="blog-post__heading">{block.text}</Heading>;
    }
    case "paragraph":
      return (
        <p className="blog-post__paragraph">
          <InlineHtml html={block.html} />
        </p>
      );
    case "image":
      return (
        <figure className="blog-post__figure">
          <img
            src={block.image.urls.md}
            srcSet={`${block.image.urls.sm} 400w, ${block.image.urls.md} 800w, ${block.image.urls.lg} 1600w`}
            sizes={IMAGE_SIZES}
            alt={block.alt}
            width={block.image.width}
            height={block.image.height}
            loading="lazy"
            decoding="async"
            className="blog-post__image"
          />
          {block.caption !== null && (
            <figcaption className="blog-post__caption">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    case "list": {
      const List = block.ordered ? "ol" : "ul";
      const keyedItems = withContentKeys(block.items, "item", (item) => item);
      return (
        <List className="blog-post__list">
          {keyedItems.map(({ key, value: item }) => (
            <li key={key}>{item}</li>
          ))}
        </List>
      );
    }
    case "quote":
      return (
        <blockquote className="blog-post__quote">
          <p>{block.text}</p>
          {block.attribution && (
            <footer>
              <cite>{block.attribution}</cite>
            </footer>
          )}
        </blockquote>
      );
    case "divider":
      return <hr className="blog-post__divider" />;
    default:
      return null;
  }
}
