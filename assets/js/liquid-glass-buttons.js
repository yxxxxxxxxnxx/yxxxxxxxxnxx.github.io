// 리퀴드 글래스 버튼
import { createGlass, engine } from "./vendor/liquid-glass.js";

// 흐림 정도
const FALLBACK = "blur(4px) saturate(160%)";

document.querySelectorAll("#click-to-top, .panel-nav").forEach((el) => {
  createGlass(el, {
    mode: "backdrop",
    fit: true,
    radius: 9999,
    refraction: 18,
    blur: 2,
    fallback: FALLBACK,
  });
  if (engine === "blink") el.classList.add("is-refracting");
});
