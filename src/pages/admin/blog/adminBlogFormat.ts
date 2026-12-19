import type { AdminPostSummary, PostStatus } from "../../../lib/blogAdminApi";

const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
};

/** "Draft" | "Scheduled" | "Published" for the admin list badge. */
export function statusLabel(status: PostStatus): string {
  return STATUS_LABELS[status] ?? status;
}

/** "July 6, 2026" in UTC so a late/early timestamp never shifts the day. */
export function formatPostDate(iso: string | null): string {
  if (iso === null) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Cover alt text for the admin thumbnail. The summary cover may carry `alt`
 * (or the post may carry `cover_alt`); otherwise fall back to a descriptive
 * title-based label so every thumbnail still has alternative text.
 */
export function coverAlt(post: AdminPostSummary): string {
  if (!post.cover) return "";
  const coverWithAlt = post.cover as typeof post.cover & { alt?: unknown };
  const postWithCoverAlt = post as AdminPostSummary & { cover_alt?: unknown };
  const alt = coverWithAlt.alt ?? postWithCoverAlt.cover_alt;
  if (typeof alt === "string" && alt.trim() !== "") return alt;
  return `${post.title} cover`;
}
