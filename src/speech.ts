type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function riderSpeech(layer: HTMLElement, meter: HTMLElement) {
  const label = layer.querySelector("span")!;
  const tail = layer.querySelector("#speech-tail")!;
  const clip = layer.querySelector("#speech-clip path")!;
  type Slot = { left: number; top: number; right: number; bottom: number; width: number; height: number };
  let slots: Slot[] = [];
  let layoutKey = "";
  return (message?: string, mouth?: Point) => {
    if (!message || !mouth) {
      if (!layer.hidden) layer.hidden = true;
      return;
    }
    if (layer.hidden) layer.hidden = false;
    if (label.textContent !== message) label.textContent = message;
    const area = meter.parentElement!.getBoundingClientRect(), box = meter.getBoundingClientRect();
    const font = getComputedStyle(label);
    const key = [message, document.documentElement.lang, font.fontSize, font.letterSpacing,
      area.left, area.top, area.right, area.bottom, box.left, box.top, box.right, box.bottom].join("|");
    if (key !== layoutKey) {
      layoutKey = key;
      // Each slot excludes the meter, even while birds temporarily hide its contents.
      const gap = 8;
      const spaces = [
        [area.left, area.top, area.right, box.top - gap],
        [area.left, box.bottom + gap, area.right, area.bottom],
        [area.left, area.top, box.left - gap, area.bottom],
        [box.right + gap, area.top, area.right, area.bottom],
      ];
      label.style.width = "max-content";
      label.style.maxWidth = Math.min(280, area.width) + "px";
      const natural = Math.ceil(label.getBoundingClientRect().width);
      slots = [];
      for (const [left, top, right, bottom] of spaces) {
        const width = Math.min(natural, Math.floor(right - left));
        if (width < Math.min(natural, 60) || bottom <= top) continue;
        label.style.width = width + "px";
        const height = label.getBoundingClientRect().height;
        if (height <= bottom - top) slots.push({ left, top, right, bottom, width, height });
      }
    }
    let best: { x: number; y: number; width: number; height: number; cost: number } | undefined;
    for (const { left, top, right, bottom, width, height } of slots) {
      for (const desiredX of [mouth.x + 18, mouth.x - width - 18]) {
        for (const desiredY of [mouth.y - height - 18, mouth.y + 18]) {
          const x = clamp(desiredX, left, right - width);
          const y = clamp(desiredY, top, bottom - height);
          const dx = mouth.x - clamp(mouth.x, x, x + width);
          const dy = mouth.y - clamp(mouth.y, y, y + height);
          const distance = Math.hypot(dx, dy);
          const cost = Math.abs(distance - 24) + height * 0.35 + (distance < 8 ? 1000 : 0);
          if (!best || cost < best.cost) best = { x, y, width, height, cost };
        }
      }
    }
    if (!best) { layer.hidden = true; return; }
    const { x, y, width, height } = best;
    label.style.width = width + "px";
    label.style.transform = `translate(${x}px, ${y}px)`;
    // A tapered tail joins the nearest edge of the bubble to the animated mouth.
    const vertical = Math.abs((mouth.y-y-height/2)/height) > Math.abs((mouth.x-x-width/2)/width);
    const bx = vertical ? clamp(mouth.x, x+10, x+width-10) : (mouth.x < x+width/2 ? x+1 : x+width-1);
    const by = vertical ? (mouth.y < y+height/2 ? y+1 : y+height-1) : clamp(mouth.y,y+9,y+height-9);
    const dx = vertical ? 6 : 0, dy = vertical ? 0 : 6;
    tail.setAttribute("d", `M${bx-dx} ${by-dy} L${mouth.x} ${mouth.y} L${bx+dx} ${by+dy} Z`);
    clip.setAttribute("d", `M0 0H${layer.clientWidth}V${layer.clientHeight}H0Z M${box.left} ${box.top}V${box.bottom}H${box.right}V${box.top}Z`);
  };
}
