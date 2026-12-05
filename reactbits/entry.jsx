import { render } from "preact/compat";
import EchoText from "./EchoText.jsx";
import "./EchoText.css";
import "./hero-echo.css";

const host = document.querySelector(".hero-accent");

if (host && !host.dataset.rbMounted) {
  host.dataset.rbMounted = "true";
  const word = (host.textContent || "profile").trim();

  render(
    <EchoText
      text={word}
      echoes={5}
      lag={0.22}
      offset={10}
      direction="right"
      fade={0.55}
      blur={1.2}
      tint="#8c3315"
      mode="both"
      trail="pointer"
      clickBurst={false}
      cursorRadius={280}
      duration={1000}
      ease="ease-out"
      fontSize="inherit"
      fontWeight="inherit"
      color="inherit"
      className="hero-echo"
    />,
    host
  );
}
