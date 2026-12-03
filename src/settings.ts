import { enableEffects, enableMusic } from "./feedback";
import type { Lang } from "./i18n";

export const settingLabels: Record<Lang, readonly [string, string, string, string, string, string, string]> = {
  ja: ["音", "効果音（SE）", "BGM", "バランスメーターの位置", "左右の位置", "上下の位置", "初期位置に戻す"],
  en: ["Sound", "Sound effects", "Music", "Balance meter position", "Horizontal", "Vertical", "Reset position"],
  es: ["Sonido", "Efectos", "Música", "Posición del medidor de equilibrio", "Horizontal", "Vertical", "Restablecer posición"],
  "pt-BR": ["Som", "Efeitos sonoros", "Música", "Posição do medidor de equilíbrio", "Horizontal", "Vertical", "Restaurar posição"],
  "zh-Hans": ["声音", "音效", "背景音乐", "平衡仪位置", "左右位置", "上下位置", "恢复默认位置"],
  fr: ["Son", "Effets sonores", "Musique", "Position de la jauge d’équilibre", "Horizontale", "Verticale", "Rétablir la position"],
  de: ["Ton", "Soundeffekte", "Musik", "Position der Balanceanzeige", "Horizontal", "Vertikal", "Position zurücksetzen"],
  ko: ["소리", "효과음", "배경 음악", "균형계 위치", "좌우 위치", "상하 위치", "기본 위치로"],
  ru: ["Звук", "Звуковые эффекты", "Музыка", "Положение индикатора равновесия", "По горизонтали", "По вертикали", "Сбросить положение"],
  it: ["Audio", "Effetti sonori", "Musica", "Posizione dell’indicatore di equilibrio", "Orizzontale", "Verticale", "Ripristina posizione"],
  "zh-Hant": ["聲音", "音效", "背景音樂", "平衡儀位置", "左右位置", "上下位置", "恢復預設位置"],
  id: ["Suara", "Efek suara", "Musik", "Posisi indikator keseimbangan", "Horizontal", "Vertikal", "Kembalikan posisi awal"],
  tr: ["Ses", "Ses efektleri", "Müzik", "Denge göstergesinin konumu", "Yatay", "Dikey", "Konumu sıfırla"],
  vi: ["Âm thanh", "Hiệu ứng âm thanh", "Nhạc nền", "Vị trí đồng hồ thăng bằng", "Chiều ngang", "Chiều dọc", "Đặt lại vị trí"],
  th: ["เสียง", "เสียงเอฟเฟกต์", "ดนตรีประกอบ", "ตำแหน่งมาตรวัดการทรงตัว", "แนวนอน", "แนวตั้ง", "คืนตำแหน่งเริ่มต้น"],
};

type Position = { x: number; y: number };
function savedPosition(raw: string | null): Position | null {
  try {
    const p = JSON.parse(raw ?? "null");
    const valid = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100;
    return p && valid(p.x) && valid(p.y) ? { x: p.x, y: p.y } : null;
  } catch { return null; }
}
export function installSettings(
  read: (key: string) => string | null,
  write: (key: string, value: string) => void,
  drawPreview: (canvas: HTMLCanvasElement, aspect: number, width: number, height: number) => boolean,
) {
  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  function soundToggle(id: string, apply: (enabled: boolean) => void) {
    const control = input(id);
    control.checked = read(id) !== "off";
    apply(control.checked);
    control.onchange = () => {
      apply(control.checked);
      write(id, control.checked ? "on" : "off");
    };
  }
  soundToggle("sound-effects", enableEffects);
  soundToggle("background-music", enableMusic);

  const x = input("meter-x"), y = input("meter-y");
  const preview = document.getElementById("meter-preview")!;
  const track = document.getElementById("preview-track")!;
  const marker = document.getElementById("preview-marker")!;
  const previewScreen = document.getElementById("preview-screen")!;
  const viewport = document.querySelector("main")!;
  const live = document.getElementById("preview-live") as HTMLCanvasElement;
  const dialog = document.getElementById("settings") as HTMLDialogElement;
  function refreshPreview() {
    if (!dialog.open) return;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    preview.style.setProperty("--preview-aspect", String(aspect));
    previewScreen.style.width = width + "px";
    previewScreen.style.height = height + "px";
    const box = preview.getBoundingClientRect();
    if (!box.width || !box.height) return;
    preview.style.setProperty("--preview-scale", String(box.width / width));
    if (drag) cancelIfTrackMoved(track.getBoundingClientRect());
    live.hidden = !drawPreview(live, aspect, box.width, box.height);
    const fitsReference = width * 700 === height * 402;
    preview.toggleAttribute("data-reference", fitsReference);
    document.getElementById("preview-notice")!.hidden = !live.hidden || fitsReference;
  }
  const observer = new ResizeObserver(refreshPreview);
  observer.observe(viewport);
  observer.observe(preview);
  const wide = matchMedia("(min-aspect-ratio: 6/5)");
  let position = savedPosition(read("meter-position"));
  function display() {
    const point = position ?? { x: wide.matches ? 100 : 50, y: 100 };
    x.value = String(point.x);
    y.value = String(point.y);
    // Split only the space left after the localized meter has been laid out.
    const tracks = (percent: number) => `${percent}fr max-content ${100 - percent}fr`;
    document.documentElement.style.setProperty("--meter-columns", tracks(point.x));
    document.documentElement.style.setProperty("--meter-rows", tracks(point.y));
  }
  function save() { write("meter-position", JSON.stringify(position)); }
  function fromSliders() {
    position = { x: x.valueAsNumber, y: y.valueAsNumber };
    display();
  }
  for (const slider of [x, y]) {
    slider.oninput = fromSliders;
    slider.onchange = () => { fromSliders(); save(); };
  }
  document.getElementById("meter-reset")!.onclick = () => {
    position = null;
    display();
    save();
  };
  wide.addEventListener("change", display);
  display();

  let drag: { id: number; dx: number; dy: number; before: Position | null; track: DOMRect } | null = null;
  function cancelDrag() {
    if (!drag) return;
    const { id, before } = drag;
    drag = null;
    position = before;
    display();
    if (preview.hasPointerCapture(id)) preview.releasePointerCapture(id);
  }
  function cancelIfTrackMoved(bounds: DOMRect) {
    const start = drag?.track;
    if (start && (bounds.x !== start.x || bounds.y !== start.y ||
        bounds.width !== start.width || bounds.height !== start.height)) cancelDrag();
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const bounds = track.getBoundingClientRect();
    cancelIfTrackMoved(bounds);
    if (!drag) return;
    const markerBounds = marker.getBoundingClientRect();
    const percent = (offset: number, room: number) =>
      Math.round(100 * Math.min(1, Math.max(0, offset / Math.max(1, room))));
    position = {
      x: percent(e.clientX - bounds.left - drag.dx, bounds.width - markerBounds.width),
      y: percent(e.clientY - bounds.top - drag.dy, bounds.height - markerBounds.height),
    };
    display();
  }
  preview.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    const box = marker.getBoundingClientRect();
    const onMarker = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    drag = { id: e.pointerId, dx: onMarker ? e.clientX - box.left : box.width / 2,
      dy: onMarker ? e.clientY - box.top : box.height / 2, before: position, track: track.getBoundingClientRect() };
    preview.setPointerCapture(e.pointerId);
    move(e);
  };
  preview.onpointermove = move;
  preview.onpointerup = e => {
    if (e.pointerId !== drag?.id) return;
    move(e);
    if (!drag) return;
    drag = null;
    save();
  };
  preview.onlostpointercapture = preview.onpointercancel = e => {
    if (e.pointerId === drag?.id) cancelDrag();
  };
  return refreshPreview;
}
