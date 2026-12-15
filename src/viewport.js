import { ARENA, CANVAS_H, CANVAS_W } from "./constants.js";

// Focus bounds inside the 640x480 world used to maximize playable yard size on phones
// while keeping the entire wooden fence, all 13x7 grid tiles, and enemy spawn gate visible.
const PHONE_FOCUS_W = 562; // 39..601 (arena is 54..586, keeping full inner fences crisp & unclipped)

export class ViewportManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.touchMode = false;
    this.phase = "prep";
    this.screen = "title";

    this.state = {
      vw: window.innerWidth || CANVAS_W,
      vh: window.innerHeight || CANVAS_H,
      dpr: 1,
      scale: 1,
      visualScale: 1,
      isBrowserZoomed: false,
      ox: 0,
      oy: 0,
      layoutMode: "landscape",
      yardRect: { left: 0, top: 0, width: CANVAS_W, height: CANVAS_H, right: CANVAS_W, bottom: CANVAS_H },
      arenaRect: { left: 0, top: 0, width: CANVAS_W, height: CANVAS_H, right: CANVAS_W, bottom: CANVAS_H },
      apronRect: { left: 0, top: 0, width: 0, height: 0 },
      leftGutter: 0,
      rightGutter: 0,
      topReserve: 52,
      bottomReserve: 84,
      worldVisible: { minX: 0, maxX: CANVAS_W, minY: 0, maxY: CANVAS_H },
    };

    this._onResize = () => this.update();
    this._onVisualScroll = () => {
      const vvScale = window.visualViewport?.scale || 1;
      if (vvScale <= 1.01 && (window.scrollX !== 0 || window.scrollY !== 0)) {
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener("resize", this._onResize);
    window.addEventListener("orientationchange", this._onResize);
    window.visualViewport?.addEventListener("resize", this._onResize);
    window.visualViewport?.addEventListener("scroll", this._onVisualScroll);
  }

  setContext({ touchMode, phase, screen }) {
    let changed = false;
    if (typeof touchMode === "boolean" && touchMode !== this.touchMode) {
      this.touchMode = touchMode;
      changed = true;
    }
    if (phase && phase !== this.phase) {
      this.phase = phase;
      changed = true;
    }
    if (screen && screen !== this.screen) {
      this.screen = screen;
      changed = true;
    }
    if (changed) {
      this.update();
    }
  }

  _readSafeInsets() {
    const style = getComputedStyle(document.documentElement);
    const parsePx = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : 0;
    };
    return {
      top: parsePx(style.getPropertyValue("--sat")),
      right: parsePx(style.getPropertyValue("--sar")),
      bottom: parsePx(style.getPropertyValue("--sab")),
      left: parsePx(style.getPropertyValue("--sal")),
    };
  }

  update() {
    const vv = window.visualViewport;
    const visualScale = vv && Number.isFinite(vv.scale) && vv.scale > 0 ? vv.scale : 1;
    const isBrowserZoomed = visualScale > 1.01;
    // When browser pinch-zoom is active, visualViewport shrinks by 1/scale — always keep
    // layout dimensions stable so the canvas never collapses or flips portrait -> landscape.
    const rawW = isBrowserZoomed ? window.innerWidth : vv?.width || window.innerWidth;
    const rawH = isBrowserZoomed ? window.innerHeight : vv?.height || window.innerHeight;
    const vw = Math.max(320, Math.round(rawW));
    const vh = Math.max(300, Math.round(rawH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const safe = this._readSafeInsets();

    if (!isBrowserZoomed && (window.scrollX !== 0 || window.scrollY !== 0)) {
      window.scrollTo(0, 0);
    }

    const isPortrait = vh > vw;
    let layoutMode = "landscape";
    if (isPortrait && vw <= 600) {
      layoutMode = "portrait-phone";
    } else if (!isPortrait && vh <= 500) {
      layoutMode = "landscape-phone";
    } else if (isPortrait) {
      layoutMode = "portrait-tablet";
    }

    const isPrep = this.phase === "prep";
    let scale = 1;
    let ox = 0;
    let oy = 0;
    let topReserve = safe.top + 52;
    let bottomReserve = safe.bottom + 12;

    if (layoutMode === "portrait-phone") {
      const compactPhone = vh <= 700;
      topReserve = safe.top + (compactPhone ? 48 : 52);
      // Phase-invariant apron reserve & vertical bias => ZERO camera jump between Prep and Combat!
      const apronMin = this.touchMode ? (compactPhone ? 214 : 254) : 118;
      bottomReserve = safe.bottom + apronMin;

      const availH = Math.max(180, vh - topReserve - bottomReserve);
      const scaleByW = vw / PHONE_FOCUS_W;
      const scaleByH = availH / CANVAS_H;
      scale = Math.min(scaleByW, scaleByH);

      ox = Math.round((vw - CANVAS_W * scale) / 2);
      const yardH = CANVAS_H * scale;
      const slackY = Math.max(0, availH - yardH);
      oy = Math.round(topReserve + Math.min(slackY * 0.34, 66));
    } else if (layoutMode === "landscape-phone") {
      // Fit yard cleanly by height with uniform 1:1 aspect ratio, leaving wide snowy side gutters beyond safe insets
      topReserve = safe.top + 38;
      bottomReserve = safe.bottom + 6;
      const sideMin = this.touchMode ? Math.max(114, Math.round((vw - safe.left - safe.right) * 0.142)) : 16;
      const availW = Math.max(240, vw - safe.left - safe.right - sideMin * 2);
      const availH = Math.max(180, vh - topReserve - bottomReserve);

      scale = Math.min(availW / PHONE_FOCUS_W, availH / CANVAS_H);
      const innerCenterX = safe.left + (vw - safe.left - safe.right) / 2;
      ox = Math.round(innerCenterX - (CANVAS_W * scale) / 2);
      oy = Math.round(topReserve + (availH - CANVAS_H * scale) / 2);
    } else if (layoutMode === "portrait-tablet") {
      topReserve = safe.top + 54;
      // Phase-invariant apron reserve => ZERO camera jump on iPad Portrait!
      const apronMin = this.touchMode ? 240 : 104;
      bottomReserve = safe.bottom + apronMin;

      const availW = vw - safe.left - safe.right - 20;
      const availH = Math.max(260, vh - topReserve - bottomReserve);
      scale = Math.min(availW / 604, availH / CANVAS_H, 1.38);

      ox = Math.round((vw - CANVAS_W * scale) / 2);
      const yardH = CANVAS_H * scale;
      const slackY = Math.max(0, availH - yardH);
      oy = Math.round(topReserve + Math.min(slackY * 0.38, 52));
    } else {
      // Desktop & iPad Landscape
      topReserve = safe.top + 56;
      const dockReserve = isPrep ? (this.touchMode ? 96 : 86) : this.touchMode ? 24 : 76;
      bottomReserve = safe.bottom + dockReserve;
      const sideReserve = this.touchMode ? 118 : 20;

      const availW = Math.max(320, vw - safe.left - safe.right - sideReserve * 2);
      const availH = Math.max(240, vh - topReserve - bottomReserve);
      scale = Math.min(availW / CANVAS_W, availH / CANVAS_H, 1.65);

      const innerCenterX = safe.left + (vw - safe.left - safe.right) / 2;
      ox = Math.round(innerCenterX - (CANVAS_W * scale) / 2);
      oy = Math.round(topReserve + (availH - CANVAS_H * scale) / 2);
    }

    const yardW = CANVAS_W * scale;
    const yardH = CANVAS_H * scale;
    const yardRect = {
      left: ox,
      top: oy,
      width: yardW,
      height: yardH,
      right: ox + yardW,
      bottom: oy + yardH,
    };

    const arenaRect = {
      left: ox + ARENA.minX * scale,
      top: oy + ARENA.minY * scale,
      width: (ARENA.maxX - ARENA.minX) * scale,
      height: (ARENA.maxY - ARENA.minY) * scale,
      right: ox + ARENA.maxX * scale,
      bottom: oy + ARENA.maxY * scale,
    };

    const apronTop = Math.min(vh, Math.round(yardRect.bottom));
    const apronRect = {
      left: 0,
      top: apronTop,
      width: vw,
      height: Math.max(0, vh - apronTop),
    };

    const leftGutter = Math.max(0, Math.round(arenaRect.left - safe.left));
    const rightGutter = Math.max(0, Math.round(vw - safe.right - arenaRect.right));

    // Resize canvas backing store to crisp DPR-scaled full viewport
    const targetW = Math.round(vw * dpr);
    const targetH = Math.round(vh * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const worldVisible = {
      minX: -ox / scale,
      maxX: (vw - ox) / scale,
      minY: -oy / scale,
      maxY: (vh - oy) / scale,
    };

    this.state = {
      vw,
      vh,
      dpr,
      scale,
      visualScale,
      isBrowserZoomed,
      ox,
      oy,
      layoutMode,
      yardRect,
      arenaRect,
      apronRect,
      leftGutter,
      rightGutter,
      topReserve,
      bottomReserve,
      worldVisible,
    };

    // Publish layout mode and CSS variables so DOM HUD & touch zones align cleanly off the arena
    document.body.dataset.layoutMode = layoutMode;
    const root = document.documentElement.style;
    root.setProperty("--yard-left", `${Math.round(yardRect.left)}px`);
    root.setProperty("--yard-top", `${Math.round(yardRect.top)}px`);
    root.setProperty("--yard-width", `${Math.round(yardRect.width)}px`);
    root.setProperty("--yard-height", `${Math.round(yardRect.height)}px`);
    root.setProperty("--yard-bottom", `${Math.round(yardRect.bottom)}px`);
    root.setProperty("--arena-left", `${Math.round(arenaRect.left)}px`);
    root.setProperty("--arena-top", `${Math.round(arenaRect.top)}px`);
    root.setProperty("--arena-right", `${Math.round(arenaRect.right)}px`);
    root.setProperty("--arena-bottom", `${Math.round(arenaRect.bottom)}px`);
    root.setProperty("--apron-top", `${apronTop}px`);
    root.setProperty("--apron-height", `${apronRect.height}px`);
    root.setProperty("--gutter-left", `${leftGutter}px`);
    root.setProperty("--gutter-right", `${rightGutter}px`);

    this.measureHudGap();
    return this.state;
  }

  measureHudGap() {
    const leftEl = document.querySelector(".hud-left");
    const rightEl = document.querySelector(".hud-right");
    if (!leftEl || !rightEl) return 0;
    const lRect = leftEl.getBoundingClientRect();
    const rRect = rightEl.getBoundingClientRect();
    const vw = this.state.vw || window.innerWidth;
    // Symmetrical center gap available around 50% horizontal center without touching either HUD group
    const leftClear = Math.max(0, vw / 2 - lRect.right);
    const rightClear = Math.max(0, rRect.left - vw / 2);
    const symmetricGap = Math.max(0, Math.floor(Math.min(leftClear, rightClear) * 2) - 12);
    document.documentElement.style.setProperty("--hud-gap-width", `${symmetricGap}px`);
    document.body.classList.toggle("hud-tight-gap", symmetricGap < 210);
    return symmetricGap;
  }

  worldToClient(wx, wy) {
    const { ox, oy, scale } = this.state;
    return {
      x: ox + wx * scale,
      y: oy + wy * scale,
    };
  }

  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const { ox, oy, scale } = this.state;
    if (!scale) return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const wx = (localX - ox) / scale;
    const wy = (localY - oy) / scale;
    return {
      x: Math.max(0, Math.min(CANVAS_W, wx)),
      y: Math.max(0, Math.min(CANVAS_H, wy)),
      inYard: wx >= 0 && wx <= CANVAS_W && wy >= 0 && wy <= CANVAS_H,
    };
  }
}
