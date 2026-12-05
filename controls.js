"use strict";

const ReefControls = (() => {
  const layouts = [["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], ["KeyA", "KeyD", "KeyW", "KeyS"]];
  const movementKeys = new Set(layouts.flat());
  const dashKeys = new Set(["Space", "ShiftLeft", "ShiftRight"]);
  const zero = Object.freeze({ x: 0, y: 0 });

  function normalize(horizontal, vertical) {
    const length = Math.hypot(horizontal, vertical);
    return !length ? zero : { x: horizontal / Math.max(length, 1), y: vertical / Math.max(length, 1) };
  }

  function create({ canvas, active, running, localSeat, target, onDash, onChange }) {
    const keys = new Set();
    const sticks = [null, null];
    let pointer = null;
    const keyMask = (seat) => layouts[seat].reduce((mask, code, index) => mask | (keys.has(code) ? 1 << index : 0), 0);
    const fromMask = (mask) => normalize(Number(Boolean(mask & 2)) - Number(Boolean(mask & 1)), Number(Boolean(mask & 8)) - Number(Boolean(mask & 4)));

    function vector(seat, shared) {
      const mask = shared ? keyMask(0) | keyMask(1) : keyMask(seat);
      if (mask) return fromMask(mask);
      if (sticks[seat]?.vector) return sticks[seat].vector;
      if (!pointer || pointer.seat !== seat) return zero;
      const position = target(seat, pointer.clientX, pointer.clientY);
      if (!position || Math.hypot(position.x, position.y) < 6) return zero;
      return normalize(position.x / 35, position.y / 35);
    }

    function updateStick(held, event) {
      const horizontal = event.clientX - held.x;
      const vertical = event.clientY - held.y;
      const distance = Math.hypot(horizontal, vertical);
      const strength = Math.min(1, Math.max(0, (distance - 5) / (held.travel - 5)));
      held.vector = strength ? { x: horizontal / distance * strength, y: vertical / distance * strength } : zero;
      held.element.style.setProperty("--stick-x", `${held.vector.x * held.travel}px`);
      held.element.style.setProperty("--stick-y", `${held.vector.y * held.travel}px`);
      onChange();
    }

    function releaseStick(seat) {
      const held = sticks[seat];
      if (!held) return;
      sticks[seat] = null;
      held.element.classList.remove("active");
      held.element.style.removeProperty("--stick-x");
      held.element.style.removeProperty("--stick-y");
      held.element.style.removeProperty("--stick-origin-x");
      held.element.style.removeProperty("--stick-origin-y");
      if (held.element.hasPointerCapture(held.id)) held.element.releasePointerCapture(held.id);
      onChange();
    }

    function releasePointer() {
      if (!pointer) return;
      const { id } = pointer;
      pointer = null;
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      onChange();
    }

    function clear() {
      keys.clear();
      releaseStick(0);
      releaseStick(1);
      releasePointer();
      onChange();
    }

    window.addEventListener("keydown", (event) => {
      if (!running() || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.("input,textarea,[contenteditable=true]")) return;
      if (!movementKeys.has(event.code) && !dashKeys.has(event.code)) return;
      if (event.code === "Space" && event.target.closest?.("button,a")) return;
      event.preventDefault();
      if (event.repeat) return;
      if (dashKeys.has(event.code)) onDash(event.code === "Space" ? 0 : 1);
      else { keys.add(event.code); onChange(); }
    });
    window.addEventListener("keyup", (event) => { if (keys.delete(event.code)) onChange(); });

    document.querySelectorAll(".stick").forEach((element) => {
      const seat = Number(element.dataset.seat);
      element.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse" || !active(seat) || sticks[seat]) return;
        event.preventDefault();
        const bounds = element.getBoundingClientRect();
        const ring = element.firstElementChild;
        const travel = (ring.offsetWidth - ring.firstElementChild.offsetWidth) / 2;
        sticks[seat] = { id: event.pointerId, element, x: event.clientX, y: event.clientY, travel, vector: zero };
        element.style.setProperty("--stick-origin-x", `${event.clientX - bounds.left}px`);
        element.style.setProperty("--stick-origin-y", `${event.clientY - bounds.top}px`);
        element.setPointerCapture(event.pointerId);
        element.classList.add("active");
      });
      element.addEventListener("pointermove", (event) => {
        if (sticks[seat]?.id === event.pointerId) updateStick(sticks[seat], event);
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        element.addEventListener(type, (event) => { if (sticks[seat]?.id === event.pointerId) releaseStick(seat); });
      }
    });

    document.querySelectorAll(".dash-button").forEach((element) => {
      const seat = Number(element.dataset.seat);
      element.addEventListener("pointerdown", (event) => {
        if (!active(seat) || (event.pointerType === "mouse" && event.button !== 0)) return;
        event.preventDefault();
        onDash(seat);
      });
      element.addEventListener("click", (event) => { if (event.detail === 0 && active(seat)) onDash(seat); });
    });

    canvas.addEventListener("pointerdown", (event) => {
      const seat = localSeat();
      if (event.pointerType === "touch" || event.button !== 0 || pointer || !active(seat)) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      pointer = { id: event.pointerId, seat, clientX: event.clientX, clientY: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      onChange();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (pointer?.id !== event.pointerId) return;
      pointer.clientX = event.clientX;
      pointer.clientY = event.clientY;
      onChange();
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      canvas.addEventListener(type, (event) => { if (pointer?.id === event.pointerId) releasePointer(); });
    }
    return { vector, clear, fromMask };
  }

  return { create, normalize };
})();
