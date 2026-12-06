import { useState } from 'react';
import { Info, X } from 'lucide-react';

export const ONBOARDING_KEY = 'sof-onboarding-dismissed-v1';

function initiallyDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ONBOARDING_KEY) === '1';
  } catch {
    return false;
  }
}

/** Short first-visit explainer; dismissible and remembered locally. */
export function OnboardingBanner() {
  const [dismissed, setDismissed] = useState(initiallyDismissed);
  if (dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      /* best-effort */
    }
  };

  return (
    <section className="tool-card onboarding-banner" aria-label="How to read this terminal">
      <div className="tool-head">
        <h3><Info size={15} /> Baru di sini? Baca 20 detik</h3>
        <button type="button" className="icon-btn" aria-label="Dismiss introduction" onClick={dismiss}>
          <X size={14} />
        </button>
      </div>
      <p className="tool-muted">
        Feed utama membandingkan posisi trader perps <strong>Phoenix</strong> dengan probabilitas
        prediction market <strong>Jupiter</strong>. Skor strength/risk adalah formula deterministik
        untuk menyaring peluang — <strong>bukan prediksi pasti dan bukan saran finansial</strong>.
        Klik pasar untuk melihat alasan skor, orderbook, dan risiko. Sumber tambahan
        (Velocity, Raydium, Meteora, DexScreener) bisa dicari/disimpan/diekspor di panel
        “More Solana markets”, tetapi sengaja <strong>tidak diberi skor utama</strong> karena
        satuan dan mekanik pasarnya berbeda. Aplikasi ini read-only: tanpa wallet, tanpa eksekusi.
      </p>
      <button type="button" className="seg-btn" onClick={dismiss}>Mengerti, tutup</button>
    </section>
  );
}
