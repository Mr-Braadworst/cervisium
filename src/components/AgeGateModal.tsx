import React, { useState } from 'react';
import { Beer, ShieldCheck, AlertTriangle } from 'lucide-react';
import { LegalTab } from './LegalPrivacyModal';

export const NIX18_STORAGE_KEY = 'cervisium_nix18_verified';

export function isAgeVerified(): boolean {
  try {
    return localStorage.getItem(NIX18_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface AgeGateModalProps {
  isOpen: boolean;
  onConfirmAdult: () => void;
  onOpenLegal: (tab: LegalTab) => void;
}

export const AgeGateModal: React.FC<AgeGateModalProps> = ({
  isOpen,
  onConfirmAdult,
  onOpenLegal,
}) => {
  const [underAgeSelected, setUnderAgeSelected] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = () => {
    try {
      localStorage.setItem(NIX18_STORAGE_KEY, 'true');
    } catch {
      // ignore storage quota
    }
    onConfirmAdult();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-zinc-950/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
    >
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-700/90 rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-6 sm:p-7 space-y-5">
          {/* Header badge */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-zinc-950 flex items-center justify-center shadow-lg shadow-amber-500/20">
                <Beer className="w-5 h-5" />
              </div>
              <div>
                <span
                  translate="no"
                  data-no-translate="true"
                  className="notranslate text-base font-black text-zinc-100 block leading-tight"
                >
                  Cervisium
                </span>
                <span className="text-[11px] font-mono text-zinc-400">
                  Persoonlijk bierlogboek
                </span>
              </div>
            </div>

            <span className="px-3 py-1 rounded-xl bg-zinc-950 border border-amber-500/40 text-amber-400 font-black text-xs tracking-wider">
              NIX18
            </span>
          </div>

          {!underAgeSelected ? (
            <>
              <div className="space-y-2">
                <h2
                  id="age-gate-title"
                  className="text-xl sm:text-2xl font-extrabold text-zinc-100 leading-tight"
                >
                  Ben je 18 jaar of ouder?
                </h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Cervisium gaat over speciaalbier en kroegentochten. Volgens de Nederlandse
                  Alcoholwet (NIX18) is deze app uitsluitend bedoeld voor bezoekers van{' '}
                  <strong className="text-zinc-100">18 jaar en ouder</strong>.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-sm transition-colors cursor-pointer shadow-lg shadow-amber-500/15"
                >
                  Ja, ik ben 18 jaar of ouder
                </button>
                <button
                  type="button"
                  onClick={() => setUnderAgeSelected(true)}
                  className="w-full py-3 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Nee, ik ben jonger dan 18 jaar
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-rose-100 leading-relaxed">
                  <strong className="block text-sm text-rose-300">
                    Geen 18, geen alcohol (NIX18)
                  </strong>
                  <p>
                    Je moet minimaal 18 jaar oud zijn om Cervisium te gebruiken. We zien je graag
                    terug zodra je 18 bent!
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setUnderAgeSelected(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs transition-colors cursor-pointer"
              >
                Per ongeluk geklikt? Ga terug
              </button>
            </div>
          )}

          {/* Transparante AVG & Cookie melding */}
          <div className="pt-4 border-t border-zinc-800 space-y-2">
            <div className="flex items-start gap-2 text-[11px] text-zinc-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Wij gebruiken alleen strikt noodzakelijke functionele cookies/opslag (geen
                tracking- of advertentiecookies). Geniet, maar drink met mate.
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="text-amber-400 hover:underline font-semibold cursor-pointer"
              >
                Privacyverklaring (AVG)
              </button>
              <span className="text-zinc-600">·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('cookies')}
                className="text-amber-400 hover:underline font-semibold cursor-pointer"
              >
                Cookies
              </button>
              <span className="text-zinc-600">·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="text-amber-400 hover:underline font-semibold cursor-pointer"
              >
                NIX18 &amp; Voorwaarden
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
