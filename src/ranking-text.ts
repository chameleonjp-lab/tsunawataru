import type { Lang } from "./i18n";

// Placeholder, publication notice, sending, saved, failure, retry.
export const rankingText: Record<Lang, readonly string[]> = {
  ja: ["名前(任意)", "入力した名前と記録はランキングに載ります。", "記録を送信中…", "ランキングに登録しました", "記録を送信できませんでした", "再試行"],
  en: ["Name (optional)", "Your name and score will appear in the rankings.", "Sending score…", "Score recorded", "Could not send score", "Retry"],
  es: ["Nombre (opcional)", "Tu nombre y tu marca aparecerán en la clasificación.", "Enviando marca…", "Marca registrada", "No se pudo enviar la marca", "Reintentar"],
  "pt-BR": ["Nome (opcional)", "Seu nome e sua marca aparecerão no ranking.", "Enviando marca…", "Marca registrada", "Falha ao enviar a marca", "Tentar novamente"],
  "zh-Hans": ["名字（选填）", "填写的名字和成绩会显示在排行榜上。", "正在提交成绩…", "成绩已登记", "成绩提交失败", "重试"],
  fr: ["Nom (facultatif)", "Votre nom et votre score apparaîtront au classement.", "Envoi du score…", "Score enregistré", "Échec de l’envoi", "Réessayer"],
  de: ["Name (optional)", "Dein Name und dein Ergebnis erscheinen in der Rangliste.", "Ergebnis wird gesendet…", "Ergebnis gespeichert", "Senden fehlgeschlagen", "Erneut versuchen"],
  ko: ["이름(선택)", "입력한 이름과 기록이 순위에 표시됩니다.", "기록 전송 중…", "기록을 등록했습니다", "기록을 전송하지 못했습니다", "다시 시도"],
  ru: ["Имя (необязательно)", "Ваше имя и результат появятся в рейтинге.", "Отправка результата…", "Результат записан", "Не удалось отправить результат", "Повторить"],
  it: ["Nome (facoltativo)", "Il nome e il risultato appariranno in classifica.", "Invio in corso…", "Risultato registrato", "Invio non riuscito", "Riprova"],
  "zh-Hant": ["名字（選填）", "填寫的名字和成績會顯示在排行榜上。", "正在提交成績…", "成績已登錄", "成績提交失敗", "重試"],
  id: ["Nama (opsional)", "Nama dan hasilmu akan muncul di peringkat.", "Mengirim hasil…", "Hasil tercatat", "Gagal mengirim hasil", "Coba lagi"],
  tr: ["Ad (isteğe bağlı)", "Adınız ve skorunuz sıralamada görünür.", "Skor gönderiliyor…", "Skor kaydedildi", "Skor gönderilemedi", "Tekrar dene"],
  vi: ["Tên (không bắt buộc)", "Tên và kết quả của bạn sẽ xuất hiện trên bảng xếp hạng.", "Đang gửi kết quả…", "Đã ghi nhận kết quả", "Không gửi được kết quả", "Thử lại"],
  th: ["ชื่อ (ไม่บังคับ)", "ชื่อและสถิติของคุณจะปรากฏในการจัดอันดับ", "กำลังส่งสถิติ…", "บันทึกสถิติแล้ว", "ส่งสถิติไม่สำเร็จ", "ลองอีกครั้ง"],
};
