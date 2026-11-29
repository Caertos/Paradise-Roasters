import Swimmer from "../swimmer/Swimmer";
import Bubbles from "../bubbles/Bubbles";

import "./biome5.css";
import "../animal/fish.css";

/** Deep water above the reef: big animals at every depth. */
export default function Biome5() {
  return (
    <section className="biome5">
      <Swimmer src="grouper.webp" depth="far" direction="right" className="b5-grouper" />
      <Swimmer src="turtle.webp" depth="far" direction="right" float className="b5-turtle-far" />
      <Swimmer src="fish-school.svg" depth="mid" direction="right" className="b5-school" />
      <Swimmer src="turtle.webp" depth="mid" direction="right" float className="b5-turtle-mid" />
      <Swimmer src="marlin.webp" depth="near" direction="left" className="b5-marlin" />
      <Bubbles
        className="b5-bubbles"
        bubbles={[
          { left: "8vw", size: 8, delay: "-3s" },
          { left: "44vw", size: 11, delay: "-0.5s" },
          { right: "10vw", size: 6, delay: "-5s" },
          { right: "32vw", size: 9, delay: "-1.5s" },
        ]}
      />
    </section>
  );
}
