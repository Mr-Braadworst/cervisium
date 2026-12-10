import React, { useState, useEffect } from 'react';
import { Gift, Calculator, Sparkles, ArrowRight, Compass, Play, Crosshair } from 'lucide-react';
import { GlassDealsFinderView } from './GlassDealsFinderView';
import { BeerCounterView } from './BeerCounterView';
import { PubCrawlView } from './PubCrawlView';
import { GuinnessSplitView } from './GuinnessSplitView';
import {
  ActivePubCrawlState,
  FriendUser,
  GuinnessSplitAttempt,
  PubCrawl,
  PubCrawlInvite,
  PubGlassDeal,
  Tasting,
  UserAccount,
  UserSettings,
} from '../types';

interface ExtrasHubViewProps {
  activeUser: UserAccount;
  deals: PubGlassDeal[];
  onAddDeal?: (deal: PubGlassDeal) => void;
  onUpdateDeals: (deals: PubGlassDeal[]) => void;
  onDeleteDeal: (dealId: string) => void;
  initialTool?: 'overview' | 'pubcrawl' | 'guinness' | 'deals' | 'counter';
  settings?: UserSettings;
  savedPubCrawls: PubCrawl[];
  activePubCrawl: ActivePubCrawlState | null;
  friends: FriendUser[];
  tastings: Tasting[];
  guinnessSplits: GuinnessSplitAttempt[];
  onSaveGuinnessSplit: (attempt: GuinnessSplitAttempt) => void;
  onDeleteGuinnessSplit: (splitId: string) => void;
  pendingCrawlInvites?: PubCrawlInvite[];
  onRespondToCrawlInvite?: (inviteId: string, decision: 'accepted' | 'declined') => Promise<void>;
  respondingCrawlInviteId?: string | null;
  autoShowActiveRoute?: boolean;
  onSavePubCrawl: (crawl: PubCrawl) => void;
  onDeletePubCrawl: (crawlId: string) => void;
  onStartPubCrawl: (crawl: PubCrawl) => void;
  onUpdateActivePubCrawl: (next: ActivePubCrawlState | null) => void;
  onQuickAddBeerAtLocation: (locationName: string) => void;
}

export const ExtrasHubView: React.FC<ExtrasHubViewProps> = ({
  activeUser,
  deals = [],
  onAddDeal,
  onUpdateDeals,
  onDeleteDeal,
  initialTool = 'overview',
  settings,
  savedPubCrawls,
  activePubCrawl,
  friends,
  tastings,
  guinnessSplits = [],
  onSaveGuinnessSplit,
  onDeleteGuinnessSplit,
  pendingCrawlInvites = [],
  onRespondToCrawlInvite,
  respondingCrawlInviteId = null,
  autoShowActiveRoute = false,
  onSavePubCrawl,
  onDeletePubCrawl,
  onStartPubCrawl,
  onUpdateActivePubCrawl,
  onQuickAddBeerAtLocation,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'pubcrawl' | 'guinness' | 'deals' | 'counter'>(
    initialTool === 'deals'
      ? 'deals'
      : initialTool === 'counter'
      ? 'counter'
      : initialTool === 'guinness'
      ? 'guinness'
      : 'pubcrawl'
  );

  useEffect(() => {
    if (initialTool === 'deals') {
      setActiveSubTab('deals');
    } else if (initialTool === 'counter') {
      setActiveSubTab('counter');
    } else if (initialTool === 'guinness') {
      setActiveSubTab('guinness');
    } else if (initialTool === 'pubcrawl') {
      setActiveSubTab('pubcrawl');
    }
  }, [initialTool]);

  useEffect(() => {
    if (autoShowActiveRoute) {
      setActiveSubTab('pubcrawl');
    }
  }, [autoShowActiveRoute]);

  const bestGuinnessScore =
    guinnessSplits.length > 0
      ? Math.max(...guinnessSplits.map((s) => s.score))
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Overzicht van Extra's */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-amber-950/35 border border-stone-800 p-5 sm:p-7 shadow-xl">
        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold uppercase tracking-wider mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                Kroegentocht, Challenges &amp; Tools
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Cervisium Extra&apos;s
              </h2>
              <p className="text-stone-400 text-xs sm:text-sm mt-1 max-w-2xl">
                Plan een kroegentocht op stad of dorp, daag vrienden uit met Guinness Split the G, bekijk actuele bieracties en houd je avond bij met de Bier Counter.
              </p>
            </div>
          </div>

          {/* 4 Overzichtelijke Keuze-tegels */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {/* Tegel 1: Kroegentocht Planner */}
            <button
              type="button"
              onClick={() => setActiveSubTab('pubcrawl')}
              className={`group text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                activeSubTab === 'pubcrawl'
                  ? 'bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/10'
                  : 'bg-stone-950/60 border-stone-800/90 hover:bg-stone-800/60 hover:border-stone-700'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    activeSubTab === 'pubcrawl'
                      ? 'bg-amber-500 text-stone-950 shadow-md'
                      : 'bg-stone-800 text-amber-400 group-hover:bg-stone-700'
                  }`}
                >
                  <Compass className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white">
                      Kroegentocht Planner
                    </h3>
                    {pendingCrawlInvites.length > 0 && (
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500 text-stone-950">
                        {pendingCrawlInvites.length} nieuw
                      </span>
                    )}
                    {activePubCrawl && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500 text-stone-950 flex items-center gap-1">
                        <Play className="w-2.5 h-2.5 fill-current" /> Actief
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                    Genereer een route op stad of dorp, bewerk kroegen en deel met vrienden.
                  </p>
                </div>
              </div>
              <ArrowRight
                className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                  activeSubTab === 'pubcrawl'
                    ? 'text-amber-400 translate-x-0.5'
                    : 'text-stone-600 group-hover:text-stone-400'
                }`}
              />
            </button>

            {/* Tegel 2: Guinness Split the G Challenge */}
            <button
              type="button"
              onClick={() => setActiveSubTab('guinness')}
              className={`group text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                activeSubTab === 'guinness'
                  ? 'bg-[#d4a24c]/15 border-[#d4a24c]/70 shadow-lg shadow-amber-900/20'
                  : 'bg-stone-950/60 border-stone-800/90 hover:bg-stone-800/60 hover:border-stone-700'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    activeSubTab === 'guinness'
                      ? 'bg-[#d4a24c] text-stone-950 shadow-md'
                      : 'bg-stone-800 text-[#e5b863] group-hover:bg-stone-700'
                  }`}
                >
                  <Crosshair className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white">
                      Split the G
                    </h3>
                    {bestGuinnessScore !== null && (
                      <span className="text-xs font-bold text-[#e5b863] tabular-nums">
                        PR {bestGuinnessScore}%
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                    Meet je eerste Guinness-slok met de camera en strijd op het vrienden-scorebord.
                  </p>
                </div>
              </div>
              <ArrowRight
                className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                  activeSubTab === 'guinness'
                    ? 'text-[#e5b863] translate-x-0.5'
                    : 'text-stone-600 group-hover:text-stone-400'
                }`}
              />
            </button>

            {/* Tegel 3: Bier & Kroeg Acties */}
            <button
              type="button"
              onClick={() => setActiveSubTab('deals')}
              className={`group text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                activeSubTab === 'deals'
                  ? 'bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/10'
                  : 'bg-stone-950/60 border-stone-800/90 hover:bg-stone-800/60 hover:border-stone-700'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    activeSubTab === 'deals'
                      ? 'bg-amber-500 text-stone-950 shadow-md'
                      : 'bg-stone-800 text-amber-400 group-hover:bg-stone-700'
                  }`}
                >
                  <Gift className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Bier &amp; Kroeg Acties
                  </h3>
                  <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                    Interactieve kaart met gratis bierglas-acties, proefplankjes en kroegdeals.
                  </p>
                </div>
              </div>
              <ArrowRight
                className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                  activeSubTab === 'deals'
                    ? 'text-amber-400 translate-x-0.5'
                    : 'text-stone-600 group-hover:text-stone-400'
                }`}
              />
            </button>

            {/* Tegel 4: Bier Counter & Rondjes Teller */}
            <button
              type="button"
              onClick={() => setActiveSubTab('counter')}
              className={`group text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                activeSubTab === 'counter'
                  ? 'bg-amber-500/15 border-amber-500/60 shadow-lg shadow-amber-500/10'
                  : 'bg-stone-950/60 border-stone-800/90 hover:bg-stone-800/60 hover:border-stone-700'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    activeSubTab === 'counter'
                      ? 'bg-amber-500 text-stone-950 shadow-md'
                      : 'bg-stone-800 text-amber-400 group-hover:bg-stone-700'
                  }`}
                >
                  <Calculator className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    Bier Counter &amp; Rondjes
                  </h3>
                  <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                    Houd tijdens het stappen je glazen, kosten en geschatte afbraaktijd bij.
                  </p>
                </div>
              </div>
              <ArrowRight
                className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                  activeSubTab === 'counter'
                    ? 'text-amber-400 translate-x-0.5'
                    : 'text-stone-600 group-hover:text-stone-400'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Actieve Sub-weergave */}
      <div className="pt-1">
        {activeSubTab === 'pubcrawl' ? (
          <PubCrawlView
            userName={activeUser.name}
            savedPubCrawls={savedPubCrawls}
            activePubCrawl={activePubCrawl}
            friends={friends}
            pubDeals={deals}
            tastings={tastings}
            pendingInvites={pendingCrawlInvites}
            onRespondToInvite={onRespondToCrawlInvite}
            respondingInviteId={respondingCrawlInviteId}
            autoShowActiveRoute={autoShowActiveRoute}
            onSavePubCrawl={onSavePubCrawl}
            onDeletePubCrawl={onDeletePubCrawl}
            onStartPubCrawl={onStartPubCrawl}
            onUpdateActivePubCrawl={onUpdateActivePubCrawl}
            onQuickAddBeerAtLocation={onQuickAddBeerAtLocation}
          />
        ) : activeSubTab === 'guinness' ? (
          <GuinnessSplitView
            activeUser={activeUser}
            friends={friends}
            tastings={tastings}
            splits={guinnessSplits}
            onSaveSplit={onSaveGuinnessSplit}
            onDeleteSplit={onDeleteGuinnessSplit}
            onQuickAddBeerAtLocation={onQuickAddBeerAtLocation}
          />
        ) : activeSubTab === 'deals' ? (
          <GlassDealsFinderView
            deals={deals}
            onAddDeal={onAddDeal}
            onUpdateDeals={onUpdateDeals}
            onDeleteDeal={onDeleteDeal}
          />
        ) : (
          <BeerCounterView
            activeUser={activeUser}
            defaultPricePerBeer={settings?.defaultBeerPrice}
            defaultGlassSizeCl={settings?.defaultGlassSizeCl}
          />
        )}
      </div>
    </div>
  );
};

