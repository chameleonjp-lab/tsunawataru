import type { Lang } from "./i18n";
import { gameURL } from "./progress";

type Card = {
  lang: Lang; game: string; title: string; distance: string; distanceLabel: string;
  bestLabel: string; best: string; record: boolean; comment: string; view: string;
  viewLabel: string; tier: number; intent: string;
};
const copy: Record<Lang, readonly [string, string, string, string, string]> = {
  ja: ["画像を保存してXに投稿", "画像を保存", "Xの投稿画面を開く", "画像を準備できませんでした。もう一度お試しください。", "自己ベスト更新"],
  en: ["Save image and post on X", "Save image", "Open composer on X", "Could not prepare the image. Try again.", "New personal best"],
  es: ["Guardar imagen y publicar en X", "Guardar imagen", "Abrir publicación en X", "No se pudo preparar la imagen. Inténtalo de nuevo.", "Nuevo récord personal"],
  "pt-BR": ["Salvar imagem e publicar no X", "Salvar imagem", "Abrir publicação no X", "Não foi possível preparar a imagem. Tente novamente.", "Novo recorde pessoal"],
  fr: ["Enregistrer l’image et publier sur X", "Enregistrer l’image", "Ouvrir la publication sur X", "Impossible de préparer l’image. Réessayez.", "Nouveau record personnel"],
  de: ["Bild speichern und auf X posten", "Bild speichern", "Beitrag auf X öffnen", "Das Bild konnte nicht erstellt werden. Versuche es erneut.", "Neue Bestleistung"],
  it: ["Salva l’immagine e pubblica su X", "Salva immagine", "Apri il post su X", "Impossibile preparare l’immagine. Riprova.", "Nuovo record personale"],
  ru: ["Сохранить изображение и опубликовать в X", "Сохранить изображение", "Открыть публикацию в X", "Не удалось подготовить изображение. Повторите попытку.", "Новый личный рекорд"],
  ko: ["이미지 저장 후 X에 게시", "이미지 저장", "X 작성 화면 열기", "이미지를 준비하지 못했습니다. 다시 시도해 주세요.", "개인 최고 기록 갱신"],
  "zh-Hans": ["保存图片并发布到 X", "保存图片", "打开 X 发布页面", "无法生成图片，请重试。", "个人最佳纪录更新"],
  "zh-Hant": ["儲存圖片並發佈到 X", "儲存圖片", "開啟 X 發佈頁面", "無法產生圖片，請重試。", "刷新個人最佳紀錄"],
  id: ["Simpan gambar dan posting di X", "Simpan gambar", "Buka penulisan di X", "Gambar tidak dapat disiapkan. Coba lagi.", "Rekor pribadi baru"],
  tr: ["Görseli kaydet ve X’te paylaş", "Görseli kaydet", "X gönderi ekranını aç", "Görsel hazırlanamadı. Tekrar dene.", "Yeni kişisel rekor"],
  vi: ["Lưu ảnh và đăng lên X", "Lưu ảnh", "Mở trình soạn bài trên X", "Không thể tạo ảnh. Vui lòng thử lại.", "Kỷ lục cá nhân mới"],
  th: ["บันทึกรูปแล้วโพสต์บน X", "บันทึกรูป", "เปิดหน้าเขียนโพสต์บน X", "สร้างรูปไม่สำเร็จ โปรดลองอีกครั้ง", "สถิติส่วนตัวใหม่"],
};
const scoreColors = ["#173e39", "#894421", "#315675", "#815709", "#ffe6a5"];
export async function renderResultImage(card: Card): Promise<Blob> {
  const shot = new Image();
  await new Promise<void>((resolve, reject) => {
    shot.onload = () => resolve();
    shot.onerror = () => reject(new Error("View image failed"));
    shot.src = card.view;
  });
  await document.fonts?.ready;
  const c = document.createElement("canvas");
  c.width = 1000;
  c.height = 720;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const storm = card.tier === 4;
  function box(x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
    ctx!.beginPath();
    ctx!.roundRect(x, y, w, h, r);
    ctx!.fillStyle = fill;
    ctx!.fill();
    if (stroke) { ctx!.strokeStyle = stroke; ctx!.lineWidth = 2; ctx!.stroke(); }
  }
  function line(text: string, x: number, y: number, width: number, size: number, shade: string, weight = 650) {
    ctx!.font = `${weight} ${size}px system-ui, sans-serif`;
    if (ctx!.measureText(text).width > width) {
      ctx!.font = `${weight} ${Math.floor(size * width / ctx!.measureText(text).width)}px system-ui, sans-serif`;
    }
    ctx!.fillStyle = shade;
    ctx!.fillText(text, x, y, width);
  }
  ctx.fillStyle = storm ? "#243442" : "#b0c5a6";
  ctx.fillRect(0, 0, c.width, c.height);
  box(22, 22, 956, 676, 32, "#f8f0df", storm ? "#b18b46" : "#4e6c60");
  line(card.game, 60, 95, 880, 48, "#173e39", 900);
  line(card.title, 60, 165, 574, 36, "#884223", 750);
  ctx.fillStyle = "#aa876388";
  ctx.fillRect(60, 184, 560, 2);
  line(card.distanceLabel, 60, 230, 560, 28, "#243b35");
  if (storm) box(55, 254, 565, 113, 13, "#283c4d", "#cda258");
  line(card.distance + " m", 64, 339, 548, 82, scoreColors[card.tier] ?? scoreColors[0], 900);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(664, 135, 270, 270, 14);
  ctx.clip();
  ctx.drawImage(shot, 664, 135, 270, 270);
  ctx.restore();
  ctx.strokeStyle = "#647b6f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(664, 135, 270, 270, 14);
  ctx.stroke();
  line(card.viewLabel, 665, 439, 268, 21, "#52665c");
  // Thai/CJK and whitespace-free text wrap at grapheme boundaries, not UTF-16 units.
  const parts = typeof Intl.Segmenter === "function"
    ? [...new Intl.Segmenter(card.lang, {granularity: "word"}).segment(card.comment)].map(v => v.segment)
    : Array.from(card.comment);
  ctx.font = "600 27px system-ui, sans-serif";
  let row = "", y = 481;
  for (const p of parts) {
    if (row && ctx.measureText(row + p).width > 875) {
      line(row.trim(), 60, y, 875, 27, "#223b31", 600); y += 35; row = "";
    }
    row += p;
  }
  if (row) line(row.trim(), 60, y, 875, 27, "#223b31", 600);
  box(60, 582, 875, 74, 12, "#efe5d0", "#aa876388");
  line(card.record ? copy[card.lang][4] : card.bestLabel, 80, 629, 460, 29, card.record ? "#884223" : "#5a6c63", 750);
  const best = card.best + " m";
  ctx.textAlign = "right";
  line(best, 912, 630, 335, 34, "#173e39", 800);
  return new Promise((resolve, reject) => c.toBlob(blob => {
    if (blob?.size) resolve(blob); else reject(new Error("PNG encoding failed"));
  }, "image/png"));
}

type Controls = {
  share: HTMLButtonElement; options: HTMLDetailsElement; label: HTMLElement;
  save: HTMLButtonElement; intent: HTMLAnchorElement; status: HTMLElement;
};
export function createResultShare(ui: Controls) {
  let sequence = 0;
  let signature = "";
  let current: Card | null = null;
  let image: Blob | null = null;
  let file: File | null = null;
  let sharing = false;
  const filename = "tsunawataru-result.png";
  function clear() {
    ++sequence; signature = ""; current = null; image = null; file = null; sharing = false;
    ui.share.disabled = true; ui.save.disabled = true;
    ui.options.open = false; ui.intent.removeAttribute("href"); ui.status.hidden = true;
  }
  function prepare(card: Card) {
    const next = JSON.stringify(card);
    if (signature === next) return;
    clear();
    signature = next;
    current = card;
    const run = sequence;
    const [label, save, composer, error] = copy[card.lang];
    ui.label.textContent = label; ui.save.textContent = save; ui.intent.textContent = composer;
    ui.intent.href = card.intent;
    void renderResultImage(card).then(blob => {
      if (run !== sequence) return;
      image = blob;
      try {
        file = typeof File === "function" ? new File([blob], filename, { type: "image/png" }) : null;
      } catch {
        // Blob download remains available without native File support.
        file = null;
      }
      ui.share.disabled = false; ui.save.disabled = false;
    }).catch(() => {
      if (run !== sequence) return;
      signature = "";
      ui.status.textContent = error; ui.status.hidden = false;
      ui.share.disabled = false;
    });
  }
  function saveImage() {
    if (!image) return;
    const url = URL.createObjectURL(image);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  ui.save.onclick = saveImage;
  function showFallback() {
    ui.options.open = true;
    ui.label.focus({ preventScroll: true });
  }
  ui.share.onclick = () => {
    const card = current;
    if (!card || sharing) return;
    const openComposer = () => {
      try { window.open(card.intent, "_blank", "noopener,noreferrer"); } catch { /* Manual link stays available. */ }
    };
    const manual = () => {
      showFallback();
      try { saveImage(); } catch { /* Manual save can be retried. */ }
      openComposer();
    };
    if (!file) { manual(); return; }
    const text = new URL(card.intent).searchParams.get("text") ?? "";
    const data = { files: [file], text: text.endsWith("\n" + gameURL) ? text.slice(0, -gameURL.length - 1) : text, url: gameURL };
    let supported = false;
    try { supported = typeof navigator.share === "function" && navigator.canShare?.(data) === true; } catch { /* Use manual fallback. */ }
    if (!supported) { manual(); return; }
    sharing = true;
    const run = sequence;
    const settle = (error?: unknown) => {
      if (run !== sequence) return;
      sharing = false;
      if (error && (error as { name?: string }).name !== "AbortError") showFallback();
    };
    try { void Promise.resolve(navigator.share(data)).then(() => settle(), settle); } catch (error) { settle(error); }
  };
  clear();
  return { clear, prepare };
}
