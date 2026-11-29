import "./swimmer.css";

export type SwimDepth = "far" | "mid" | "near";
export type SwimDirection = "left" | "right";

interface SwimmerProps {
  /** File name inside /public/animals, extension included (e.g. "turtle.webp"). */
  src: string;
  /** Depth layer: drives blur, opacity, default speed and stacking order. */
  depth: SwimDepth;
  /** Direction of travel across the screen. */
  direction: SwimDirection;
  /** Mirror the image so it faces the travel direction. */
  flip?: boolean;
  /** Gentle vertical float on top of the swim (used for turtles). */
  float?: boolean;
  /** Positions, sizes and timings the swimmer within its biome. */
  className?: string;
}

/**
 * One animal crossing its biome on a time-based loop, independent of scroll.
 * The wrapper travels; the inner image faces the travel direction.
 */
export default function Swimmer({
  src,
  depth,
  direction,
  flip = false,
  float = false,
  className = "",
}: SwimmerProps) {
  const classes = [
    "swimmer",
    `swimmer--${depth}`,
    `swimmer--to-${direction}`,
    className,
  ].join(" ");
  const imgClasses = [flip && "swimmer__flip", float && "swimmer__float"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} aria-hidden="true">
      <img src={`/animals/${src}`} alt="" loading="lazy" className={imgClasses || undefined} />
    </div>
  );
}
