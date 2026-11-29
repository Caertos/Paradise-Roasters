import Swimmer from "../swimmer/Swimmer";
import Bubbles from "../bubbles/Bubbles";

import "./biome4.css";
import "../animal/fish.css";

/** Mid water: a marlin passes in the haze while a grouper and a turtle swim close. */
export default function Biome4() {
  return (
    <section className="biome4">
      <div className="tasteparadise">
        <div className="tasteparadise__text">
          <h2 className="tasteparadise__title">
            TASTE<br /><span className="tasteparadise__outline">PARADISE.</span>
          </h2>
          <p className="tasteparadise__subtitle">PRESERVE<br />NATURE.</p>
        </div>
      </div>
      <Swimmer src="marlin.webp" depth="far" direction="left" className="b4-marlin" />
      <Swimmer src="fish.svg" depth="mid" direction="right" className="b4-fish" />
      <Swimmer src="grouper.webp" depth="near" direction="right" className="b4-grouper" />
      <Swimmer src="turtle.webp" depth="near" direction="right" float className="b4-turtle" />
      <Bubbles
        bubbles={[
          { left: "12vw", delay: "-1s" },
          { left: "16vw", size: 6, delay: "-4s" },
          { right: "14vw", size: 12, delay: "-2.5s" },
          { right: "20vw", size: 7, delay: "-6s" },
        ]}
      />
    </section>
  );
}
