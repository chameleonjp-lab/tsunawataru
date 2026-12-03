import type { Lang } from "./i18n";

// Instruction, blackout, approaching best, new best, interjections and short panic lines.
type RideWords = readonly [string, string, string, string, string, string];
export const rideWords: Record<Lang, RideWords> = {
  ja: ["点は体が傾いた方向。反対側の明るい所を押して！", "不安で周りが見えない！", "もうすぐ自己ベスト！", "自己ベスト更新！", "", ""],
  en: ["The dot shows your lean. Press the bright area on the opposite side!", "I'm so scared I can't see around me!", "Almost at your best!", "New personal best!", "Whoa!|Yikes!|Oh no!|Eek!|Wait!", "I'm slipping!|My knees are shaking!|Hold steady!|Don't look down!|Which way?!|I can't pedal!|Too far!|Stay on the rope!|Breathe!|I can still save this!"],
  es: ["El punto indica tu inclinación. ¡Pulsa la zona clara del lado opuesto!", "¡Con el miedo no veo nada a mi alrededor!", "¡Ya casi llegas a tu récord!", "¡Nuevo récord personal!", "¡Ay!|¡Huy!|¡Oh, no!|¡Socorro!|¡Espera!", "¡Me resbalo!|¡Me tiemblan las rodillas!|¡Firme!|¡No mires abajo!|¿Hacia dónde?|¡No puedo pedalear!|¡Me pasé!|¡Aguanta en la cuerda!|¡Respira!|¡Aún puedo salvarme!"],
  "pt-BR": ["O ponto mostra sua inclinação. Aperte a área clara do lado oposto!", "Estou com tanto medo que não vejo nada ao redor!", "Falta pouco para o seu recorde!", "Novo recorde pessoal!", "Ai!|Eita!|Ah, não!|Socorro!|Espera!", "Estou escorregando!|Meus joelhos tremem!|Fica firme!|Não olha pra baixo!|Pra que lado?!|Não consigo pedalar!|Passei do ponto!|Segura na corda!|Respira!|Ainda dá pra voltar!"],
  "zh-Hans": ["圆点表示身体倾斜的方向。请按另一侧的亮处！", "我怕得看不清周围了！", "快到个人最佳了！", "刷新个人最佳！", "啊！|糟了！|哎呀！|救命！|等等！", "要滑下去了！|腿在发抖！|稳住！|别往下看！|该往哪边？|踩不动了！|用力过头了！|千万别掉！|深呼吸！|还能救回来！"],
  "zh-Hant": ["圓點表示身體傾斜的方向。請按另一側的亮處！", "我怕得看不清周圍了！", "快到個人最佳了！", "刷新個人最佳！", "啊！|糟了！|哎呀！|救命！|等等！", "要滑下去了！|腿在發抖！|穩住！|別往下看！|該往哪邊？|踩不動了！|用力過頭了！|千萬別掉！|深呼吸！|還能救回來！"],
  fr: ["Le point indique de quel côté tu penches. Appuie dans la zone claire du côté opposé !", "J’ai si peur que je ne vois plus rien autour de moi !", "Ton record est tout proche !", "Nouveau record personnel !", "Oh là !|Aïe !|Oh non !|Au secours !|Attends !", "Je glisse !|Mes jambes tremblent !|Tiens bon !|Ne regarde pas en bas !|De quel côté ?|Impossible de pédaler !|Trop loin !|Reste sur le fil !|Respire !|Je peux me rattraper !"],
  de: ["Der Punkt zeigt, wohin du kippst. Drücke auf die helle Fläche gegenüber!", "Vor Angst sehe ich nichts mehr um mich herum!", "Fast am persönlichen Rekord!", "Neuer persönlicher Rekord!", "Huch!|Auweia!|Oh nein!|Hilfe!|Warte!", "Ich rutsche!|Meine Knie zittern!|Ruhig bleiben!|Bloß nicht runtersehen!|Auf welche Seite?!|Ich kann nicht treten!|Das war zu weit!|Bleib auf dem Seil!|Atmen!|Ich fange mich noch!"],
  ko: ["점은 몸이 기운 방향이에요. 반대편의 밝은 곳을 누르세요!", "불안해서 주변이 안 보여!", "최고 기록이 코앞이에요!", "개인 최고 기록!", "앗!|으악!|이런!|살려 줘!|잠깐!", "미끄러져!|다리가 떨려!|중심 잡아!|아래 보지 마!|어느 쪽이지?!|페달이 안 돌아가!|너무 기울었어!|줄에서 버텨!|숨을 쉬자!|아직 버틸 수 있어!"],
  ru: ["Точка показывает наклон тела. Нажми на светлую область с противоположной стороны!", "Мне так страшно, что ничего вокруг не видно!", "Личный рекорд уже близко!", "Новый личный рекорд!", "Ой!|Ай!|О нет!|Помогите!|Стой!", "Я скольжу!|Колени дрожат!|Держись!|Только не смотри вниз!|В какую сторону?!|Не могу крутить педали!|Слишком сильно!|Не сорвись!|Дыши!|Ещё можно выровняться!"],
  it: ["Il punto indica da che parte ti inclini. Premi la zona chiara sul lato opposto!", "Ho così paura che non vedo più nulla intorno!", "Sei quasi al tuo record!", "Nuovo record personale!", "Ah!|Accidenti!|Oh no!|Aiuto!|Aspetta!", "Sto scivolando!|Mi tremano le gambe!|Tieni duro!|Non guardare giù!|Da che parte?!|Non riesco a pedalare!|Troppo forte!|Resta sulla fune!|Respira!|Posso ancora riprendermi!"],
  id: ["Titik menunjukkan arah tubuhmu miring. Tekan area terang di sisi sebaliknya!", "Aku begitu takut sampai tak bisa melihat sekeliling!", "Hampir mencapai rekor pribadi!", "Rekor pribadi baru!", "Wah!|Aduh!|Gawat!|Tolong!|Tunggu!", "Aku tergelincir!|Lututku gemetar!|Tetap tenang!|Jangan lihat ke bawah!|Ke arah mana?!|Aku tak bisa mengayuh!|Terlalu jauh!|Bertahan di tali!|Tarik napas!|Masih bisa seimbang!"],
  tr: ["Nokta eğildiğin yönü gösterir. Karşı taraftaki aydınlık alana bas!", "Korkudan etrafımı göremiyorum!", "Rekoruna çok az kaldı!", "Yeni kişisel rekor!", "Eyvah!|Ah!|Olamaz!|İmdat!|Dur!", "Kayıyorum!|Dizlerim titriyor!|Dengede kal!|Aşağı bakma!|Hangi tarafa?!|Pedal çeviremiyorum!|Çok fazla!|İpte kal!|Nefes al!|Hâlâ toparlayabilirim!"],
  vi: ["Chấm tròn chỉ hướng người nghiêng. Hãy nhấn vào vùng sáng phía đối diện!", "Sợ quá, mình chẳng thấy gì xung quanh!", "Sắp chạm kỷ lục cá nhân!", "Kỷ lục cá nhân mới!", "Ối!|Á!|Ôi không!|Cứu với!|Khoan đã!", "Mình đang trượt!|Đầu gối run quá!|Giữ thăng bằng!|Đừng nhìn xuống!|Bên nào đây?!|Không đạp nổi!|Quá đà rồi!|Cố bám trụ!|Hít thở nào!|Vẫn còn kịp!"],
  th: ["จุดบอกทิศที่ตัวเอียง กดบริเวณสว่างฝั่งตรงข้าม!", "กลัวจนมองไม่เห็นอะไรรอบตัวเลย!", "ใกล้ถึงสถิติส่วนตัวแล้ว!", "สถิติส่วนตัวใหม่!", "ว้าย!|โอ๊ย!|แย่แล้ว!|ช่วยด้วย!|เดี๋ยว!", "กำลังลื่น!|เข่าสั่นไปหมด!|ทรงตัวไว้!|อย่ามองลงไป!|ไปทางไหนดี?!|ถีบไม่ไหวแล้ว!|แรงเกินไป!|อย่าตกเชือกนะ!|หายใจลึก ๆ!|ยังทันอยู่!"],
};

const japanesePanic = [
  "わっ、足が止まった！", "うそ、ここで止まるの？", "手が震える！", "膝、言うこと聞いて！", "あっ、そっちじゃない！",
  "下を見ちゃった……", "お願い、揺れないで！", "うわわ、戻って！", "まだ降りたくない！", "足がすくむよ！",
  "おっとっと！", "今のうちに戻さなきゃ！", "息を吸って……！", "肩に力が入る！", "落ち着け、自分！",
  "ひゃっ、滑った？", "どっちに押せばいい？", "待って、待って！", "腕がつりそう！", "ここ、高すぎる！",
  "ああ、ペダルが……", "誰か支えて！", "揺れが止まらない！", "こわい、こわい！", "もう少しだけ耐えて！",
  "タイヤ、そこにいて！", "うわっ、傾いた！", "動け、僕の足！", "心臓がうるさい！", "ふらふらする！",
  "ひいっ！", "綱から目を離すな！", "足元が頼りない！", "焦るな、焦るな！", "まだ間に合うよね？",
  "こっちに戻れー！", "あぶなっ！", "やだ、手に汗が！", "ここで落ちたくない！", "景色を見てる余裕がない！",
  "体が持っていかれる！", "そっと、そーっと！", "今、揺れたよね？", "あっ、息止めてた！", "助けてぇ！",
  "このままじゃまずい！", "両腕、踏ん張れ！", "もうひと押し……！", "まっすぐってどっち？", "頼む、立て直せ！",
];

export function panicLines(lang: Lang): string[] {
  if (lang === "ja") return japanesePanic;
  const [, , , , calls, lines] = rideWords[lang];
  return calls.split("|").flatMap(call => lines.split("|").map(line => call + " " + line));
}
