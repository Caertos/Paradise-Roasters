import {
  useEffect,
  useState,
  type Dispatch,
  type DragEvent,
  type SetStateAction,
} from "react";
import { Link } from "react-router-dom";
import {
  deleteAdminPost,
  listAdminPosts,
  reorderAdminPosts,
  updateAdminPost,
  type AdminPostSummary,
} from "../../../lib/blogAdminApi";
import { coverAlt, formatPostDate, statusLabel } from "./adminBlogFormat";
import AdminNav from "../shared/AdminNav";

import "./admin-blog.css";

const TITLE = "Blog admin — Paradise Roasters";
const SKELETON_ROWS = 3;

type LoadStatus = "loading" | "success" | "error";
type SetPosts = Dispatch<SetStateAction<AdminPostSummary[] | null>>;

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

/** Moves the item at `from` to `to`, returning a new array. */
function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Loads the admin post list, aborting the request on unmount or retry. */
function useAdminPosts() {
  const [posts, setPosts] = useState<AdminPostSummary[] | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    listAdminPosts(controller.signal)
      .then((data) => {
        if (!active) return;
        setPosts(data);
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

  return { posts, setPosts, loadStatus, retry };
}

/** Featured toggle and inline delete confirmation with optimistic rollback. */
function usePostMutations(
  setPosts: SetPosts,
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

  function toggleFeatured(post: AdminPostSummary, savingOrder: boolean) {
    if (savingOrder || pendingIds.includes(post.id)) return;
    const nextFeatured = !post.is_featured;
    setActionError(null);
    setPosts((current) =>
      current
        ? current.map((item) =>
            item.id === post.id ? { ...item, is_featured: nextFeatured } : item,
          )
        : current,
    );
    markPending(post.id, true);
    updateAdminPost(post.id, { is_featured: nextFeatured })
      .then((updated) => {
        if (updated && typeof updated === "object") {
          setPosts((current) =>
            current
              ? current.map((item) =>
                  item.id === post.id ? { ...item, ...updated } : item,
                )
              : current,
          );
        }
      })
      .catch(() => {
        setPosts((current) =>
          current
            ? current.map((item) =>
                item.id === post.id
                  ? { ...item, is_featured: post.is_featured }
                  : item,
              )
            : current,
        );
        setActionError(
          "We couldn't update the featured post. Please try again.",
        );
      })
      .finally(() => {
        markPending(post.id, false);
      });
  }

  function deletePost(post: AdminPostSummary, savingOrder: boolean) {
    if (savingOrder || pendingIds.includes(post.id)) return;
    setActionError(null);
    setConfirmingId(null);
    markPending(post.id, true);
    deleteAdminPost(post.id)
      .then(() => {
        setPosts((current) =>
          current ? current.filter((item) => item.id !== post.id) : current,
        );
      })
      .catch(() => {
        setActionError("We couldn't delete the post. Please try again.");
      })
      .finally(() => {
        markPending(post.id, false);
      });
  }

  return {
    pendingIds,
    confirmingId,
    setConfirmingId,
    actionError,
    setActionError,
    toggleFeatured,
    deletePost,
  };
}

/** Manual ordering: Move up/down, HTML5 drag-and-drop and the save request. */
function useAdminOrdering(
  posts: AdminPostSummary[] | null,
  setPosts: SetPosts,
  pendingIds: number[],
  setActionError: (message: string | null) => void,
) {
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  function commitOrder(nextOrder: AdminPostSummary[]) {
    if (!posts || savingOrder || pendingIds.length > 0) return;
    const previous = posts;
    const ids = nextOrder.map((post) => post.id);
    setPosts(nextOrder);
    setSavingOrder(true);
    setOrderMessage(null);
    setActionError(null);
    reorderAdminPosts(ids)
      .then((result) => {
        setPosts(
          Array.isArray(result) && result.length > 0 ? result : nextOrder,
        );
        setOrderMessage("Order saved.");
      })
      .catch(() => {
        setPosts(previous);
        setActionError("We couldn't save the new order. Please try again.");
      })
      .finally(() => {
        setSavingOrder(false);
      });
  }

  function movePost(index: number, delta: -1 | 1) {
    if (!posts) return;
    const target = index + delta;
    if (target < 0 || target >= posts.length) return;
    commitOrder(moveItem(posts, index, target));
  }

  function handleDragStart(
    event: DragEvent<HTMLLIElement>,
    post: AdminPostSummary,
  ) {
    if (savingOrder || pendingIds.length > 0) {
      event.preventDefault();
      return;
    }
    setDraggingId(post.id);
    setDragOverId(null);
    const transfer = event.dataTransfer;
    if (transfer && typeof transfer.setData === "function") {
      transfer.setData("text/plain", String(post.id));
      transfer.effectAllowed = "move";
    }
  }

  function handleDragOver(
    event: DragEvent<HTMLLIElement>,
    post: AdminPostSummary,
  ) {
    if (draggingId === null || savingOrder || pendingIds.length > 0) return;
    event.preventDefault();
    if (draggingId === post.id) {
      setDragOverId(null);
      return;
    }
    setDragOverId(post.id);
  }

  function handleDrop(
    event: DragEvent<HTMLLIElement>,
    target: AdminPostSummary,
  ) {
    if (draggingId === null) return;
    event.preventDefault();
    const sourceId = draggingId;
    setDraggingId(null);
    setDragOverId(null);
    if (!posts || savingOrder || pendingIds.length > 0) return;
    if (sourceId === target.id) return;
    const from = posts.findIndex((post) => post.id === sourceId);
    const to = posts.findIndex((post) => post.id === target.id);
    if (from < 0 || to < 0 || from === to) return;
    commitOrder(moveItem(posts, from, to));
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverId(null);
  }

  return {
    savingOrder,
    orderMessage,
    draggingId,
    dragOverId,
    movePost,
    handleDragStart,
    handleDragOver,
    handleDrop,
    handleDragEnd,
  };
}

export default function AdminBlogList() {
  useDocumentTitle(TITLE);
  const { posts, setPosts, loadStatus, retry } = useAdminPosts();
  const [pendingIds, setPendingIds] = useState<number[]>([]);
  const {
    confirmingId,
    setConfirmingId,
    actionError,
    setActionError,
    toggleFeatured,
    deletePost,
  } = usePostMutations(setPosts, pendingIds, setPendingIds);
  const {
    savingOrder,
    orderMessage,
    draggingId,
    dragOverId,
    movePost,
    handleDragStart,
    handleDragOver,
    handleDrop,
    handleDragEnd,
  } = useAdminOrdering(posts, setPosts, pendingIds, setActionError);

  const rows = posts ?? [];
  const pending = new Set(pendingIds);

  return (
    <div className="admin-blog page-bg">
      <AdminBlogHeader />

      <main className="admin-blog__main">
        <div className="container">
          {orderMessage && (
            <p className="admin-blog__notice" role="status">
              {orderMessage}
            </p>
          )}
          {actionError && (
            <p className="admin-blog__error" role="alert">
              {actionError}
            </p>
          )}

          {loadStatus === "loading" && <AdminBlogSkeleton />}
          {loadStatus === "error" && <AdminBlogLoadError onRetry={retry} />}
          {loadStatus === "success" && rows.length === 0 && <AdminBlogEmpty />}

          {loadStatus === "success" && rows.length > 0 && (
            <ul className="admin-blog__list">
              {rows.map((post, index) => (
                <AdminPostRow
                  key={post.id}
                  post={post}
                  index={index}
                  total={rows.length}
                  savingOrder={savingOrder}
                  pending={pending.has(post.id)}
                  confirming={confirmingId === post.id}
                  dragging={draggingId === post.id}
                  dragOver={dragOverId === post.id && draggingId !== post.id}
                  onMoveUp={() => movePost(index, -1)}
                  onMoveDown={() => movePost(index, 1)}
                  onToggleFeatured={() => toggleFeatured(post, savingOrder)}
                  onAskDelete={() => setConfirmingId(post.id)}
                  onCancelDelete={() => setConfirmingId(null)}
                  onConfirmDelete={() => deletePost(post, savingOrder)}
                  onDragStart={(event) => handleDragStart(event, post)}
                  onDragOver={(event) => handleDragOver(event, post)}
                  onDrop={(event) => handleDrop(event, post)}
                  onDragEnd={handleDragEnd}
                />
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}

function AdminBlogHeader() {
  return (
    <header className="admin-blog__header">
      <div className="container admin-blog__header-inner">
        <AdminNav />
        <h1 className="admin-blog__title">Blog</h1>
        <Link to="/admin/blog/new" className="admin-blog__new">
          New post
        </Link>
      </div>
    </header>
  );
}

function AdminBlogSkeleton() {
  return (
    <div
      className="admin-blog__list admin-blog__list--skeleton"
      role="status"
      aria-label="Loading posts"
    >
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div
          key={`skeleton-${index}`}
          className="admin-post admin-post--skeleton"
          aria-hidden="true"
        >
          <div className="admin-post__thumb">
            <div
              className="image-placeholder admin-post__placeholder"
              aria-hidden="true"
            />
          </div>
          <div className="admin-post__main">
            <div className="admin-skeleton-line" />
            <div className="admin-skeleton-line admin-skeleton-line--short" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AdminBlogLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="admin-blog__message" role="alert">
      <p>We couldn't load the posts. Please try again.</p>
      <button type="button" className="admin-blog__button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function AdminBlogEmpty() {
  return (
    <div className="admin-blog__message">
      <p>No posts yet — write the first one.</p>
      <Link to="/admin/blog/new" className="admin-blog__button">
        New post
      </Link>
    </div>
  );
}

interface AdminPostRowProps {
  post: AdminPostSummary;
  index: number;
  total: number;
  savingOrder: boolean;
  pending: boolean;
  confirming: boolean;
  dragging: boolean;
  dragOver: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleFeatured: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  onDragOver: (event: DragEvent<HTMLLIElement>) => void;
  onDrop: (event: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
}

function AdminPostRow({
  post,
  index,
  total,
  savingOrder,
  pending,
  confirming,
  dragging,
  dragOver,
  onMoveUp,
  onMoveDown,
  onToggleFeatured,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: AdminPostRowProps) {
  const busy = savingOrder || pending;
  const isFirst = index === 0;
  const isLast = index === total - 1;
  const rowClass = [
    "admin-post",
    dragging ? "admin-post--dragging" : "",
    dragOver ? "admin-post--drag-over" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li
      className={rowClass}
      draggable={!busy}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <span
        className="admin-post__handle"
        aria-hidden="true"
        title="Drag to reorder"
      >
        ⋮⋮
      </span>

      <div className="admin-post__thumb">
        {post.cover ? (
          <img
            className="admin-post__cover"
            src={post.cover.urls.sm}
            srcSet={`${post.cover.urls.sm} 400w, ${post.cover.urls.md} 800w, ${post.cover.urls.lg} 1600w`}
            sizes="96px"
            alt={coverAlt(post)}
            width={post.cover.width}
            height={post.cover.height}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div
            className="image-placeholder admin-post__placeholder"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="admin-post__main">
        <h2 className="admin-post__title">{post.title}</h2>
        <div className="admin-post__meta">
          <span
            className={`admin-post__status admin-post__status--${post.status}`}
          >
            {statusLabel(post.status)}
          </span>
          {post.published_at ? (
            <time className="admin-post__date" dateTime={post.published_at}>
              {formatPostDate(post.published_at)}
            </time>
          ) : (
            <span className="admin-post__date">—</span>
          )}
        </div>
      </div>

      <div className="admin-post__actions">
        <button
          type="button"
          className={`admin-post__featured${post.is_featured ? " admin-post__featured--on" : ""}`}
          aria-pressed={post.is_featured}
          aria-label={`Feature ${post.title}`}
          disabled={busy}
          onClick={onToggleFeatured}
        >
          {post.is_featured ? "★ Featured" : "☆ Feature"}
        </button>

        <div
          className="admin-post__order"
          role="group"
          aria-label={`Order ${post.title}`}
        >
          <button
            type="button"
            className="admin-post__move"
            aria-label={`Move up ${post.title}`}
            disabled={busy || isFirst}
            onClick={onMoveUp}
          >
            ↑
          </button>
          <button
            type="button"
            className="admin-post__move"
            aria-label={`Move down ${post.title}`}
            disabled={busy || isLast}
            onClick={onMoveDown}
          >
            ↓
          </button>
        </div>

        <Link to={`/admin/blog/${post.id}/edit`} className="admin-post__link">
          Edit
        </Link>

        {confirming ? (
          <div
            className="admin-post__confirm"
            role="group"
            aria-label={`Confirm delete ${post.title}`}
          >
            <button
              type="button"
              className="admin-post__delete admin-post__delete--confirm"
              disabled={busy}
              onClick={onConfirmDelete}
            >
              Confirm delete
            </button>
            <button
              type="button"
              className="admin-post__cancel"
              disabled={busy}
              onClick={onCancelDelete}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="admin-post__delete"
            disabled={busy}
            onClick={onAskDelete}
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}
