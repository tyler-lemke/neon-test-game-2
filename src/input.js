import { CANVAS_W, CANVAS_H } from "./constants.js";

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = {
      x: CANVAS_W / 2,
      y: CANVAS_H / 2 - 60,
      inside: false,
      leftDown: false,
      active: false, // becomes true once pointer moves on canvas
    };

    // Callbacks registered by main/engine
    this.onPrimaryDown = null;
    this.onPrimaryUp = null;
    this.onSecondaryClick = null;
    this.onSelectBuildIndex = null;
    this.onCycleBuild = null;
    this.onStartWave = null;
    this.onTogglePause = null;
    this.onToggleMute = null;
    this.onRefundKey = null;

    this._bindEvents();
  }

  _canvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return {
      x: Math.max(0, Math.min(CANVAS_W, x)),
      y: Math.max(0, Math.min(CANVAS_H, y)),
    };
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (
        [
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "Space",
          "Enter",
        ].includes(code)
      ) {
        e.preventDefault();
      }

      const wasDown = this.keys.has(code);
      this.keys.add(code);

      if (wasDown) return;

      if (code === "Digit1") this.onSelectBuildIndex?.(0);
      else if (code === "Digit2") this.onSelectBuildIndex?.(1);
      else if (code === "Digit3") this.onSelectBuildIndex?.(2);
      else if (code === "Digit4") this.onSelectBuildIndex?.(3);
      else if (code === "KeyQ") this.onCycleBuild?.(-1);
      else if (code === "KeyE") this.onCycleBuild?.(1);
      else if (code === "KeyP" || code === "Escape") this.onTogglePause?.();
      else if (code === "KeyM") this.onToggleMute?.();
      else if (code === "Enter" || code === "KeyF") this.onStartWave?.();
      else if (code === "KeyX" || code === "Backspace") this.onRefundKey?.();
      else if (code === "Space" || code === "ControlLeft" || code === "ControlRight" || code === "KeyJ") {
        this.onPrimaryDown?.("keyboard");
      }
    });

    window.addEventListener("keyup", (e) => {
      const code = e.code;
      this.keys.delete(code);
      if (code === "Space" || code === "ControlLeft" || code === "ControlRight" || code === "KeyJ") {
        this.onPrimaryUp?.("keyboard");
      }
    });

    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouse.leftDown = false;
    });

    this.canvas.addEventListener("mousemove", (e) => {
      const pt = this._canvasCoords(e);
      this.mouse.x = pt.x;
      this.mouse.y = pt.y;
      this.mouse.inside = true;
      this.mouse.active = true;
    });

    this.canvas.addEventListener("mouseleave", () => {
      this.mouse.inside = false;
    });

    this.canvas.addEventListener("mousedown", (e) => {
      const pt = this._canvasCoords(e);
      this.mouse.x = pt.x;
      this.mouse.y = pt.y;
      this.mouse.inside = true;
      this.mouse.active = true;
      if (e.button === 0) {
        this.mouse.leftDown = true;
        this.onPrimaryDown?.("mouse");
      } else if (e.button === 2) {
        this.onSecondaryClick?.();
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (e.button === 0 && this.mouse.leftDown) {
        this.mouse.leftDown = false;
        this.onPrimaryUp?.("mouse");
      }
    });

    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > 4) {
          e.preventDefault();
          this.onCycleBuild?.(e.deltaY > 0 ? 1 : -1);
        }
      },
      { passive: false }
    );
  }

  getMoveVector() {
    let dx = 0;
    let dy = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;
    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }
    return { dx, dy };
  }

  isPrimaryHeld() {
    return (
      this.mouse.leftDown ||
      this.keys.has("Space") ||
      this.keys.has("ControlLeft") ||
      this.keys.has("ControlRight") ||
      this.keys.has("KeyJ")
    );
  }
}
