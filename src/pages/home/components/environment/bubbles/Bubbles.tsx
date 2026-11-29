import "./bubbles.css";

export interface Bubble {
  /** Horizontal position, e.g. { left: "12vw" } or { right: "20vw" }. */
  left?: string;
  right?: string;
  /** Diameter in px; defaults to 10. */
  size?: number;
  /** Negative delay so bubbles start mid-rise instead of all at once. */
  delay?: string;
}

interface BubblesProps {
  bubbles: Bubble[];
  className?: string;
}

/** A column of bubbles rising from the bottom of the biome (ported from the landing). */
export default function Bubbles({ bubbles, className = "" }: BubblesProps) {
  return (
    <div className={`bubbles ${className}`} aria-hidden="true">
      {bubbles.map(({ left, right, size = 10, delay = "0s" }) => (
        <span
          key={`${left ?? ""}${right ?? ""}${size}${delay}`}
          className="bubble"
          style={{ left, right, width: size, height: size, animationDelay: delay }}
        />
      ))}
    </div>
  );
}
