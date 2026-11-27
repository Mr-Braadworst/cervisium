import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Navigation,
  MapPin,
  Clock,
  Footprints,
  LocateFixed,
  ExternalLink,
  Loader2,
  CornerUpLeft,
  CornerUpRight,
  ArrowUp,
  RotateCcw,
  Flag,
  RefreshCw,
  Check,
  Beer as BeerIcon,
  X,
  Camera,
  Map as MapIcon,
} from 'lucide-react';
import { PubCrawl, PubCrawlRouteData, PubCrawlRouteStep } from '../types';
import {
  buildGoogleMapsWalkingRouteUrl,
  buildOpenStreetMapWalkingRouteUrl,
  fetchPubCrawlWalkingRoute,
} from '../services/pubCrawlService';
import { OpenStreetViewPanel } from './OpenStreetViewPanel';

interface PubCrawlRoutePanelProps {
  crawl: PubCrawl;
  currentStopIndex?: number;
  visitedStopIds?: string[];
  onSelectStopIndex?: (index: number) => void;
  onQuickAddBeerAtLocation?: (locationName: string) => void;
  onClose?: () => void;
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters / 5) * 5 || Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2).replace('.', ',')} km`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} u ${rem} min` : `${hrs} uur`;
}

function StepIcon({ step }: { step: PubCrawlRouteStep }) {
  const type = (step.maneuverType || '').toLowerCase();
  const mod = (step.modifier || '').toLowerCase();

  if (type === 'arrive') {
    return <Flag className="w-4 h-4 text-emerald-400 shrink-0" />;
  }
  if (mod.includes('left')) {
    return <CornerUpLeft className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (mod.includes('right')) {
    return <CornerUpRight className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (mod === 'uturn') {
    return <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  return <ArrowUp className="w-4 h-4 text-amber-400 shrink-0" />;
}

export const PubCrawlRoutePanel: React.FC<PubCrawlRoutePanelProps> = ({
  crawl,
  currentStopIndex,
  visitedStopIds = [],
  onSelectStopIndex,
  onQuickAddBeerAtLocation,
  onClose,
}) => {
  const [routeData, setRouteData] = useState<PubCrawlRouteData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLegIdx, setSelectedLegIdx] = useState<number | 'all'>('all');

  // Optionele live GPS-locatie om vanaf eigen locatie te lopen
  const [useGpsOrigin, setUseGpsOrigin] = useState<boolean>(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Open-source Kaart vs. Open-source Straatbeeld modus
  const [viewMode, setViewMode] = useState<'map' | 'streetview'>('map');
  const [streetViewStopIdx, setStreetViewStopIdx] = useState<number>(
    typeof currentStopIndex === 'number' && currentStopIndex >= 0 ? currentStopIndex : 0
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const stopsSignature = useMemo(
    () =>
      JSON.stringify({
        id: crawl.id,
        city: crawl.city,
        stops: crawl.stops.map((s) => ({
          id: s.id,
          pubName: s.pubName,
          address: s.address,
          lat: s.lat,
          lng: s.lng,
        })),
      }),
    [crawl]
  );

  // Haal echte wandelroute & Nederlandse stap-voor-stap instructies op via de eigen server
  const loadRoute = async (locOverride?: { lat: number; lng: number } | null) => {
    setIsLoading(true);
    setError(null);
    const activeLoc = locOverride !== undefined ? locOverride : useGpsOrigin ? userLocation : null;
    const data = await fetchPubCrawlWalkingRoute({
      city: crawl.city,
      stops: crawl.stops,
      userLocation: activeLoc,
    });
    if (!data) {
      setError('Kon de wandelroute op dit moment niet laden. Probeer opnieuw of open Google Maps.');
    } else {
      setRouteData(data);
      // Selecteer automatisch de eerste etappe of huidige stop-etappe
      if (data.legs.length > 0) {
        if (activeLoc) {
          setSelectedLegIdx(0);
        } else if (
          typeof currentStopIndex === 'number' &&
          currentStopIndex >= 0 &&
          currentStopIndex < data.legs.length
        ) {
          setSelectedLegIdx(currentStopIndex);
        } else {
          setSelectedLegIdx('all');
        }
      }
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void loadRoute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsSignature]);

  const handleToggleGps = () => {
    if (useGpsOrigin) {
      setUseGpsOrigin(false);
      setUserLocation(null);
      setGpsError(null);
      void loadRoute(null);
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Je browser ondersteunt geen GPS-locatie.');
      return;
    }

    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserLocation(coords);
        setUseGpsOrigin(true);
        setGpsLoading(false);
        void loadRoute(coords);
      },
      () => {
        setGpsLoading(false);
        setGpsError('Locatietoegang is geweigerd of niet beschikbaar. Zet GPS aan voor live navigatie vanaf jouw plek.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Initialiseer Leaflet kaart (100% open-source OpenStreetMap)
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [52.0907, 5.1214],
      zoom: 14,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap bijdragers (Open Source)',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    // Zorg dat Leaflet de container-afmetingen netjes oppakt na render
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Herbereken kaartafmeting wanneer gebruiker terugschakelt van Straatbeeld naar Kaart
  useEffect(() => {
    if (viewMode === 'map' && mapInstanceRef.current) {
      const t = window.setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [viewMode]);

  // Teken route-polylines, kroeg-markers en gebruikerslocatie op de kaart
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !routeData) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // 1. Volledige wandelroute lijn (zacht gedempt als er één etappe geselecteerd is)
    if (routeData.geometry.length >= 2) {
      const fullLine = L.polyline(routeData.geometry, {
        color: selectedLegIdx === 'all' ? '#f59e0b' : '#78716c',
        weight: selectedLegIdx === 'all' ? 5 : 4,
        opacity: selectedLegIdx === 'all' ? 0.92 : 0.45,
        dashArray: routeData.source === 'fallback' ? '8, 8' : undefined,
        lineJoin: 'round',
        lineCap: 'round',
      });
      fullLine.addTo(group);
      for (const pt of routeData.geometry) {
        boundsPoints.push(pt);
      }
    }

    // 2. Geselecteerde etappe extra fel uitlichten
    if (selectedLegIdx !== 'all' && routeData.legs[selectedLegIdx]) {
      const activeLeg = routeData.legs[selectedLegIdx];
      if (activeLeg.geometry.length >= 2) {
        const highlightLine = L.polyline(activeLeg.geometry, {
          color: '#fbbf24',
          weight: 6,
          opacity: 1,
          lineJoin: 'round',
          lineCap: 'round',
        });
        highlightLine.addTo(group);
      }
    }

    // 3. Gebruikerslocatie blauwe GPS-stip
    if (useGpsOrigin && userLocation) {
      const userIcon = L.divIcon({
        className: 'cervisium-gps-marker',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#38bdf8;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(56,189,248,0.28);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([userLocation.lat, userLocation.lng], { icon: userIcon })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;color:#18181b;"><strong>📍 Jouw huidige locatie</strong><br/>Startpunt van je wandelroute</div>`
        )
        .addTo(group);
      boundsPoints.push([userLocation.lat, userLocation.lng]);
    }

    // 4. Genummerde kroeg-pins
    routeData.stops.forEach((stop, idx) => {
      if (typeof stop.lat !== 'number' || typeof stop.lng !== 'number') return;
      const isVisited = visitedStopIds.includes(stop.id);
      const isCurrent = currentStopIndex === idx;

      const bgColor = isVisited ? '#10b981' : isCurrent ? '#f59e0b' : '#27272a';
      const textColor = isVisited || isCurrent ? '#09090b' : '#fbbf24';
      const borderColor = isVisited ? '#34d399' : '#f59e0b';
      const ringShadow = isCurrent
        ? '0 0 0 6px rgba(245, 158, 11, 0.35), 0 6px 14px rgba(0,0,0,0.45)'
        : '0 4px 12px rgba(0,0,0,0.45)';

      const icon = L.divIcon({
        className: 'cervisium-pub-pin',
        html: `<div style="width:32px;height:32px;border-radius:12px;background:${bgColor};color:${textColor};border:2px solid ${borderColor};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;font-family:monospace;box-shadow:${ringShadow};">${
          isVisited ? '✓' : idx + 1
        }</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([stop.lat, stop.lng], { icon });
      const safeName = stop.pubName.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeAddr = (stop.address || crawl.city).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeTip = (stop.recommendedBeer || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      marker.bindPopup(
        `<div style="font-family:system-ui,sans-serif;min-width:170px;color:#18181b;">
          <div style="font-size:10px;font-weight:800;color:#b45309;text-transform:uppercase;">Stop ${idx + 1}</div>
          <div style="font-size:14px;font-weight:800;margin-top:2px;">${safeName}</div>
          <div style="font-size:11px;color:#52525b;margin-top:2px;">${safeAddr}</div>
          ${safeTip ? `<div style="font-size:11px;color:#92400e;margin-top:5px;">🍺 ${safeTip}</div>` : ''}
        </div>`
      );

      marker.on('click', () => {
        setStreetViewStopIdx(idx);
        onSelectStopIndex?.(idx);
      });

      marker.addTo(group);
      boundsPoints.push([stop.lat, stop.lng]);
    });

    // Zoom naar geselecteerde etappe of naar de volledige route
    if (
      selectedLegIdx !== 'all' &&
      routeData.legs[selectedLegIdx] &&
      routeData.legs[selectedLegIdx].geometry.length >= 2
    ) {
      map.fitBounds(L.latLngBounds(routeData.legs[selectedLegIdx].geometry), {
        padding: [42, 42],
        maxZoom: 17,
      });
    } else if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [36, 36],
        maxZoom: 16,
      });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 15);
    }

    map.invalidateSize();
  }, [routeData, selectedLegIdx, visitedStopIds, currentStopIndex, useGpsOrigin, userLocation, crawl.city, onSelectStopIndex]);

  const visibleLegs = useMemo(() => {
    if (!routeData) return [];
    if (selectedLegIdx === 'all') return routeData.legs;
    const one = routeData.legs[selectedLegIdx];
    return one ? [one] : routeData.legs;
  }, [routeData, selectedLegIdx]);

  const openStreetMapUrl = useMemo(
    () => buildOpenStreetMapWalkingRouteUrl(routeData?.stops || crawl.stops),
    [routeData?.stops, crawl.stops]
  );
  const googleMapsUrl = useMemo(() => buildGoogleMapsWalkingRouteUrl(crawl), [crawl]);

  const openStreetViewForStop = (idx: number) => {
    setStreetViewStopIdx(idx);
    setViewMode('streetview');
  };

  return (
    <div className="bg-zinc-950/90 border border-amber-500/35 rounded-3xl overflow-hidden shadow-2xl space-y-0">
      {/* Top Bar */}
      <div className="p-4 sm:p-5 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-900/70">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
            <Navigation className="w-3.5 h-3.5" />
            Gratis Open-Source Route &amp; Straatbeeld
          </div>
          <h4 className="text-base sm:text-lg font-extrabold text-zinc-100 mt-0.5">
            {crawl.title}
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Schakelaar Kaart vs. Open-Source Straatbeeld */}
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-950 border border-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Kaart
            </button>
            <button
              type="button"
              onClick={() => setViewMode('streetview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'streetview'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Straatbeeld
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleGps}
            disabled={gpsLoading}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              useGpsOrigin
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            {gpsLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <LocateFixed className={`w-3.5 h-3.5 ${useGpsOrigin ? 'text-sky-400' : 'text-amber-400'}`} />
            )}
            {useGpsOrigin ? 'GPS Actief ✓' : 'Loop vanaf mijn locatie'}
          </button>

          <a
            href={openStreetMapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 text-xs font-semibold transition-colors"
            title="Open gratis in OpenStreetMap"
          >
            <span>OpenStreetMap</span>
            <ExternalLink className="w-3 h-3 text-amber-400" />
          </a>

          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-medium transition-colors"
            title="Optioneel: open deze wandelroute in de externe Google Maps app"
          >
            <span>Google Maps</span>
            <ExternalLink className="w-3 h-3 text-zinc-500" />
          </a>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 cursor-pointer"
              aria-label="Routebeschrijving sluiten"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* GPS waarschuwing indien nodig */}
      {gpsError && (
        <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/30 text-xs text-amber-300">
          {gpsError}
        </div>
      )}

      {/* Samenvatting balk */}
      {routeData && (
        <div className="px-4 sm:px-5 py-3 bg-zinc-900/40 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5 text-zinc-200 font-bold">
              <Footprints className="w-4 h-4 text-amber-400" />
              <span>{formatDistance(routeData.totalDistanceMeters)} totaal</span>
            </div>
            <div className="flex items-center gap-1.5 text-zinc-200 font-bold">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>ca. {formatDuration(routeData.totalDurationSeconds)} lopen</span>
            </div>
            <div className="flex items-center gap-1.5 text-zinc-400">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>{routeData.stops.length} kroegen in {crawl.city}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadRoute()}
            disabled={isLoading}
            className="inline-flex items-center gap-1 text-zinc-400 hover:text-amber-300 font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Herberekenen
          </button>
        </div>
      )}

      {/* Kaart / Open-Source Straatbeeld + Stap-voor-stap Routebeschrijving */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Linkerzijde: Interactieve Open-Source Kaart OF Open-Source Straatbeeld */}
        <div className="lg:col-span-7 relative border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-900">
          {/* Open-Source Kaart (blijft gemount voor vloeiend schakelen) */}
          <div className={viewMode === 'map' ? 'relative block' : 'hidden'}>
            <div
              ref={mapContainerRef}
              className="w-full h-[320px] sm:h-[410px] z-10"
            />

            {/* Snelknop naar Open-Source Straatbeeld vanaf de kaart */}
            <button
              type="button"
              onClick={() => setViewMode('streetview')}
              className="absolute bottom-3 left-3 z-[400] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950/90 hover:bg-amber-500 text-amber-300 hover:text-zinc-950 border border-amber-500/40 text-xs font-extrabold shadow-xl transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Open-Source Straatbeeld (360°)
            </button>

            {isLoading && (
              <div className="absolute inset-0 z-[500] bg-zinc-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-amber-300 text-xs font-bold">
                <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                <span>Wandelroute &amp; straten berekenen in {crawl.city}...</span>
              </div>
            )}

            {error && !isLoading && (
              <div className="absolute inset-x-4 bottom-14 z-[500] bg-rose-950/90 border border-rose-500/40 rounded-2xl p-3 text-xs text-rose-200 flex items-center justify-between gap-3">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void loadRoute()}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 font-bold text-rose-100 shrink-0 cursor-pointer"
                >
                  Opnieuw
                </button>
              </div>
            )}
          </div>

          {/* Open-Source Straatbeeld (Panoramax · KartaView · Wikimedia Commons) */}
          {viewMode === 'streetview' && (
            <OpenStreetViewPanel
              stops={routeData?.stops || crawl.stops}
              city={crawl.city}
              selectedStopIndex={streetViewStopIdx}
              onSelectStopIndex={(idx) => {
                setStreetViewStopIdx(idx);
                onSelectStopIndex?.(idx);
              }}
              onQuickAddBeerAtLocation={onQuickAddBeerAtLocation}
              onBackToMap={() => setViewMode('map')}
            />
          )}
        </div>

        {/* Rechterzijde: Stap-voor-stap Nederlandse Routebeschrijving */}
        <div className="lg:col-span-5 flex flex-col max-h-[410px] bg-zinc-950">
          {/* Etappe Keuze Pills */}
          {routeData && routeData.legs.length > 0 && (
            <div className="p-3 border-b border-zinc-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setSelectedLegIdx('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedLegIdx === 'all'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                }`}
              >
                Hele route ({routeData.legs.length})
              </button>
              {routeData.legs.map((leg, idx) => {
                const startNum = routeData.startsFromUserLocation ? idx : idx + 1;
                const endNum = routeData.startsFromUserLocation ? idx + 1 : idx + 2;
                const label =
                  routeData.startsFromUserLocation && idx === 0
                    ? '📍 Jij → Stop 1'
                    : `Stop ${startNum} → ${endNum}`;
                return (
                  <button
                    key={leg.index}
                    type="button"
                    onClick={() => setSelectedLegIdx(idx)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedLegIdx === idx
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                    }`}
                  >
                    {label} · {formatDuration(leg.durationSeconds)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Instructie Lijst */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {isLoading && !routeData ? (
              <div className="py-10 text-center text-xs text-zinc-400 space-y-2">
                <Loader2 className="w-5 h-5 animate-spin text-amber-400 mx-auto" />
                <p>Routebeschrijving ophalen...</p>
              </div>
            ) : visibleLegs.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                Voeg minimaal 2 kroegen toe (of schakel GPS in) om een wandelroute te berekenen.
              </div>
            ) : (
              visibleLegs.map((leg) => {
                const targetStopIdx = routeData?.startsFromUserLocation
                  ? leg.index
                  : leg.index + 1;
                const targetStop = routeData?.stops[targetStopIdx];
                const isTargetVisited = targetStop ? visitedStopIds.includes(targetStop.id) : false;

                return (
                  <div
                    key={leg.index}
                    className="rounded-2xl bg-zinc-900/75 border border-zinc-800 overflow-hidden"
                  >
                    {/* Etappe Kop */}
                    <div className="px-3.5 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                          Etappe {leg.index + 1} · {formatDistance(leg.distanceMeters)} ·{' '}
                          {formatDuration(leg.durationSeconds)}
                        </div>
                        <div className="text-xs font-bold text-zinc-100 truncate">
                          {leg.fromName} → {leg.toName}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {targetStop && (
                          <button
                            type="button"
                            onClick={() => openStreetViewForStop(targetStopIdx)}
                            title={`Bekijk open-source straatbeeld bij ${targetStop.pubName}`}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-amber-500/25 text-zinc-200 hover:text-amber-300 border border-zinc-700 text-[11px] font-bold cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5 text-amber-400" />
                            <span className="hidden sm:inline">Straatbeeld</span>
                          </button>
                        )}
                        {targetStop && onQuickAddBeerAtLocation && (
                          <button
                            type="button"
                            onClick={() =>
                              onQuickAddBeerAtLocation(`${targetStop.pubName}, ${crawl.city}`)
                            }
                            title={`Meld bier aan bij ${targetStop.pubName}`}
                            className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 shrink-0 cursor-pointer"
                          >
                            <BeerIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Loopstappen */}
                    <ol className="divide-y divide-zinc-800/70">
                      {leg.steps.map((step, sIdx) => (
                        <li
                          key={sIdx}
                          className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs hover:bg-zinc-900/50 transition-colors"
                        >
                          <div className="mt-0.5">
                            <StepIcon step={step} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-zinc-200 font-medium leading-snug">
                              {step.instruction}
                            </div>
                            {step.distanceMeters > 0 && (
                              <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                                {formatDistance(step.distanceMeters)}
                                {step.durationSeconds >= 30
                                  ? ` · ${formatDuration(step.durationSeconds)}`
                                  : ''}
                              </div>
                            )}
                          </div>
                          {step.maneuverType === 'arrive' && isTargetVisited && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 shrink-0">
                              <Check className="w-3 h-3" /> Bezocht
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
