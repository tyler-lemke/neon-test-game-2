import { CANVAS_W, CANVAS_H } from "./constants.js";
import { audio } from "./audio.js";

export function detectTouchCapability() {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.matchMedia?.("(pointer: coarse)")?.matches ||
      "ontouchstart" in window ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0)
  );
}

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = {
      x: CANVAS_W / 2,
      y: CANVAS_H / 2 - 60,
      inside: false,
      leftDown: false,
      active: false,
      lastPointerType: "mouse",
    };

    this.canvasPointerId = null;
    this.canvasPointerSource = "mouse";

    // Multi-touch virtual thumbstick & right-thumb throw button state
    this.stick = {
      dx: 0,
      dy: 0,
      active: false,
      pointerId: null,
      el: null,
      knobEl: null,
    };
    this.throwBtn = {
      down: false,
      pointerId: null,
      el: null,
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
    this.onAutoTouchDetected = null;

    this._bindEvents();
  }

  _canvasCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    const x = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((clientY - rect.top) / rect.height) * CANVAS_H;
    return {
      x: Math.max(0, Math.min(CANVAS_W, x)),
      y: Math.max(0, Math.min(CANVAS_H, y)),
    };
  }

  _unlockAudio() {
    audio.ensureContext();
  }

  _maybeNotifyTouch(pointerType) {
    if (pointerType === "touch") {
      this.onAutoTouchDetected?.();
    }
  }

  _bindEvents() {
    // Unlock iOS/iPadOS Safari Web Audio on first user gesture anywhere
    window.addEventListener("pointerdown", () => this._unlockAudio(), { passive: true });
    window.addEventListener("touchstart", () => this._unlockAudio(), { passive: true });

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
      this.canvasPointerId = null;
      this._resetStick();
      this._resetThrowBtn();
    });

    // Unified Pointer Events on canvas for both Mouse and Direct iPad Touch!
    this.canvas.addEventListener("pointermove", (e) => {
      if (this.canvasPointerId !== null && e.pointerId !== this.canvasPointerId) {
        return;
      }
      const pt = this._canvasCoords(e.clientX, e.clientY);
      this.mouse.x = pt.x;
      this.mouse.y = pt.y;
      this.mouse.inside = true;
      this.mouse.active = true;
      this.mouse.lastPointerType = e.pointerType || "mouse";
    });

    this.canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "touch" && this.canvasPointerId === null) {
        this.mouse.inside = false;
      }
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this._unlockAudio();
      this._maybeNotifyTouch(e.pointerType);

      const pt = this._canvasCoords(e.clientX, e.clientY);
      this.mouse.x = pt.x;
      this.mouse.y = pt.y;
      this.mouse.inside = true;
      this.mouse.active = true;
      this.mouse.lastPointerType = e.pointerType || "mouse";

      if (e.button === 2) {
        this.onSecondaryClick?.();
        return;
      }

      if (e.button === 0 || e.pointerType === "touch") {
        e.preventDefault();
        this.canvasPointerId = e.pointerId;
        this.canvasPointerSource = e.pointerType === "touch" ? "touch" : "mouse";
        this.mouse.leftDown = true;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic pointer events
        }
        this.onPrimaryDown?.(this.canvasPointerSource);
      }
    });

    const releaseCanvasPointer = (e) => {
      if (this.canvasPointerId === null || e.pointerId !== this.canvasPointerId) return;
      const pt = this._canvasCoords(e.clientX, e.clientY);
      this.mouse.x = pt.x;
      this.mouse.y = pt.y;
      const src = this.canvasPointerSource;
      this.canvasPointerId = null;
      this.mouse.leftDown = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.onPrimaryUp?.(src);
    };

    this.canvas.addEventListener("pointerup", releaseCanvasPointer);
    this.canvas.addEventListener("pointercancel", releaseCanvasPointer);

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

  bindTouchControls({ joystickEl, knobEl, throwBtnEl }) {
    this.stick.el = joystickEl;
    this.stick.knobEl = knobEl;
    this.throwBtn.el = throwBtnEl;

    if (joystickEl) {
      const updateStickFromEvent = (e) => {
        const rect = joystickEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = Math.min(rect.width, rect.height) * 0.34;
        const rawX = e.clientX - cx;
        const rawY = e.clientY - cy;
        const dist = Math.hypot(rawX, rawY);
        const clampedDist = Math.min(dist, maxR);
        const angle = Math.atan2(rawY, rawX);

        const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
        const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;

        if (knobEl) {
          knobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
        }

        const norm = maxR > 0 ? clampedDist / maxR : 0;
        if (norm < 0.12) {
          this.stick.dx = 0;
          this.stick.dy = 0;
        } else {
          this.stick.dx = Math.cos(angle) * norm;
          this.stick.dy = Math.sin(angle) * norm;
        }
      };

      joystickEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._unlockAudio();
        this._maybeNotifyTouch(e.pointerType);
        this.stick.pointerId = e.pointerId;
        this.stick.active = true;
        joystickEl.classList.add("active");
        try {
          joystickEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        updateStickFromEvent(e);
      });

      joystickEl.addEventListener("pointermove", (e) => {
        if (!this.stick.active || e.pointerId !== this.stick.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        updateStickFromEvent(e);
      });

      const endStick = (e) => {
        if (!this.stick.active || e.pointerId !== this.stick.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          joystickEl.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this._resetStick();
      };

      joystickEl.addEventListener("pointerup", endStick);
      joystickEl.addEventListener("pointercancel", endStick);
    }

    if (throwBtnEl) {
      throwBtnEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._unlockAudio();
        this._maybeNotifyTouch(e.pointerType);
        this.throwBtn.pointerId = e.pointerId;
        this.throwBtn.down = true;
        try {
          throwBtnEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.onPrimaryDown?.("touch-btn");
      });

      const endThrow = (e) => {
        if (!this.throwBtn.down || e.pointerId !== this.throwBtn.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          throwBtnEl.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.throwBtn.down = false;
        this.throwBtn.pointerId = null;
        this.onPrimaryUp?.("touch-btn");
      };

      throwBtnEl.addEventListener("pointerup", endThrow);
      throwBtnEl.addEventListener("pointercancel", endThrow);
    }
  }

  _resetStick() {
    this.stick.active = false;
    this.stick.pointerId = null;
    this.stick.dx = 0;
    this.stick.dy = 0;
    if (this.stick.el) this.stick.el.classList.remove("active");
    if (this.stick.knobEl) this.stick.knobEl.style.transform = "translate(0px, 0px)";
  }

  _resetThrowBtn() {
    this.throwBtn.down = false;
    this.throwBtn.pointerId = null;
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

    if (this.stick.active && (this.stick.dx !== 0 || this.stick.dy !== 0)) {
      dx += this.stick.dx;
      dy += this.stick.dy;
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }
    }

    return { dx, dy };
  }

  isPrimaryHeld() {
    return (
      this.mouse.leftDown ||
      this.throwBtn.down ||
      this.keys.has("Space") ||
      this.keys.has("ControlLeft") ||
      this.keys.has("ControlRight") ||
      this.keys.has("KeyJ")
    );
  }
}
