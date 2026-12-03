import { languages, type Lang } from "./i18n";

const publicationURL =
  "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/games?game_slug=eq.tsunawataru&is_active=eq.true&select=game_slug";
const publishableKey = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
const unpublished: Record<Lang, string> = {
  ja: "このランキングは、実験場ではまだ公開されていません。",
  en: "These rankings are not yet published in the Lab.",
  es: "Esta clasificación aún no está publicada en el laboratorio.",
  "pt-BR": "Este ranking ainda não foi publicado no laboratório.",
  "zh-Hans": "实验室尚未公开此排行榜。",
  fr: "Ce classement n’est pas encore publié dans le labo.",
  de: "Diese Rangliste ist im Labor noch nicht veröffentlicht.",
  ko: "이 순위표는 아직 실험실에 공개되지 않았습니다.",
  ru: "Этот рейтинг пока не опубликован в лаборатории.",
  it: "Questa classifica non è ancora pubblicata nel laboratorio.",
  "zh-Hant": "實驗室尚未公開此排行榜。",
  id: "Peringkat ini belum dipublikasikan di lab.",
  tr: "Bu sıralama henüz laboratuvarda yayımlanmadı.",
  vi: "Bảng xếp hạng này chưa được công bố trong phòng thí nghiệm.",
  th: "ยังไม่ได้เผยแพร่อันดับนี้ในห้องทดลอง",
};
export function installRanking(
  button: HTMLElement,
  dialog: HTMLDialogElement,
  status: HTMLElement,
  link: HTMLAnchorElement,
  language: () => Lang,
) {
  let active: AbortController | undefined;
  dialog.addEventListener("close", () => {
    active?.abort();
    active = undefined;
  });
  async function check() {
    active?.abort();
    const attempt = new AbortController();
    active = attempt;
    const lang = language();
    link.hidden = true;
    status.hidden = false;
    status.textContent = languages[lang][8];
    const timer = window.setTimeout(() => attempt.abort(), 15000);
    try {
      const response = await fetch(publicationURL, {
        headers: { apikey: publishableKey },
        cache: "no-store",
        credentials: "omit",
        signal: attempt.signal,
      });
      if (!response.ok) throw new Error("Ranking status unavailable");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Invalid ranking status");
      if (!dialog.open || active !== attempt) return;
      const published = rows.some((row) => row?.game_slug === "tsunawataru");
      status.textContent = published ? "" : unpublished[lang];
      status.hidden = published;
      link.hidden = !published;
    } catch {
      if (dialog.open && active === attempt) {
        status.textContent = "";
        const retry = document.createElement("button");
        retry.className = "action";
        retry.textContent = languages[lang][9];
        retry.onclick = check;
        status.append(retry);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  button.onclick = () => {
    dialog.showModal();
    void check();
  };
}
