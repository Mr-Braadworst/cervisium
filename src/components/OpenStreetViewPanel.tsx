import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  MoveHorizontal,
  RefreshCw,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Beer as BeerIcon,
} from 'lucide-react';
import { PubCrawlStop, StreetViewPhoto, StreetViewResponse } from '../types';
import { fetchOpenStreetView } from '../services/pubCrawlService';

interface OpenStreetViewPanelProps {
  stops: PubCrawlStop[];
  city: string;
  selectedStopIndex: number;
  onSelectStopIndex: (index: number) => void;
  onQuickAddBeerAtLocation?: (locationName: string) => void;
  onBackToMap?: () => void;
}

function compassLabel(deg?: number): string {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return '';
  const norm = ((deg % 360) + 360) % 360;
  const dirs = ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'];
  return dirs[Math.round(norm / 45) % 8];
}

function formatPhotoDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('nl-NL', { month: 'short', year: 'numeric' });
}

export const OpenStreetViewPanel: React.FC<OpenStreetViewPanelProps> = ({
  stops,
  city,
  selectedStopIndex,
  onSelectStopIndex,
  onQuickAddBeerAtLocation,
  onBackToMap,
}) => {
  const safeIdx = Math.min(Math.max(0, selectedStopIndex), Math.max(0, stops.length - 1));
  const activeStop = stops[safeIdx];

  const [data, setData] = useState<StreetViewResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState<number>(0);

  // Interactive pan / 360° look-around & zoom state
  const [yawDeg, setYawDeg] = useState<number>(0); // 0..360 voor 360° panorama's
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    startYaw: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const cacheRef = useRef<Map<string, StreetViewResponse>>(new Map());

  const stopKey = activeStop
    ? `${activeStop.id || safeIdx}_${activeStop.lat ?? ''}_${activeStop.lng ?? ''}_${activeStop.pubName}`
    : '';

  const loadStreetView = async (force = false) => {
    if (!activeStop) return;
    if (!force && cacheRef.current.has(stopKey)) {
      setData(cacheRef.current.get(stopKey)!);
      setPhotoIdx(0);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);
    const res = await fetchOpenStreetView({
      lat: activeStop.lat,
      lng: activeStop.lng,
      pubName: activeStop.pubName,
      city: activeStop.city || city,
    });
    if (!res) {
      setError('Kon geen open-source straatbeeld ophalen. Probeer opnieuw of open Panoramax.');
      setData(null);
    } else {
      cacheRef.current.set(stopKey, res);
      setData(res);
      setPhotoIdx(0);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void loadStreetView(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopKey]);

  // Reset pan/zoom when switching photo
  useEffect(() => {
    setYawDeg(0);
    setPanOffset({ x: 0, y: 0 });
    setZoom(1);
  }, [photoIdx, stopKey]);

  const photos = data?.photos || [];
  const activePhoto: StreetViewPhoto | undefined = photos[photoIdx];

  const currentHeading = useMemo(() => {
    if (!activePhoto) return undefined;
    const base = typeof activePhoto.heading === 'number' ? activePhoto.heading : 0;
    if (!activePhoto.is360) return activePhoto.heading;
    return Math.round((((base + yawDeg) % 360) + 360) % 360);
  }, [activePhoto, yawDeg]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePhoto) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startYaw: yawDeg,
      startPanX: panOffset.x,
      startPanY: panOffset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || !activePhoto) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;

    if (activePhoto.is360) {
      // 360° horizontaal rondkijken (zonder randen!) + subtiele verticale tilt
      const nextYaw = (((dragStartRef.current.startYaw - dx * 0.35) % 360) + 360) % 360;
      const maxVert = 90 * zoom;
      const nextY = Math.max(-maxVert, Math.min(maxVert, dragStartRef.current.startPanY + dy));
      setYawDeg(nextYaw);
      setPanOffset({ x: 0, y: nextY });
    } else {
      const maxPan = 160 * zoom;
      setPanOffset({
        x: Math.max(-maxPan, Math.min(maxPan, dragStartRef.current.startPanX + dx)),
        y: Math.max(-maxPan, Math.min(maxPan, dragStartRef.current.startPanY + dy)),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      try {
        (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleNextPhoto = () => {
    if (photos.length <= 1) return;
    setPhotoIdx((prev) => (prev + 1) % photos.length);
  };

  const handlePrevPhoto = () => {
    if (photos.length <= 1) return;
    setPhotoIdx((prev) => (prev - 1 + photos.length) % photos.length);
  };

  if (!activeStop) {
    return null;
  }

  // Voor 360° equirectangular foto's schuiven we 2 gekoppelde kopieën horizontaal van 0% naar -50%
  const panoShiftPct = -((yawDeg / 360) * 50);

  return (
    <div className="flex flex-col bg-zinc-950">
      {/* Stop selector balk voor Straatbeeld */}
      <div className="px-3.5 py-2.5 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-0">
          {stops.map((st, idx) => (
            <button
              key={st.id || idx}
              type="button"
              onClick={() => onSelectStopIndex(idx)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                idx === safeIdx
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
              }`}
            >
              {idx + 1}. {st.pubName}
            </button>
          ))}
        </div>

        {onBackToMap && (
          <button
            type="button"
            onClick={onBackToMap}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            Terug naar Kaart
          </button>
        )}
      </div>

      {/* Interactieve Open-Source Straatbeeld Viewport */}
      <div
        className={`relative w-full h-[300px] sm:h-[360px] bg-zinc-950 overflow-hidden select-none ${
          activePhoto ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
      >
        {isLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-amber-300 text-xs font-bold bg-zinc-950">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            <span>Open-source straatbeeld zoeken rond {activeStop.pubName}...</span>
            <span className="text-[11px] text-zinc-500 font-normal">
              Panoramax · KartaView · Wikimedia Commons (100% gratis)
            </span>
          </div>
        ) : activePhoto ? (
          <>
            {activePhoto.is360 ? (
              /* Naadloze 360° panorama-strip: sleep links/rechts om volledig rond te kijken */
              <div
                className="absolute inset-0 flex items-center"
                style={{
                  transform: `translate3d(0, ${panOffset.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <div
                  className="flex h-[135%] w-[400%] shrink-0 will-change-transform"
                  style={{
                    transform: `translate3d(${panoShiftPct}%, 0, 0)`,
                  }}
                >
                  <img
                    src={activePhoto.imageUrl}
                    alt={`360° straatbeeld bij ${activeStop.pubName}`}
                    draggable={false}
                    className="w-1/2 h-full object-cover pointer-events-none"
                  />
                  <img
                    src={activePhoto.imageUrl}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="w-1/2 h-full object-cover pointer-events-none"
                  />
                </div>
              </div>
            ) : (
              /* Standaard straatbeeld foto met vloeiend zoomen en slepen */
              <img
                src={activePhoto.imageUrl}
                alt={activePhoto.title || `Straatbeeld bij ${activeStop.pubName}`}
                draggable={false}
                className="w-full h-full object-cover pointer-events-none will-change-transform transition-transform duration-75"
                style={{
                  transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoom})`,
                }}
              />
            )}

            {/* Bovenste HUD: Bron badge + Kompas + Zoom knoppen */}
            <div className="absolute top-3 inset-x-3 z-20 flex items-start justify-between gap-2 pointer-events-none">
              <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-zinc-950/85 backdrop-blur-sm border border-amber-500/40 text-amber-300 text-[11px] font-bold shadow-lg">
                  <Camera className="w-3.5 h-3.5" />
                  {activePhoto.source}
                  {activePhoto.is360 ? ' · 360°' : ''}
                </span>
                {typeof currentHeading === 'number' && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-zinc-950/85 backdrop-blur-sm border border-zinc-700 text-zinc-200 text-[11px] font-mono font-bold">
                    <Compass className="w-3 h-3 text-amber-400" />
                    {compassLabel(currentHeading)} ({currentHeading}°)
                  </span>
                )}
                <span className="px-2 py-1 rounded-xl bg-zinc-950/80 backdrop-blur-sm border border-zinc-800 text-zinc-300 text-[11px] font-mono">
                  {activePhoto.distanceMeters} m van kroeg
                </span>
              </div>

              <div className="flex items-center gap-1 pointer-events-auto">
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.35).toFixed(2))))}
                  title="Inzoomen"
                  className="p-1.5 rounded-xl bg-zinc-950/85 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
                  title="Uitzoomen"
                  className="p-1.5 rounded-xl bg-zinc-950/85 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setYawDeg(0);
                    setPanOffset({ x: 0, y: 0 });
                    setZoom(1);
                  }}
                  title="Reset weergave"
                  className="p-1.5 rounded-xl bg-zinc-950/85 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Vorige / Volgende opname pijlen */}
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handlePrevPhoto}
                  aria-label="Vorige straatfoto"
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-zinc-950/80 hover:bg-amber-500 text-white hover:text-zinc-950 border border-zinc-700 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleNextPhoto}
                  aria-label="Volgende straatfoto"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-zinc-950/80 hover:bg-amber-500 text-white hover:text-zinc-950 border border-zinc-700 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Onderste HUD: sleep-hint + info + externe open-source link */}
            <div className="absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-zinc-950/95 via-zinc-950/75 to-transparent px-3.5 pt-8 pb-3 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <div className="min-w-0 pointer-events-auto">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Stop {safeIdx + 1}: {activeStop.pubName}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-300 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1 text-amber-300/90">
                    <MoveHorizontal className="w-3 h-3" />
                    {activePhoto.is360 ? 'Sleep om 360° rond te kijken' : 'Sleep of zoom in de straat'}
                  </span>
                  {activePhoto.capturedAt && (
                    <span>• {formatPhotoDate(activePhoto.capturedAt)}</span>
                  )}
                  {activePhoto.author && (
                    <span className="truncate max-w-[160px]">• © {activePhoto.author}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 pointer-events-auto">
                {onQuickAddBeerAtLocation && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() =>
                      onQuickAddBeerAtLocation(`${activeStop.pubName}, ${activeStop.city || city}`)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-extrabold cursor-pointer"
                  >
                    <BeerIcon className="w-3 h-3" />
                    Bier loggen
                  </button>
                )}
                <a
                  href={activePhoto.viewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 text-[11px] font-semibold"
                >
                  <span>Open in {activePhoto.source}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-zinc-950">
            <Camera className="w-8 h-8 text-zinc-600" />
            <div className="space-y-1 max-w-sm">
              <div className="text-sm font-bold text-zinc-200">
                {error || `Nog geen straatfoto's direct naast ${activeStop.pubName}`}
              </div>
              <p className="text-xs text-zinc-400">
                In kleinere straatjes zijn soms nog geen Panoramax- of KartaView-opnames geüpload. Je kunt de omgeving wel gratis op OpenStreetMap of Panoramax verkennen.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void loadStreetView(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Opnieuw zoeken
              </button>
              {data?.panoramaxUrl && (
                <a
                  href={data.panoramaxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold"
                >
                  <span>Panoramax Kaart</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {data?.openStreetMapUrl && (
                <a
                  href={data.openStreetMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold"
                >
                  <span>OpenStreetMap</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Filmstrip met omliggende open-source straatfoto's */}
      {photos.length > 1 && (
        <div className="p-2.5 bg-zinc-900/90 border-t border-zinc-800 flex items-center gap-2 overflow-x-auto">
          {photos.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPhotoIdx(idx)}
              className={`relative w-16 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                idx === photoIdx
                  ? 'border-amber-400 scale-105 shadow-md shadow-amber-500/20'
                  : 'border-zinc-800 opacity-70 hover:opacity-100'
              }`}
              title={`${p.source} (${p.distanceMeters} m)`}
            >
              <img
                src={p.thumbUrl}
                alt={`Opname ${idx + 1}`}
                loading="lazy"
                className="w-full h-full object-cover"
              />
              {p.is360 && (
                <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-zinc-950/85 text-[9px] font-bold text-amber-300">
                  360°
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
