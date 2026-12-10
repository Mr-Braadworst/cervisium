import { GuinnessLeaderboardEntry, GuinnessSplitAttempt } from '../types';
import { buildServerAuthHeaders } from './storage';

const GUINNESS_SPLITS_STORAGE_PREFIX = 'cervisium_guinness_splits_v1_';

export interface SplitScoreResult {
  score: number;
  offsetMm: number;
  direction: 'perfect' | 'too_high' | 'too_low';
  verdict: string;
  sublabel: string;
  tier: 'legendary' | 'master' | 'sharp' | 'decent' | 'practice';
}

export function calculateSplitScore(
  gLineY: number,
  liquidLineY: number,
  gHeightPct: number
): SplitScoreResult {
  const safeGHeight = Math.max(4, Math.min(40, gHeightPct || 12));
  // Positief = bierlijn zit boven het midden van de G (te voorzichtig / te weinig gedronken)
  // Negatief = bierlijn zit onder het midden van de G (te dorstig / te veel gedronken)
  const diffPct = gLineY - liquidLineY;
  const absDiff = Math.abs(diffPct);
  const normalizedDiff = absDiff / safeGHeight;
  const offsetMm = Number(((diffPct / safeGHeight) * 14).toFixed(1));

  let score: number;
  if (normalizedDiff <= 0.025) {
    score = 100;
  } else {
    const raw = 100 - Math.pow(normalizedDiff / 1.45, 1.12) * 100;
    score = Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
  }

  const direction: 'perfect' | 'too_high' | 'too_low' =
    Math.abs(offsetMm) <= 0.6 ? 'perfect' : offsetMm > 0 ? 'too_high' : 'too_low';

  let verdict: string;
  let sublabel: string;
  let tier: SplitScoreResult['tier'];

  if (score >= 97) {
    tier = 'legendary';
    verdict = 'Legendarische Split! Pure perfectie.';
    sublabel = 'Kaarsrecht door het hart van de G — kroegrecord-waardig.';
  } else if (score >= 90) {
    tier = 'master';
    verdict = 'Master of the G! Meesterlijke slok.';
    sublabel = 'Strak gesplitst — hier kijken ze in Dublin trots naar.';
  } else if (score >= 78) {
    tier = 'sharp';
    verdict = 'Strakke Split! Net naast de roos.';
    sublabel =
      direction === 'too_high'
        ? 'Nog één nipje erbij en je zat er dwars doorheen.'
        : 'Net iets te gulzig, maar nog steeds binnen de G.';
  } else if (score >= 60) {
    tier = 'decent';
    verdict = 'Aardige poging, bijna door de G.';
    sublabel =
      direction === 'too_high'
        ? 'Iets te voorzichtig begonnen met de eerste slok.'
        : 'Net iets te enthousiast — het schuim zat al onder de G.';
  } else {
    tier = 'practice';
    verdict = 'Oefening baart kunst — bestel er nog maar één!';
    sublabel =
      direction === 'too_high'
        ? 'Durf die eerste slok iets groter te nemen.'
        : 'Dorstige slok! Volgende keer iets eerder stoppen.';
  }

  return {
    score,
    offsetMm,
    direction,
    verdict,
    sublabel,
    tier,
  };
}

export function compressSplitPhoto(file: File, maxDimension = 920): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Kon foto niet inlezen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Ongeldig fotobestand.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas niet ondersteund.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          resolve(dataUrl);
        } catch {
          reject(new Error('Kon foto niet comprimeren.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Analyseert de verticale helderheidsovergang in het midden van het glas
 * om automatisch de grens tussen het lichte schuim en het diepzwarte bier te vinden.
 */
export function detectBeerFoamBoundaryY(
  imageDataUrl: string
): Promise<{ detectedY: number; confidence: 'high' | 'medium' | 'low' }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => resolve({ detectedY: 47, confidence: 'low' });
    img.onload = () => {
      try {
        const sampleW = 160;
        const sampleH = Math.max(120, Math.round((img.height / Math.max(1, img.width)) * sampleW));
        const canvas = document.createElement('canvas');
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ detectedY: 47, confidence: 'low' });
          return;
        }
        ctx.drawImage(img, 0, 0, sampleW, sampleH);
        const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

        // Scan het centrale deel van het glas (x: 34% - 66%)
        const xStart = Math.floor(sampleW * 0.34);
        const xEnd = Math.ceil(sampleW * 0.66);
        const rowLuma = new Float32Array(sampleH);

        for (let y = 0; y < sampleH; y++) {
          let sum = 0;
          let count = 0;
          for (let x = xStart; x < xEnd; x++) {
            const idx = (y * sampleW + x) * 4;
            const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            sum += luma;
            count++;
          }
          rowLuma[y] = count > 0 ? sum / count : 0;
        }

        // Zoek de sterkste overgang van licht schuim (boven) naar donker stout-bier (onder)
        const minRow = Math.floor(sampleH * 0.16);
        const maxRow = Math.floor(sampleH * 0.84);
        const windowSize = Math.max(3, Math.round(sampleH * 0.03));

        let bestRow = Math.round(sampleH * 0.47);
        let bestScore = 0;

        for (let y = minRow; y <= maxRow; y++) {
          let aboveSum = 0;
          let belowSum = 0;
          for (let k = 1; k <= windowSize; k++) {
            aboveSum += rowLuma[Math.max(0, y - k)];
            belowSum += rowLuma[Math.min(sampleH - 1, y + k)];
          }
          const aboveAvg = aboveSum / windowSize;
          const belowAvg = belowSum / windowSize;
          const drop = aboveAvg - belowAvg;

          // Guinness-kenmerk: lichte crème schuimkraag bovenop zeer donkere stout
          if (drop > 20 && belowAvg < 95) {
            const darknessBonus = belowAvg < 55 ? 1.35 : 1.05;
            const brightnessBonus = aboveAvg > 125 ? 1.2 : 1.0;
            // Lichte voorkeur voor de typische hoogte van een pint (25% - 70%)
            const pct = y / sampleH;
            const posBonus = pct >= 0.22 && pct <= 0.72 ? 1.15 : 0.85;
            const edgeScore = drop * darknessBonus * brightnessBonus * posBonus;
            if (edgeScore > bestScore) {
              bestScore = edgeScore;
              bestRow = y;
            }
          }
        }

        const detectedY = Number(
          Math.max(15, Math.min(85, (bestRow / sampleH) * 100)).toFixed(1)
        );
        const confidence: 'high' | 'medium' | 'low' =
          bestScore >= 115 ? 'high' : bestScore >= 60 ? 'medium' : 'low';

        resolve({ detectedY: confidence === 'low' ? 47 : detectedY, confidence });
      } catch {
        resolve({ detectedY: 47, confidence: 'low' });
      }
    };
    img.src = imageDataUrl;
  });
}

export function loadGuinnessSplitsForUser(userId: string): GuinnessSplitAttempt[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${GUINNESS_SPLITS_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is GuinnessSplitAttempt => Boolean(item && typeof item === 'object' && item.id))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export function saveGuinnessSplitsForUser(
  userId: string,
  splits: GuinnessSplitAttempt[]
): void {
  if (!userId) return;
  const key = `${GUINNESS_SPLITS_STORAGE_PREFIX}${userId}`;
  try {
    localStorage.setItem(key, JSON.stringify(splits));
  } catch {
    // Als localStorage bijna vol zit: bewaar de nieuwste 12 foto's en houd oudere als lichtgewicht records
    try {
      const trimmed = splits.map((item, idx) =>
        idx >= 12 && item.photoUrl?.startsWith('data:')
          ? { ...item, photoUrl: undefined }
          : item
      );
      localStorage.setItem(key, JSON.stringify(trimmed));
    } catch {
      // Negeer als opslag volledig vol is; de server slaat alles op
    }
  }
}

export async function syncGuinnessSplitsToServer(
  splits: GuinnessSplitAttempt[]
): Promise<boolean> {
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch('/api/me/records', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ guinnessSplits: splits }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteGuinnessSplitFromServer(splitId: string): Promise<boolean> {
  try {
    const headers = await buildServerAuthHeaders(false);
    const res = await fetch(
      `/api/me/records/guinnessSplits/${encodeURIComponent(splitId)}`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchGuinnessLeaderboard(): Promise<GuinnessLeaderboardEntry[]> {
  try {
    const headers = await buildServerAuthHeaders(false);
    const res = await fetch('/api/guinness-splits/leaderboard', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { leaderboard?: GuinnessLeaderboardEntry[] };
    return Array.isArray(data.leaderboard) ? data.leaderboard : [];
  } catch {
    return [];
  }
}
