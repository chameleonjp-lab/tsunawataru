import type { Lang } from "./i18n";

export const gameURL = "https://chameleonjp-lab.github.io/tsunawataru/";
const distanceFormats = new Map<Lang, Intl.NumberFormat>();
export function formatDistance(cm: number, lang: Lang) {
  let format = distanceFormats.get(lang);
  if (!format) {
    format = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    distanceFormats.set(lang, format);
  }
  return format.format(cm / 100);
}
export function panoramaAt(metres: number) {
  const position = (metres % 100) / 5;
  const current = Math.floor(position);
  const t = position - current;
  return { current, next: (current + 1) % 20, blend: t * t * (3 - 2 * t) };
}
export function resultAt(cm: number) {
  return {
    rank: Math.min(100, Math.floor(cm / 2000)),
    tier: Math.min(4, Math.floor(cm / 50000)),
    storm: cm > 200000,
  };
}

// Each group of ten travels through a new landscape. Both halves are localized.
type Words = [
  labels: string,
  ranks: string,
  places: string,
  title: string,
  start: string,
  peak: string,
  travelled: string,
];
const words: Record<Lang, Words> = {
  ja: [
    "設定|視点|背後|後ろ斜め上|閉じる|Xにシェア|詳細ランキング|その他のゲーム（カメレオンJPの実験場）|真上",
    "一輪乗り|旅人|先導者|曲芸師|渡り鳥|探検家|名手|守り手|達人|伝説",
    "朝露|若葉|渓谷|山風|夕映え|雲海|月夜|星空|雷鳴|天空",
    "{p}の{r}",
    "綱渡り見習い",
    "天空の綱渡り神",
    "{d}進んだ！",
  ],
  en: [
    "Settings|Camera|Rear|High rear angle|Close|Share on X|Detailed rankings|More games · ChameleonJP Lab|Directly overhead",
    "Rider|Traveller|Guide|Acrobat|Pathfinder|Explorer|Ace|Guardian|Master|Legend",
    "First Light|Green Leaves|the Valley|Mountain Winds|Sunset|the Clouds|Moonlight|the Stars|Thunder|the Sky",
    "{r} of {p}",
    "Rope Rookie",
    "Sovereign of the Skywire",
    "I rode {d}!",
  ],
  es: [
    "Ajustes|Cámara|Desde atrás|Desde arriba y atrás|Cerrar|Compartir en X|Clasificación detallada|Más juegos · Laboratorio de ChameleonJP|Desde arriba",
    "Ciclista|Viajante|Guía|Acróbata|Pionero|Explorador|As|Guardián|Maestro|Leyenda",
    "del Alba|del Bosque|del Valle|del Viento|del Ocaso|de las Nubes|de la Luna|de las Estrellas|del Trueno|del Cielo",
    "{r} {p}",
    "Aprendiz de la cuerda",
    "Leyenda del cable celeste",
    "¡Recorrí {d}!",
  ],
  "pt-BR": [
    "Configurações|Câmera|Por trás|Por trás e acima|Fechar|Compartilhar no X|Ranking detalhado|Outros jogos · Laboratório ChameleonJP|De cima",
    "Ciclista|Viajante|Guia|Acrobata|Pioneiro|Explorador|Ás|Guardião|Mestre|Lenda",
    "da Aurora|da Floresta|do Vale|do Vento|do Poente|das Nuvens|da Lua|das Estrelas|do Trovão|do Céu",
    "{r} {p}",
    "Aprendiz da corda",
    "Lenda do fio celeste",
    "Percorri {d}!",
  ],
  "zh-Hans": [
    "设置|视角|后方|后上方斜视|关闭|分享到X|详细排行榜|其他游戏 · 变色龙JP实验室|正上方",
    "车手|旅人|向导|杂技师|开拓者|探险家|高手|守护者|大师|传奇",
    "晨露|新绿|峡谷|山风|晚霞|云海|月夜|星空|雷鸣|天际",
    "{p}{r}",
    "走索学徒",
    "两千米天索之神",
    "我前进了{d}！",
  ],
  fr: [
    "Réglages|Vue|De dos|De dos en plongée|Fermer|Partager sur X|Classement détaillé|Autres jeux · Labo ChameleonJP|À la verticale",
    "Cycliste|Voyageur|Guide|Acrobate|Pionnier|Explorateur|As|Gardien|Maître|Légende",
    "de l’aube|des bois|du val|des vents|du couchant|des nuages|de la lune|des étoiles|du tonnerre|du ciel",
    "{r} {p}",
    "Apprenti du fil",
    "Légende du fil céleste",
    "J’ai parcouru {d} !",
  ],
  de: [
    "Einstellungen|Kamera|Von hinten|Schräg von oben hinten|Schließen|Auf X teilen|Rangliste im Detail|Weitere Spiele · ChameleonJP-Labor|Senkrecht von oben",
    "Fahrer|Reisender|Wegweiser|Akrobat|Pionier|Entdecker|Könner|Hüter|Meister|Legende",
    "der Morgenröte|des Waldes|des Tals|der Bergwinde|des Abendrots|der Wolken|des Mondlichts|der Sterne|des Donners|des Himmels",
    "{r} {p}",
    "Seilanfänger",
    "Legende des Himmelsseils",
    "Ich bin {d} gefahren!",
  ],
  ko: [
    "설정|시점|뒤에서|뒤쪽 사선 위에서|닫기|X에 공유|상세 순위|다른 게임 · 카멜레온JP 실험실|바로 위",
    "외발자전거꾼|여행자|길잡이|곡예사|개척자|탐험가|명수|수호자|달인|전설",
    "이슬|새잎|협곡|산바람|노을|구름바다|달밤|별하늘|천둥|창공",
    "{p}의 {r}",
    "줄타기 견습생",
    "하늘 줄타기의 신",
    "{d} 전진했어요!",
  ],
  ru: [
    "Настройки|Камера|Сзади|Сзади и сверху|Закрыть|Поделиться в X|Подробный рейтинг|Другие игры · Лаборатория ChameleonJP|Строго сверху",
    "Ездок|Странник|Проводник|Акробат|Следопыт|Исследователь|Ас|Хранитель|Мастер|Легенда",
    "рассвета|леса|долины|ветров|заката|облаков|луны|звёзд|грома|небес",
    "{r} {p}",
    "Начинающий канатоходец",
    "Легенда небесного каната",
    "Моя дистанция — {d}!",
  ],
  it: [
    "Impostazioni|Visuale|Da dietro|Da dietro e dall’alto|Chiudi|Condividi su X|Classifica dettagliata|Altri giochi · Laboratorio ChameleonJP|Dall’alto",
    "Ciclista|Viaggiatore|Guida|Acrobata|Pioniere|Esploratore|Asso|Custode|Maestro|Leggenda",
    "dell’alba|del bosco|della valle|del vento|del tramonto|delle nuvole|della luna|delle stelle|del tuono|del cielo",
    "{r} {p}",
    "Apprendista della fune",
    "Leggenda del filo celeste",
    "Ho percorso {d}!",
  ],
  "zh-Hant": [
    "設定|視角|後方|後上方斜視|關閉|分享到X|詳細排行榜|其他遊戲 · 變色龍JP實驗室|正上方",
    "車手|旅人|嚮導|雜技師|開拓者|探險家|高手|守護者|大師|傳奇",
    "晨露|新綠|峽谷|山風|晚霞|雲海|月夜|星空|雷鳴|天際",
    "{p}{r}",
    "走索學徒",
    "兩千米天索之神",
    "我前進了{d}！",
  ],
  id: [
    "Pengaturan|Kamera|Dari belakang|Serong dari atas belakang|Tutup|Bagikan di X|Peringkat lengkap|Game lainnya · Lab ChameleonJP|Tepat dari atas",
    "Pengayuh|Pengelana|Pemandu|Akrobat|Perintis|Penjelajah|Jagoan|Penjaga|Maestro|Legenda",
    "Fajar|Hutan|Lembah|Angin|Senja|Awan|Bulan|Bintang|Guntur|Langit",
    "{r} {p}",
    "Pemula di atas tali",
    "Legenda tali langit",
    "Aku menempuh {d}!",
  ],
  tr: [
    "Ayarlar|Kamera|Arkadan|Arkadan ve yukarıdan|Kapat|X’te paylaş|Ayrıntılı sıralama|Diğer oyunlar · ChameleonJP Laboratuvarı|Tam tepeden",
    "Bisikletçisi|Gezgini|Rehberi|Akrobatı|Öncüsü|Kâşifi|Ustası|Koruyucusu|Üstadı|Efsanesi",
    "Şafak|Orman|Vadi|Rüzgâr|Gün Batımı|Bulut|Ay|Yıldız|Gök Gürültüsü|Gökyüzü",
    "{p} {r}",
    "İp cambazı çırağı",
    "Gökyüzü ipinin efsanesi",
    "{d} ilerledim!",
  ],
  vi: [
    "Cài đặt|Góc nhìn|Từ phía sau|Chéo từ trên xuống phía sau|Đóng|Chia sẻ lên X|Bảng xếp hạng chi tiết|Trò chơi khác · Phòng thí nghiệm ChameleonJP|Thẳng từ trên xuống",
    "Tay lái|Lữ khách|Người dẫn đường|Nghệ sĩ xiếc|Người mở đường|Nhà thám hiểm|Cao thủ|Người bảo vệ|Bậc thầy|Huyền thoại",
    "bình minh|rừng xanh|thung lũng|gió núi|hoàng hôn|biển mây|ánh trăng|trời sao|sấm|bầu trời",
    "{r} {p}",
    "Người mới đi dây",
    "Huyền thoại dây trời",
    "Tôi đã đi được {d}!",
  ],
  th: [
    "การตั้งค่า|มุมกล้อง|ด้านหลัง|มุมสูงเฉียงจากด้านหลัง|ปิด|แชร์ไปยัง X|อันดับโดยละเอียด|เกมอื่น ๆ · ห้องทดลอง ChameleonJP|จากด้านบนตรง ๆ",
    "นักปั่น|นักเดินทาง|ผู้นำทาง|นักกายกรรม|ผู้บุกเบิก|นักสำรวจ|มือหนึ่ง|ผู้พิทักษ์|ปรมาจารย์|ตำนาน",
    "รุ่งอรุณ|ป่าเขียว|หุบเขา|ลมภูเขา|อาทิตย์อัสดง|ทะเลเมฆ|แสงจันทร์|หมู่ดาว|สายฟ้า|ท้องฟ้า",
    "{r}แห่ง{p}",
    "มือใหม่บนเส้นเชือก",
    "ตำนานแห่งเส้นเชือกบนฟ้า",
    "ฉันไปได้ {d}!",
  ],
};

export function labels(lang: Lang) {
  return words[lang][0].split("|");
}
export function earnedTitle(cm: number, lang: Lang) {
  const rank = resultAt(cm).rank;
  const [, ranks, places, template, start, peak] = words[lang];
  if (rank === 0) return start;
  if (rank === 100) return peak;
  return template
    .replace("{r}", ranks.split("|")[(rank - 1) % 10])
    .replace("{p}", places.split("|")[Math.floor((rank - 1) / 10)]);
}
export function shareURL(lang: Lang, gameName: string, cm?: number) {
  const lines =
    cm === undefined
      ? [gameName]
      : [
          earnedTitle(cm, lang),
          words[lang][6].replace(
            "{d}",
            formatDistance(cm, lang) + (lang === "ja" ? "m" : " m"),
          ),
        ];
  const intent = new URL("https://twitter.com/intent/tweet");
  intent.searchParams.set(
    "text",
    [...lines, "#ツナワタル", gameURL].join("\n"),
  );
  return intent.href;
}
