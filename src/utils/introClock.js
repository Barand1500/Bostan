// Açılış animasyonunun (components/Intro.jsx) ne zaman biteceğini tutar.
// Giriş ekranındaki otomatik geçişler, ilk bilgi açılışın altında kaybolmasın diye bu kadar gecikir.
let endsAt = 0;

export const markIntroEnd = (msFromNow) => { endsAt = Date.now() + msFromNow; };
export const introTimeLeft = () => Math.max(0, endsAt - Date.now());
