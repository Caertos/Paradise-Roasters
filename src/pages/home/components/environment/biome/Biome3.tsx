import Swimmer from "../swimmer/Swimmer";
import Bubbles from "../bubbles/Bubbles";

import "./biome3.css";
import "../animal/fish.css";

/** Shallow, sunlit water: small reef fish close by, a school far away. */
export default function Biome3() {
  return (
    <section className="biome3">
      <Swimmer src="fish-school.svg" depth="far" direction="right" className="b3-school" />
      <Swimmer src="longfish3.svg" depth="far" direction="right" className="b3-longfish-far" />
      <Swimmer src="butterflyfish.svg" depth="far" direction="left" flip className="b3-butterfly-far" />
      <Swimmer src="longfish2.svg" depth="mid" direction="right" className="b3-longfish-mid" />
      <Swimmer src="butterflyfish.svg" depth="mid" direction="left" flip className="b3-butterfly-mid" />
      <Swimmer src="longfish1.svg" depth="near" direction="right" className="b3-longfish-near" />
      <Swimmer src="butterflyfish.svg" depth="near" direction="left" flip className="b3-butterfly-near" />
      <Bubbles
        bubbles={[
          { right: "22vw" },
          { right: "18vw", size: 6, delay: "-2s" },
          { right: "26vw", size: 14, delay: "-4.5s" },
          { left: "30vw", size: 7, delay: "-3s" },
        ]}
      />
    </section>
  );
}
