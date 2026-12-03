type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function riderSpeech(layer: HTMLElement, meter: HTMLElement) {
  const label = layer.querySelector("span")!;
  const tail = layer.querySelector("#speech-tail")!;
  const clip = layer.querySelector("#speech-clip path")!;
  return (message?: string, mouth?: Point) => {
    layer.hidden = !message || !mouth;
    if (!message || !mouth) return;
    if (label.textContent !== message) label.textContent = message;
    const area = meter.parentElement!.getBoundingClientRect(), box = meter.getBoundingClientRect();
    // These four free rectangles exclude the meter, including while the birds hide it.
    const gap = 8;
    const spaces = [
      [area.left, area.top, area.right, box.top - gap],
      [area.left, box.bottom + gap, area.right, area.bottom],
      [area.left, area.top, box.left - gap, area.bottom],
      [box.right + gap, area.top, area.right, area.bottom],
    ];
    label.style.maxWidth = Math.min(280, area.width) + "px";
    const natural = label.offsetWidth, naturalHeight = label.offsetHeight;
    let best: { x: number; y: number; width: number; height: number; cost: number } | undefined;
    for (const [left, top, right, bottom] of spaces) {
      const width = Math.min(natural, Math.floor(right - left));
      if (width < Math.min(natural, 60) || bottom - top < naturalHeight) continue;
      let height = naturalHeight;
      if (width < natural) {
        label.style.maxWidth = width + "px";
        height = label.offsetHeight;
      }
      if (height > bottom - top) continue;
      for (const desiredX of [mouth.x + 18, mouth.x - width - 18]) {
        const x = clamp(desiredX, left, right - width);
        const y = clamp(mouth.y - height - 18, top, bottom - height);
        const dx = mouth.x - clamp(mouth.x, x, x + width);
        const dy = mouth.y - clamp(mouth.y, y, y + height);
        const cost = Math.abs(Math.hypot(dx, dy) - 24) + (natural - width) * 0.6;
        if (!best || cost < best.cost) best = { x, y, width, height, cost };
      }
    }
    if (!best) { layer.hidden = true; return; }
    const { x, y, width, height } = best;
    label.style.maxWidth = width + "px";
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
