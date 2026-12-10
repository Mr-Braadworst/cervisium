import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  Camera,
  Upload,
  Trophy,
  History,
  RotateCcw,
  Check,
  Trash2,
  MapPin,
  ChevronUp,
  ChevronDown,
  Wand2,
  X,
  Plus,
  Users,
  Eye,
  EyeOff,
  Award,
  RefreshCw,
} from 'lucide-react';
import {
  FriendUser,
  GuinnessLeaderboardEntry,
  GuinnessSplitAttempt,
  Tasting,
  UserAccount,
} from '../types';
import {
  calculateSplitScore,
  compressSplitPhoto,
  detectBeerFoamBoundaryY,
  fetchGuinnessLeaderboard,
} from '../services/guinnessSplitService';
import { CameraCaptureModal } from './CameraCaptureModal';

interface GuinnessSplitViewProps {
  activeUser: UserAccount;
  friends: FriendUser[];
  tastings: Tasting[];
  splits: GuinnessSplitAttempt[];
  onSaveSplit: (attempt: GuinnessSplitAttempt) => void;
  onDeleteSplit: (splitId: string) => void;
  onQuickAddBeerAtLocation?: (locationName: string) => void;
}

type ActiveHandle = 'g' | 'liquid' | null;

const G_SIZE_PRESETS = [
  { id: 'far', label: 'Veraf', heightPct: 8 },
  { id: 'normal', label: 'Normaal', heightPct: 12 },
  { id: 'close', label: 'Dichtbij', heightPct: 18 },
] as const;

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('nl-NL', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatOffsetLabel(offsetMm: number, direction: 'perfect' | 'too_high' | 'too_low'): string {
  if (direction === 'perfect' || Math.abs(offsetMm) < 0.4) {
    return 'Exact op het streepje van de G';
  }
  const absMm = Math.abs(offsetMm).toFixed(1).replace('.', ',');
  return direction === 'too_high'
    ? `${absMm} mm te hoog (iets te voorzichtig)`
    : `${absMm} mm te laag (iets te dorstig)`;
}

export const GuinnessSplitView: React.FC<GuinnessSplitViewProps> = ({
  activeUser,
  friends,
  tastings,
  splits,
  onSaveSplit,
  onDeleteSplit,
  onQuickAddBeerAtLocation,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const measureStageRef = useRef<HTMLDivElement>(null);

  // Camera & photo measurement state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [detectionNote, setDetectionNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Interactive measurement lines (% from top of photo)
  const [gLineY, setGLineY] = useState<number>(48);
  const [liquidLineY, setLiquidLineY] = useState<number>(46.5);
  const [gHeightPct, setGHeightPct] = useState<number>(12);
  const [draggingHandle, setDraggingHandle] = useState<ActiveHandle>(null);
  const [selectedControlLine, setSelectedControlLine] = useState<'g' | 'liquid'>('liquid');

  // Optional attempt details
  const [pubName, setPubName] = useState('');
  const [notes, setNotes] = useState('');
  const [justSavedAttempt, setJustSavedAttempt] = useState<GuinnessSplitAttempt | null>(null);

  // Right column state: Leaderboard & History
  const [rightTab, setRightTab] = useState<'leaderboard' | 'history'>('leaderboard');
  const [historySort, setHistorySort] = useState<'recent' | 'best'>('recent');
  const [serverLeaderboard, setServerLeaderboard] = useState<GuinnessLeaderboardEntry[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  // Inspection modal for viewing any split photo with its saved lines
  const [inspectItem, setInspectItem] = useState<{
    playerName: string;
    score: number;
    verdict?: string;
    pubName?: string;
    notes?: string;
    photoUrl?: string;
    gLineY?: number;
    liquidLineY?: number;
    gHeightPct?: number;
    offsetMm?: number;
    direction?: 'perfect' | 'too_high' | 'too_low';
    createdAt: string;
  } | null>(null);
  const [showInspectOverlay, setShowInspectOverlay] = useState(true);

  // Recent pub locations from user's tastings for quick tap fill
  const recentPubSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tastings) {
      const loc = (t.location || '').trim();
      if (loc.length >= 2) {
        counts.set(loc, (counts.get(loc) || 0) + 1);
      }
    }
    for (const s of splits) {
      const loc = (s.pubName || '').trim();
      if (loc.length >= 2) {
        counts.set(loc, (counts.get(loc) || 0) + 2);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name]) => name);
  }, [tastings, splits]);

  const refreshLeaderboard = useCallback(async () => {
    setLoadingLeaderboard(true);
    try {
      const list = await fetchGuinnessLeaderboard();
      setServerLeaderboard(list);
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard, activeUser.id, friends.length]);

  // Combine server leaderboard with guaranteed fresh local stats for the current user
  const mergedLeaderboard = useMemo(() => {
    const map = new Map<string, GuinnessLeaderboardEntry>();
    for (const entry of serverLeaderboard) {
      map.set(entry.userId, entry);
    }

    if (splits.length > 0) {
      let best = splits[0];
      let sum = 0;
      for (const s of splits) {
        sum += s.score;
        if (s.score > best.score) best = s;
      }
      map.set(activeUser.id, {
        userId: activeUser.id,
        name: activeUser.name || 'Jij',
        avatarUrl: activeUser.avatarUrl,
        isCurrentUser: true,
        bestScore: Number(best.score.toFixed(1)),
        averageScore: Number((sum / splits.length).toFixed(1)),
        attemptCount: splits.length,
        bestAttempt: {
          id: best.id,
          score: best.score,
          pubName: best.pubName,
          verdict: best.verdict,
          photoUrl: best.photoUrl,
          gLineY: best.gLineY,
          liquidLineY: best.liquidLineY,
          gHeightPct: best.gHeightPct,
          offsetMm: best.offsetMm,
          direction: best.direction,
          createdAt: best.createdAt,
        },
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
      return b.attemptCount - a.attemptCount;
    });
  }, [serverLeaderboard, splits, activeUser.id, activeUser.name, activeUser.avatarUrl]);

  // Personal summary stats
  const personalStats = useMemo(() => {
    if (splits.length === 0) {
      return { bestScore: 0, averageScore: 0, count: 0, isMaster: false };
    }
    let best = 0;
    let sum = 0;
    for (const s of splits) {
      if (s.score > best) best = s.score;
      sum += s.score;
    }
    return {
      bestScore: Number(best.toFixed(1)),
      averageScore: Number((sum / splits.length).toFixed(1)),
      count: splits.length,
      isMaster: best >= 90,
    };
  }, [splits]);

  const sortedHistory = useMemo(() => {
    const copy = [...splits];
    if (historySort === 'best') {
      copy.sort((a, b) => b.score - a.score);
    } else {
      copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return copy;
  }, [splits, historySort]);

  const liveResult = useMemo(
    () => calculateSplitScore(gLineY, liquidLineY, gHeightPct),
    [gLineY, liquidLineY, gHeightPct]
  );

  const handlePhotoFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    setJustSavedAttempt(null);
    setIsProcessingPhoto(true);
    try {
      const compressed = await compressSplitPhoto(file, 920);
      setPhotoUrl(compressed);

      const detection = await detectBeerFoamBoundaryY(compressed);
      setLiquidLineY(detection.detectedY);
      // Plaats de G-lijn standaard iets in de buurt van het midden zodat beide lijnen direct goed bereikbaar zijn
      setGLineY(48);
      if (detection.confidence === 'high') {
        setDetectionNote('Schuimrand automatisch herkend. Sleep de gouden lijn op het midden van de letter G.');
      } else if (detection.confidence === 'medium') {
        setDetectionNote('Schuimrand geschat. Controleer beide lijnen en schuif ze zo nodig bij.');
      } else {
        setDetectionNote('Sleep de gouden lijn op het midden van de G en de crèmelijn op de bier/schuimrand.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kon de foto niet laden.');
    } finally {
      setIsProcessingPhoto(false);
    }
  }, []);

  const handleGalleryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handlePhotoFile(file);
    }
  };

  const handleAutoDetectAgain = async () => {
    if (!photoUrl) return;
    const detection = await detectBeerFoamBoundaryY(photoUrl);
    setLiquidLineY(detection.detectedY);
    setDetectionNote(
      detection.confidence === 'low'
        ? 'Kon de schuimrand niet scherp genoeg zien — stel de crèmelijn handmatig bij.'
        : 'Schuimrand opnieuw gedetecteerd!'
    );
  };

  const updateLineFromClientY = useCallback(
    (clientY: number, which: ActiveHandle) => {
      if (!which || !measureStageRef.current) return;
      const rect = measureStageRef.current.getBoundingClientRect();
      if (rect.height <= 0) return;
      const rawPct = ((clientY - rect.top) / rect.height) * 100;
      const clamped = Number(Math.max(8, Math.min(92, rawPct)).toFixed(1));
      if (which === 'g') {
        setGLineY(clamped);
      } else {
        setLiquidLineY(clamped);
      }
    },
    []
  );

  const handlePointerDownLine = (
    e: React.PointerEvent<HTMLDivElement>,
    which: 'g' | 'liquid'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHandle(which);
    setSelectedControlLine(which);
    updateLineFromClientY(e.clientY, which);
  };

  const handlePointerMoveLine = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHandle) return;
    e.preventDefault();
    updateLineFromClientY(e.clientY, draggingHandle);
  };

  const handlePointerUpLine = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingHandle) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
      setDraggingHandle(null);
    }
  };

  const nudgeSelectedLine = (deltaPct: number) => {
    if (selectedControlLine === 'g') {
      setGLineY((prev) => Number(Math.max(8, Math.min(92, prev + deltaPct)).toFixed(1)));
    } else {
      setLiquidLineY((prev) => Number(Math.max(8, Math.min(92, prev + deltaPct)).toFixed(1)));
    }
  };

  const handleSaveAttempt = () => {
    if (!photoUrl) return;
    const attempt: GuinnessSplitAttempt = {
      id: `gsplit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: activeUser.id,
      score: liveResult.score,
      gLineY,
      liquidLineY,
      gHeightPct,
      offsetMm: liveResult.offsetMm,
      direction: liveResult.direction,
      verdict: liveResult.verdict,
      pubName: pubName.trim() || undefined,
      notes: notes.trim() || undefined,
      photoUrl,
      createdAt: new Date().toISOString(),
    };

    onSaveSplit(attempt);
    setJustSavedAttempt(attempt);

    if (attempt.score >= 90) {
      try {
        confetti({
          particleCount: attempt.score >= 97 ? 95 : 55,
          spread: 75,
          colors: ['#d4a24c', '#f5efe6', '#fbbf24', '#292524'],
          origin: { y: 0.55 },
        });
      } catch {
        // ignore confetti failure
      }
    }

    // Ververs vrienden-scorebord na korte pauze zodat server-sync direct meegenomen is
    setTimeout(() => {
      void refreshLeaderboard();
    }, 800);
  };

  const handleStartNewAttempt = () => {
    setPhotoUrl(null);
    setJustSavedAttempt(null);
    setNotes('');
    setDetectionNote(null);
    setErrorMsg(null);
  };

  const scoreAccentClass =
    liveResult.score >= 90
      ? 'text-[#e5b863]'
      : liveResult.score >= 78
      ? 'text-emerald-400'
      : liveResult.score >= 60
      ? 'text-amber-400'
      : 'text-stone-300';

  return (
    <div className="space-y-6">
      {/* Introductie-header in kenmerkende Guinness Stout & Goud stijl */}
      <div className="rounded-3xl bg-[#110e0c] border border-stone-800/90 p-5 sm:p-7 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-semibold tracking-wide text-[#d4a24c]">
              Guinness Pub Challenge · Eerste Slok Precisie
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#f6efe4] tracking-tight text-balance">
              Split the G Challenge
            </h2>
            <p className="text-sm text-stone-400 leading-relaxed">
              Neem één grote eerste slok van je pint Guinness en zet de rand tussen het zwarte bier en het romige schuim precies door het midden van de letter <strong className="text-[#f6efe4]">G</strong>. Maak een foto, meet je score en daag je vrienden uit.
            </p>
          </div>

          {/* Persoonlijke statistieken — strakke tabulaire cijfers zonder pill-clutter */}
          <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-4 lg:pt-0 border-t lg:border-t-0 border-stone-800/80 shrink-0">
            <div>
              <div className="text-xs text-stone-400">Beste score</div>
              <div className="text-2xl sm:text-3xl font-black text-[#e5b863] tabular-nums mt-0.5">
                {personalStats.count > 0 ? `${personalStats.bestScore}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-stone-400">Gemiddelde</div>
              <div className="text-2xl sm:text-3xl font-black text-[#f6efe4] tabular-nums mt-0.5">
                {personalStats.count > 0 ? `${personalStats.averageScore}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-stone-400">Pogingen</div>
              <div className="text-2xl sm:text-3xl font-black text-[#f6efe4] tabular-nums mt-0.5">
                {personalStats.count}
              </div>
            </div>
          </div>
        </div>

        {personalStats.isMaster && (
          <div className="mt-5 pt-4 border-t border-stone-800/80 flex items-center gap-2.5 text-xs sm:text-sm text-[#e5b863]">
            <Award className="w-4 h-4 shrink-0" />
            <span className="font-semibold">
              Master of the G vrijgespeeld — jij hebt een score van 90% of hoger neergezet.
            </span>
          </div>
        )}
      </div>

      {/* Hoofd-grid: Links de Split-the-G Meter, Rechts het Vrienden Scorebord & Geschiedenis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LINKERKOLOM: Camera & Interactieve Precisiemeter */}
        <div className="lg:col-span-7 rounded-3xl bg-[#14110f] border border-stone-800/90 p-5 sm:p-6 shadow-lg space-y-5">
          {!photoUrl ? (
            /* Lege startstaat: Uitleg + illustratief pintglas + directe camera/galerij knoppen */
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
                {/* Illustratief Guinness Pint SVG dat direct het doel laat zien */}
                <div className="w-36 h-48 shrink-0 rounded-2xl bg-[#0b0908] border border-stone-800/90 flex items-center justify-center p-3">
                  <svg viewBox="0 0 140 190" className="w-full h-full" aria-hidden="true">
                    <defs>
                      <linearGradient id="stoutFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1b1411" />
                        <stop offset="100%" stopColor="#090706" />
                      </linearGradient>
                      <linearGradient id="creamHead" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fbf6ed" />
                        <stop offset="100%" stopColor="#e6d6bc" />
                      </linearGradient>
                      <clipPath id="pintClip">
                        <path d="M36 16 C31 54, 38 102, 44 172 C45 178, 56 181, 70 181 C84 181, 95 178, 96 172 C102 102, 109 54, 104 16 Z" />
                      </clipPath>
                    </defs>

                    <g clipPath="url(#pintClip)">
                      {/* Lege bovenkant na de eerste slok */}
                      <rect x="20" y="10" width="100" height="58" fill="#181513" />
                      {/* Romige schuimkraag */}
                      <rect x="20" y="68" width="100" height="22" fill="url(#creamHead)" />
                      {/* Diepzwart Guinness bier vanaf het midden van de G */}
                      <rect x="20" y="90" width="100" height="96" fill="url(#stoutFill)" />
                    </g>

                    {/* Glascontour */}
                    <path
                      d="M36 16 C31 54, 38 102, 44 172 C45 178, 56 181, 70 181 C84 181, 95 178, 96 172 C102 102, 109 54, 104 16 Z"
                      fill="none"
                      stroke="rgba(246, 239, 228, 0.35)"
                      strokeWidth="2"
                    />

                    {/* Gouden Split-lijn exact door het midden van de G */}
                    <line
                      x1="14"
                      y1="90"
                      x2="126"
                      y2="90"
                      stroke="#d4a24c"
                      strokeWidth="1.75"
                      strokeDasharray="4 3"
                    />

                    {/* GUINNESS opdruk op het glas */}
                    <text
                      x="70"
                      y="95"
                      textAnchor="middle"
                      fill="#f6efe4"
                      fontSize="13.5"
                      fontWeight="900"
                      letterSpacing="1.6"
                      style={{ fontFamily: 'Georgia, serif' }}
                    >
                      GUINNESS
                    </text>
                  </svg>
                </div>

                <div className="space-y-3 text-center sm:text-left">
                  <h3 className="text-lg sm:text-xl font-extrabold text-[#f6efe4]">
                    Klaar voor je eerste slok?
                  </h3>
                  <ol className="space-y-2 text-xs sm:text-sm text-stone-300 text-left">
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-[#d4a24c] tabular-nums">1.</span>
                      <span>Laat je pint rusten tot hij diepzwart is en neem één stevige eerste slok.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-[#d4a24c] tabular-nums">2.</span>
                      <span>Maak een foto recht van voren op ooghoogte met de ingebouwde G-richthulp.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-bold text-[#d4a24c] tabular-nums">3.</span>
                      <span>De app herkent de schuimrand en berekent direct je precisiescore voor het scorebord.</span>
                    </li>
                  </ol>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-2xl bg-red-950/50 border border-red-800/70 px-4 py-3 text-xs text-red-200">
                  {errorMsg}
                </div>
              )}

              {/* Primaire actieknoppen (min-h 48px touch targets) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  disabled={isProcessingPhoto}
                  className="min-h-[48px] px-5 py-3.5 rounded-2xl bg-[#d4a24c] hover:bg-[#e2b561] active:scale-[0.99] text-stone-950 font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-amber-900/20 transition-all cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-5 h-5 stroke-[2.25]" />
                  <span>Foto maken met G-richthulp</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleGalleryUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingPhoto}
                  className="min-h-[48px] px-5 py-3.5 rounded-2xl bg-stone-900 hover:bg-stone-800 active:scale-[0.99] text-[#f6efe4] font-bold text-sm border border-stone-700/80 flex items-center justify-center gap-2.5 transition-all cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 text-[#d4a24c]" />
                  <span>{isProcessingPhoto ? 'Foto laden...' : 'Kies foto uit galerij'}</span>
                </button>
              </div>
            </div>
          ) : justSavedAttempt ? (
            /* Opgeslagen bevestigingskaart met direct resultaat + vervolgacties */
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-emerald-400">
                    Opgeslagen op het scorebord
                  </div>
                  <h3 className="text-xl font-black text-[#f6efe4] mt-0.5">
                    {justSavedAttempt.verdict}
                  </h3>
                </div>
                <div className="text-3xl sm:text-4xl font-black text-[#e5b863] tabular-nums shrink-0">
                  {justSavedAttempt.score}%
                </div>
              </div>

              {/* Opgeslagen foto met de definitieve meetlijnen */}
              <div className="relative w-full max-w-sm mx-auto aspect-[3/4] rounded-2xl overflow-hidden bg-black border border-stone-800">
                <img
                  src={justSavedAttempt.photoUrl}
                  alt="Opgeslagen Split the G poging"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-[#d4a24c]"
                  style={{ top: `${justSavedAttempt.gLineY}%` }}
                >
                  <span className="absolute left-2 -top-5 px-2 py-0.5 rounded-lg bg-black/80 text-[10px] font-bold text-[#e5b863]">
                    Midden van G
                  </span>
                </div>
                <div
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-[#f6efe4]"
                  style={{ top: `${justSavedAttempt.liquidLineY}%` }}
                >
                  <span className="absolute right-2 -top-5 px-2 py-0.5 rounded-lg bg-black/80 text-[10px] font-bold text-[#f6efe4]">
                    Bierlijn
                  </span>
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4">
                  <div className="text-xs text-stone-200 font-medium">
                    {formatOffsetLabel(justSavedAttempt.offsetMm, justSavedAttempt.direction)}
                    {justSavedAttempt.pubName ? ` · ${justSavedAttempt.pubName}` : ''}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleStartNewAttempt}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#d4a24c] hover:bg-[#e2b561] text-stone-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Nieuwe poging doen</span>
                </button>
                {onQuickAddBeerAtLocation && (
                  <button
                    type="button"
                    onClick={() => onQuickAddBeerAtLocation(justSavedAttempt.pubName || '')}
                    className="min-h-[48px] px-4 py-3 rounded-2xl bg-stone-900 hover:bg-stone-800 text-[#f6efe4] font-bold text-sm border border-stone-700 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#d4a24c]" />
                    <span>Log Guinness in bierlog</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Interactieve meet-studio */
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#f6efe4]">
                    Stel beide lijnen scherp af
                  </h3>
                  <p className="text-xs text-stone-400 mt-0.5">
                    {detectionNote || 'Sleep de gouden lijn op de G en de crèmelijn op de bier/schuimrand.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleStartNewAttempt}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-white text-xs font-semibold border border-stone-800 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Andere foto</span>
                </button>
              </div>

              {/* Foto-canvas met 2 soepele sleepbare lijnen */}
              <div
                ref={measureStageRef}
                className="relative w-full max-w-md mx-auto aspect-[3/4] max-h-[520px] rounded-2xl overflow-hidden bg-black border border-stone-700/80 select-none"
              >
                <img
                  src={photoUrl}
                  alt="Jouw Guinness pint voor Split the G"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="w-full h-full object-cover pointer-events-none"
                />

                {/* Semi-transparant G-hoogte referentiekader rondom de gouden lijn */}
                <div
                  className="pointer-events-none absolute inset-x-10 rounded-xl border border-[#d4a24c]/35 bg-[#d4a24c]/5"
                  style={{
                    top: `${Math.max(2, gLineY - gHeightPct / 2)}%`,
                    height: `${gHeightPct}%`,
                  }}
                />

                {/* Sleepbare Lijn 1: G-Midden (Goud) */}
                <div
                  role="slider"
                  aria-label="Positie van het midden van de letter G"
                  aria-valuemin={8}
                  aria-valuemax={92}
                  aria-valuenow={gLineY}
                  tabIndex={0}
                  onPointerDown={(e) => handlePointerDownLine(e, 'g')}
                  onPointerMove={handlePointerMoveLine}
                  onPointerUp={handlePointerUpLine}
                  onPointerCancel={handlePointerUpLine}
                  className="absolute inset-x-0 h-11 -translate-y-1/2 flex items-center cursor-ns-resize touch-none z-20"
                  style={{ top: `${gLineY}%` }}
                >
                  <div className="w-full border-t-2 border-dashed border-[#e5b863] shadow-[0_0_8px_rgba(0,0,0,0.9)]" />
                  <div
                    className={`absolute left-2.5 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg flex items-center gap-1.5 transition-transform ${
                      draggingHandle === 'g' || selectedControlLine === 'g'
                        ? 'bg-[#e5b863] text-stone-950 scale-105'
                        : 'bg-stone-950/90 text-[#e5b863] border border-[#d4a24c]/70'
                    }`}
                  >
                    <span>G-midden</span>
                  </div>
                </div>

                {/* Sleepbare Lijn 2: Bier/Schuimrand (Crème) */}
                <div
                  role="slider"
                  aria-label="Positie van de bier- en schuimrand"
                  aria-valuemin={8}
                  aria-valuemax={92}
                  aria-valuenow={liquidLineY}
                  tabIndex={0}
                  onPointerDown={(e) => handlePointerDownLine(e, 'liquid')}
                  onPointerMove={handlePointerMoveLine}
                  onPointerUp={handlePointerUpLine}
                  onPointerCancel={handlePointerUpLine}
                  className="absolute inset-x-0 h-11 -translate-y-1/2 flex items-center cursor-ns-resize touch-none z-30"
                  style={{ top: `${liquidLineY}%` }}
                >
                  <div className="w-full border-t-2 border-[#f6efe4] shadow-[0_0_8px_rgba(0,0,0,0.95)]" />
                  <div
                    className={`absolute right-2.5 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg flex items-center gap-1.5 transition-transform ${
                      draggingHandle === 'liquid' || selectedControlLine === 'liquid'
                        ? 'bg-[#f6efe4] text-stone-950 scale-105'
                        : 'bg-stone-950/90 text-[#f6efe4] border border-stone-400/70'
                    }`}
                  >
                    <span>Bierlijn</span>
                  </div>
                </div>
              </div>

              {/* Precisie-fijnafstelling & G-schaal */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-xl bg-stone-900 p-1 border border-stone-800">
                    <button
                      type="button"
                      onClick={() => setSelectedControlLine('g')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        selectedControlLine === 'g'
                          ? 'bg-[#d4a24c] text-stone-950'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      G-lijn
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedControlLine('liquid')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        selectedControlLine === 'liquid'
                          ? 'bg-[#f6efe4] text-stone-950'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      Bierlijn
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => nudgeSelectedLine(-0.5)}
                    className="min-w-[40px] min-h-[40px] rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 flex items-center justify-center cursor-pointer"
                    title="0,5% omhoog"
                    aria-label="Lijn iets omhoog"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedLine(0.5)}
                    className="min-w-[40px] min-h-[40px] rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-200 flex items-center justify-center cursor-pointer"
                    title="0,5% omlaag"
                    aria-label="Lijn iets omlaag"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoDetectAgain}
                    className="min-h-[40px] px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-[#e5b863] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Zoek automatisch opnieuw naar de schuimrand"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Auto-rand</span>
                  </button>
                </div>

                {/* Afstand / schaal van de letter G op de foto */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-400">G-grootte:</span>
                  <div className="inline-flex rounded-xl bg-stone-900 p-1 border border-stone-800">
                    {G_SIZE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setGHeightPct(preset.heightPct)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          gHeightPct === preset.heightPct
                            ? 'bg-stone-700 text-[#f6efe4]'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live berekende score */}
              <div className="pt-4 border-t border-stone-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-base sm:text-lg font-extrabold text-[#f6efe4]">
                    {liveResult.verdict}
                  </div>
                  <div className="text-xs text-stone-400 mt-0.5">
                    {formatOffsetLabel(liveResult.offsetMm, liveResult.direction)} · {liveResult.sublabel}
                  </div>
                </div>
                <div className={`text-4xl sm:text-5xl font-black tabular-nums shrink-0 ${scoreAccentClass}`}>
                  {liveResult.score}%
                </div>
              </div>

              {/* Kroegnaam & notitie + Opslaan */}
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      Kroeg of locatie (optioneel)
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={pubName}
                        onChange={(e) => setPubName(e.target.value)}
                        maxLength={120}
                        placeholder="Bijv. O'Casey's Irish Pub"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-sm text-[#f6efe4] placeholder-stone-500 focus:outline-none focus:border-[#d4a24c]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      Korte notitie (optioneel)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      maxLength={240}
                      placeholder="Bijv. Tweede pint van de avond"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-sm text-[#f6efe4] placeholder-stone-500 focus:outline-none focus:border-[#d4a24c]"
                    />
                  </div>
                </div>

                {recentPubSuggestions.length > 0 && !pubName && (
                  <div className="flex items-center gap-2 flex-wrap text-xs text-stone-400">
                    <span>Snel kiezen:</span>
                    {recentPubSuggestions.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setPubName(loc)}
                        className="text-stone-300 hover:text-[#e5b863] underline decoration-stone-700 underline-offset-4 cursor-pointer"
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveAttempt}
                  className="w-full min-h-[50px] px-5 py-3.5 rounded-2xl bg-[#d4a24c] hover:bg-[#e2b561] active:scale-[0.99] text-stone-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-900/20 transition-all cursor-pointer"
                >
                  <Check className="w-5 h-5 stroke-[2.5]" />
                  <span>Score ({liveResult.score}%) opslaan op scorebord</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RECHTERKOLOM: Vrienden Scorebord & Mijn Pogingen */}
        <div className="lg:col-span-5 rounded-3xl bg-[#14110f] border border-stone-800/90 p-5 sm:p-6 shadow-lg space-y-5">
          {/* Segmented Control Tab */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-stone-950 p-1 border border-stone-800/90 flex-1">
              <button
                type="button"
                onClick={() => setRightTab('leaderboard')}
                className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  rightTab === 'leaderboard'
                    ? 'bg-[#d4a24c] text-stone-950'
                    : 'text-stone-400 hover:text-stone-100'
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>Vrienden Scorebord</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('history')}
                className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  rightTab === 'history'
                    ? 'bg-[#d4a24c] text-stone-950'
                    : 'text-stone-400 hover:text-stone-100'
                }`}
              >
                <History className="w-4 h-4" />
                <span>Mijn Pogingen ({splits.length})</span>
              </button>
            </div>

            {rightTab === 'leaderboard' && (
              <button
                type="button"
                onClick={() => void refreshLeaderboard()}
                disabled={loadingLeaderboard}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-[#e5b863] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Scorebord verversen"
                aria-label="Scorebord verversen"
              >
                <RefreshCw className={`w-4 h-4 ${loadingLeaderboard ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>

          {rightTab === 'leaderboard' ? (
            <div className="space-y-4">
              {mergedLeaderboard.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <Trophy className="w-9 h-9 text-stone-600 mx-auto" />
                  <h4 className="text-sm font-bold text-[#f6efe4]">
                    Nog geen scores op het bord
                  </h4>
                  <p className="text-xs text-stone-400 max-w-xs mx-auto leading-relaxed">
                    Zet als eerste een Split the G-score neer! Zodra je vrienden uit je vriendenlijst ook meedoen, verschijnen ze hier automatisch.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-800/80">
                  {mergedLeaderboard.map((entry, idx) => {
                    const rank = idx + 1;
                    const rankColor =
                      rank === 1
                        ? 'text-[#e5b863]'
                        : rank === 2
                        ? 'text-stone-300'
                        : rank === 3
                        ? 'text-amber-600'
                        : 'text-stone-500';
                    const initials = (entry.name || '?').slice(0, 2).toUpperCase();

                    return (
                      <div
                        key={entry.userId}
                        className="py-3.5 first:pt-1 last:pb-1 flex items-center gap-3.5"
                      >
                        <div className={`w-6 text-center text-sm font-black tabular-nums shrink-0 ${rankColor}`}>
                          {rank}.
                        </div>

                        {/* Avatar */}
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-stone-900 border border-stone-700/80 flex items-center justify-center shrink-0">
                          {entry.avatarUrl ? (
                            <img
                              src={entry.avatarUrl}
                              alt={entry.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-extrabold text-[#e5b863]">{initials}</span>
                          )}
                        </div>

                        {/* Naam & clean metadata */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[#f6efe4] truncate">
                              {entry.name}
                            </span>
                            {entry.isCurrentUser && (
                              <span className="text-xs font-semibold text-[#d4a24c] shrink-0">
                                (jij)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-stone-400 truncate mt-0.5 tabular-nums">
                            Gem. {entry.averageScore}% · {entry.attemptCount}{' '}
                            {entry.attemptCount === 1 ? 'poging' : 'pogingen'}
                            {entry.bestAttempt?.pubName ? ` · ${entry.bestAttempt.pubName}` : ''}
                          </div>
                        </div>

                        {/* Winnende foto-thumbnail indien beschikbaar */}
                        {entry.bestAttempt?.photoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowInspectOverlay(true);
                              setInspectItem({
                                playerName: entry.name,
                                score: entry.bestAttempt!.score,
                                verdict: entry.bestAttempt!.verdict,
                                pubName: entry.bestAttempt!.pubName,
                                photoUrl: entry.bestAttempt!.photoUrl,
                                gLineY: entry.bestAttempt!.gLineY,
                                liquidLineY: entry.bestAttempt!.liquidLineY,
                                gHeightPct: entry.bestAttempt!.gHeightPct,
                                offsetMm: entry.bestAttempt!.offsetMm,
                                direction: entry.bestAttempt!.direction,
                                createdAt: entry.bestAttempt!.createdAt,
                              });
                            }}
                            className="w-10 h-12 rounded-xl overflow-hidden border border-stone-700 hover:border-[#d4a24c] transition-colors shrink-0 cursor-pointer"
                            title={`Bekijk beste split van ${entry.name}`}
                          >
                            <img
                              src={entry.bestAttempt.photoUrl}
                              alt={`Beste split van ${entry.name}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}

                        {/* Hoogste score */}
                        <div className="text-right shrink-0">
                          <div className={`text-lg font-black tabular-nums ${rank === 1 ? 'text-[#e5b863]' : 'text-[#f6efe4]'}`}>
                            {entry.bestScore}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 border-t border-stone-800/80 flex items-center gap-2 text-xs text-stone-400">
                <Users className="w-4 h-4 text-stone-500 shrink-0" />
                <span>
                  {friends.length > 0
                    ? `Gekoppeld met ${friends.length} ${friends.length === 1 ? 'vriend' : 'vrienden'} uit je vriendenlijst.`
                    : 'Voeg vrienden toe via het tabblad Vrienden om samen om de hoogste score te strijden.'}
                </span>
              </div>
            </div>
          ) : (
            /* Tab: Mijn Pogingen */
            <div className="space-y-4">
              {splits.length > 1 && (
                <div className="flex items-center justify-between text-xs text-stone-400">
                  <span>Sorteren op</span>
                  <div className="inline-flex rounded-xl bg-stone-950 p-0.5 border border-stone-800">
                    <button
                      type="button"
                      onClick={() => setHistorySort('recent')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        historySort === 'recent'
                          ? 'bg-stone-800 text-[#f6efe4]'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      Nieuwste
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistorySort('best')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        historySort === 'best'
                          ? 'bg-stone-800 text-[#f6efe4]'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      Hoogste score
                    </button>
                  </div>
                </div>
              )}

              {sortedHistory.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <History className="w-9 h-9 text-stone-600 mx-auto" />
                  <h4 className="text-sm font-bold text-[#f6efe4]">
                    Nog geen pogingen opgeslagen
                  </h4>
                  <p className="text-xs text-stone-400">
                    Maak links een foto van je eerste Guinness-slok om je score op te slaan.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-800/80 max-h-[540px] overflow-y-auto pr-1">
                  {sortedHistory.map((item) => (
                    <div
                      key={item.id}
                      className="py-3.5 first:pt-1 last:pb-1 flex items-center gap-3.5"
                    >
                      {/* Klikbare foto met subtiele lijnen */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowInspectOverlay(true);
                          setInspectItem({
                            playerName: activeUser.name || 'Jij',
                            score: item.score,
                            verdict: item.verdict,
                            pubName: item.pubName,
                            notes: item.notes,
                            photoUrl: item.photoUrl,
                            gLineY: item.gLineY,
                            liquidLineY: item.liquidLineY,
                            gHeightPct: item.gHeightPct,
                            offsetMm: item.offsetMm,
                            direction: item.direction,
                            createdAt: item.createdAt,
                          });
                        }}
                        className="relative w-12 h-16 rounded-xl overflow-hidden bg-stone-950 border border-stone-800 hover:border-[#d4a24c] transition-colors shrink-0 cursor-pointer"
                        title="Bekijk foto op groot formaat"
                      >
                        {item.photoUrl ? (
                          <>
                            <img
                              src={item.photoUrl}
                              alt={`Split ${item.score}%`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div
                              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#e5b863]"
                              style={{ top: `${item.gLineY}%` }}
                            />
                            <div
                              className="pointer-events-none absolute inset-x-0 border-t border-[#f6efe4]"
                              style={{ top: `${item.liquidLineY}%` }}
                            />
                          </>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs font-black text-[#d4a24c]">
                            G
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-black text-[#e5b863] tabular-nums">
                            {item.score}%
                          </span>
                          <span className="text-xs font-semibold text-[#f6efe4] truncate">
                            {item.verdict}
                          </span>
                        </div>
                        <div className="text-xs text-stone-400 truncate mt-0.5">
                          {formatShortDate(item.createdAt)}
                          {item.pubName ? ` · ${item.pubName}` : ''}
                        </div>
                        {item.notes && (
                          <div className="text-xs text-stone-500 truncate mt-0.5">
                            {item.notes}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onDeleteSplit(item.id)}
                        className="min-w-[40px] min-h-[40px] rounded-xl text-stone-500 hover:text-red-400 hover:bg-red-950/30 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title="Poging verwijderen"
                        aria-label="Poging verwijderen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Camera Modal met ingebouwde Guinness G-Richthulp */}
      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptureFile={(file) => void handlePhotoFile(file)}
        title="Split the G Foto Maken"
        guideOverlay="guinness-g"
      />

      {/* Detail Lightbox voor opgeslagen splits (inclusief schakelbare meetlijnen) */}
      {inspectItem && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          onClick={() => setInspectItem(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#14110f] border border-stone-800 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-stone-400">
                  {inspectItem.playerName} · {formatShortDate(inspectItem.createdAt)}
                </div>
                <h3 className="text-lg font-black text-[#f6efe4] mt-0.5">
                  {inspectItem.score}% — {inspectItem.verdict || 'Split the G'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Sluiten"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inspectItem.photoUrl && (
              <div className="relative w-full aspect-[3/4] max-h-[60vh] rounded-2xl overflow-hidden bg-black border border-stone-800">
                <img
                  src={inspectItem.photoUrl}
                  alt={`Split the G door ${inspectItem.playerName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {showInspectOverlay &&
                  typeof inspectItem.gLineY === 'number' &&
                  typeof inspectItem.liquidLineY === 'number' && (
                    <>
                      <div
                        className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-[#e5b863]"
                        style={{ top: `${inspectItem.gLineY}%` }}
                      >
                        <span className="absolute left-2 -top-5 px-2 py-0.5 rounded-lg bg-black/80 text-[10px] font-bold text-[#e5b863]">
                          Midden van G
                        </span>
                      </div>
                      <div
                        className="pointer-events-none absolute inset-x-0 border-t-2 border-[#f6efe4]"
                        style={{ top: `${inspectItem.liquidLineY}%` }}
                      >
                        <span className="absolute right-2 -top-5 px-2 py-0.5 rounded-lg bg-black/80 text-[10px] font-bold text-[#f6efe4]">
                          Bierlijn
                        </span>
                      </div>
                    </>
                  )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 text-xs text-stone-300">
              <div className="space-y-0.5 min-w-0">
                {typeof inspectItem.offsetMm === 'number' && inspectItem.direction && (
                  <div className="font-medium text-[#f6efe4]">
                    {formatOffsetLabel(inspectItem.offsetMm, inspectItem.direction)}
                  </div>
                )}
                {inspectItem.pubName && (
                  <div className="text-stone-400 truncate">Kroeg: {inspectItem.pubName}</div>
                )}
                {inspectItem.notes && (
                  <div className="text-stone-400">{inspectItem.notes}</div>
                )}
              </div>

              {typeof inspectItem.gLineY === 'number' && (
                <button
                  type="button"
                  onClick={() => setShowInspectOverlay((prev) => !prev)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {showInspectOverlay ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Verberg lijnen</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Toon lijnen</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
