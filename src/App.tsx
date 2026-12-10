import React, { useState, useEffect, useCallback, useRef } from 'react';
import { UserAccount, FriendUser, Category, Beer, Tasting, BeerGlass, PubGlassDeal, UserSettings, PubCrawl, PubCrawlInvite, ActivePubCrawlState, GuinnessSplitAttempt } from './types';
import { FriendsView } from './components/FriendsView';
import { fetchFriendRecords, acceptFriendInvite, fetchFriendsList } from './services/friendsService';
import {
  loadPubCrawlsForUser,
  savePubCrawlsForUser,
  loadActivePubCrawl,
  saveActivePubCrawl,
  syncPubCrawlsToServer,
  deletePubCrawlFromServer,
  decodePubCrawlShareParam,
  fetchPendingPubCrawlInvites,
  respondToPubCrawlInviteApi,
} from './services/pubCrawlService';
import {
  loadGuinnessSplitsForUser,
  saveGuinnessSplitsForUser,
  syncGuinnessSplitsToServer,
  deleteGuinnessSplitFromServer,
} from './services/guinnessSplitService';
import confetti from 'canvas-confetti';
import {
  getActiveUser,
  setActiveUser as persistActiveUser,
  loginUser,
  logoutUser,
  getAllUsers,
  getCategories,
  saveCategories,
  addCategory as addCategoryLocal,
  updateCategory as updateCategoryLocal,
  deleteCategory as deleteCategoryLocal,
  getBeers,
  saveBeers,
  addBeer as addBeerLocal,
  updateBeer as updateBeerLocal,
  deleteBeer as deleteBeerLocal,
  getTastings,
  saveTastings,
  addTasting as addTastingLocal,
  updateTasting as updateTastingLocal,
  deleteTasting as deleteTastingLocal,
  getGlasses,
  saveGlasses,
  addGlass as addGlassLocal,
  updateGlass as updateGlassLocal,
  deleteGlass as deleteGlassLocal,
  loadSampleCraftData,
  getUserSettings,
  saveUserSettings,
  DEFAULT_USER_SETTINGS,
  ImportedBackupPayload,
  syncUserWithServerDatabase,
  pushUserRecordsToServerNow,
  clearServerCollectionsNow,
  deleteUserAccountCompletely,
  registerKnownUserLocally,
} from './services/storage';

import {
  subscribeToCategories,
  addCategoryFirestore,
  updateCategoryFirestore,
  deleteCategoryFirestore,
  subscribeToBeers,
  addBeerFirestore,
  updateBeerFirestore,
  deleteBeerFirestore,
  subscribeToTastings,
  addTastingFirestore,
  deleteTastingFirestore,
  updateTastingFirestore,
  subscribeToGlasses,
  addGlassFirestore,
  updateGlassFirestore,
  deleteGlassFirestore,
  subscribeToPubDeals,
  savePubDealFirestore,
  deletePubDealFirestore,
  syncUserProfileFirestore,
  fetchAndSyncGoogleUserProfile,
  subscribeToUserProfile,
  syncImportedDataToFirestore,
} from './services/firestoreService';

import {
  getStoredPubDeals,
  saveStoredPubDeals,
} from './services/glassDealsService';

import { auth, onAuthStateChanged, signOut } from './firebase';

import { Navbar, NavTab } from './components/Navbar';
import { DashboardView } from './components/DashboardView';
import { BeerListView } from './components/BeerListView';
import { TopRankingsView } from './components/TopRankingsView';
import { CategoriesView } from './components/CategoriesView';
import { BeerModal } from './components/BeerModal';
import { BeerDetailModal } from './components/BeerDetailModal';
import { AccountModal } from './components/AccountModal';
import { LoginScreen } from './components/LoginScreen';
import { LandingPage } from './components/LandingPage';
import { AddTastingModal } from './components/AddTastingModal';
import { BeerGlassesView } from './components/BeerGlassesView';
import { ExtrasHubView } from './components/ExtrasHubView';
import { SettingsView } from './components/SettingsView';
import { AdminPanelView } from './components/AdminPanelView';
import { AgeGateModal, isAgeVerified } from './components/AgeGateModal';
import { LegalPrivacyModal, LegalTab } from './components/LegalPrivacyModal';
import { isSuperAdmin, AdminUserSummary } from './services/adminService';
import { setLanguagePreference } from './utils/i18n';
import { getCanonicalUserIdForEmail } from './utils/security';
import { useAppVersion } from './version';
import { Eye, ShieldCheck, ArrowLeft, Users, UserPlus, CheckCircle2, X, Compass, MapPin, Plus, Bell, Check } from 'lucide-react';

function isClientFirestoreEnabled(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
  return env.VITE_USE_FIRESTORE === 'true';
}

export default function App() {
  const [authenticatedUser, setAuthenticatedUser] = useState<UserAccount | null>(() => getActiveUser());
  const [activeUser, setActiveUserState] = useState<UserAccount | null>(() => getActiveUser());
  const [userSettings, setUserSettings] = useState<UserSettings>(() =>
    activeUser ? getUserSettings(activeUser.id) : DEFAULT_USER_SETTINGS
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    activeUser ? getCategories(activeUser.id) : []
  );
  const [beers, setBeers] = useState<Beer[]>(() =>
    activeUser ? getBeers(activeUser.id) : []
  );
  const [tastings, setTastings] = useState<Tasting[]>(() =>
    activeUser ? getTastings(activeUser.id) : []
  );
  const [glasses, setGlasses] = useState<BeerGlass[]>(() =>
    activeUser ? getGlasses(activeUser.id) : []
  );
  const [ageVerified, setAgeVerified] = useState<boolean>(() => isAgeVerified());
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [pubDeals, setPubDeals] = useState<PubGlassDeal[]>(() => getStoredPubDeals());
  const [savedPubCrawls, setSavedPubCrawls] = useState<PubCrawl[]>(() =>
    activeUser ? loadPubCrawlsForUser(activeUser.id) : []
  );
  const [activePubCrawl, setActivePubCrawl] = useState<ActivePubCrawlState | null>(() =>
    activeUser ? loadActivePubCrawl(activeUser.id) : null
  );
  const [guinnessSplits, setGuinnessSplits] = useState<GuinnessSplitAttempt[]>(() =>
    activeUser ? loadGuinnessSplitsForUser(activeUser.id) : []
  );
  const [friendsList, setFriendsList] = useState<FriendUser[]>([]);
  const [pendingCrawlInvites, setPendingCrawlInvites] = useState<PubCrawlInvite[]>([]);
  const [respondingCrawlInviteId, setRespondingCrawlInviteId] = useState<string | null>(null);
  const [autoShowActiveRoute, setAutoShowActiveRoute] = useState<boolean>(false);
  const [beerModalInitialLocation, setBeerModalInitialLocation] = useState<string>('');
  const { appVersion, versionDate } = useAppVersion();

  // Navigation tab (starts on the user's configured defaultStartTab)
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    activeUser ? getUserSettings(activeUser.id).defaultStartTab : 'dashboard'
  );

  // Modals
  const [beerModalOpen, setBeerModalOpen] = useState(false);
  const [editingBeer, setEditingBeer] = useState<Beer | null>(null);
  const [selectedBeer, setSelectedBeer] = useState<Beer | null>(null);
  const [tastingBeer, setTastingBeer] = useState<Beer | null>(null);
  const [editingTasting, setEditingTasting] = useState<Tasting | null>(null);
  const [prefillTastingDraft, setPrefillTastingDraft] = useState<Partial<Tasting> | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  // Vrienden-weergave modus (wanneer je de bierlijst van een vriend bekijkt)
  const [viewingFriend, setViewingFriend] = useState<{
    friend: { id: string; name: string; email: string; avatarUrl?: string };
    beers: Beer[];
    tastings: Tasting[];
    categories: Category[];
    glasses: BeerGlass[];
  } | null>(null);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);
  const [friendAddedToast, setFriendAddedToast] = useState<{
    friendId: string;
    friendName: string;
    friendEmail?: string;
    friendAvatar?: string;
    message: string;
  } | null>(null);
  const notifiedFriendsRef = useRef<Record<string, number>>({});
  const [showLoginScreen, setShowLoginScreen] = useState<boolean>(false);
  const [loginInitialMode, setLoginInitialMode] = useState<'login' | 'register'>('login');
  const [lockedAccountNotice, setLockedAccountNotice] = useState<string | null>(null);

  const triggerFriendAddedToast = useCallback(
    (
      friend: { id: string; name: string; email?: string; avatarUrl?: string; connectedAt?: string },
      customMessage?: string
    ) => {
      if (!friend?.id || !friend?.name) return;
      const now = Date.now();
      const connectedTs = friend.connectedAt ? new Date(friend.connectedAt).getTime() : now;
      const effectiveTs = Number.isFinite(connectedTs) ? Math.max(now, connectedTs) : now;

      notifiedFriendsRef.current[friend.id] = effectiveTs;
      if (activeUser?.id) {
        try {
          const storageKey = `bierlog_notified_friends_${activeUser.id}`;
          const existingRaw = localStorage.getItem(storageKey);
          const existingMap = existingRaw ? (JSON.parse(existingRaw) as Record<string, number>) : {};
          existingMap[friend.id] = effectiveTs;
          localStorage.setItem(storageKey, JSON.stringify(existingMap));
        } catch {}
      }

      setFriendAddedToast({
        friendId: friend.id,
        friendName: friend.name,
        friendEmail: friend.email,
        friendAvatar: friend.avatarUrl,
        message: customMessage || `Je bent nu gekoppeld met ${friend.name}!`,
      });

      try {
        confetti({
          particleCount: 50,
          spread: 65,
          origin: { y: 0.18 },
        });
      } catch {}

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cervisium:friends-updated', { detail: { friend } }));
      }
    },
    [activeUser?.id]
  );

  // Verberg de tijdelijke vriend-melding automatisch na 5,5 seconden
  useEffect(() => {
    if (!friendAddedToast) return;
    const timer = setTimeout(() => {
      setFriendAddedToast(null);
    }, 5500);
    return () => clearTimeout(timer);
  }, [friendAddedToast]);

  useEffect(() => {
    if (!friendNotice) return;
    const timer = setTimeout(() => {
      setFriendNotice(null);
    }, 5500);
    return () => clearTimeout(timer);
  }, [friendNotice]);

  // Controleer op de achtergrond of de andere partij jou net als vriend heeft toegevoegd (bijv. via QR-scan of link)
  useEffect(() => {
    if (!activeUser?.id) return;
    const userId = activeUser.id;
    const storageKey = `bierlog_notified_friends_${userId}`;
    let hasLoadedInitialBaseline = false;

    try {
      const savedRaw = localStorage.getItem(storageKey);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as Record<string, number>;
        if (parsed && typeof parsed === 'object') {
          notifiedFriendsRef.current = { ...parsed };
          hasLoadedInitialBaseline = true;
        }
      } else {
        notifiedFriendsRef.current = {};
      }
    } catch {
      notifiedFriendsRef.current = {};
    }

    let cancelled = false;

    const checkIncomingFriendships = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const list = await fetchFriendsList();
      if (cancelled || !Array.isArray(list)) return;
      setFriendsList(list);

      const now = Date.now();
      const map = { ...notifiedFriendsRef.current };
      let mapUpdated = false;

      for (const f of list) {
        if (!f?.id) continue;
        const connMs = f.connectedAt ? new Date(f.connectedAt).getTime() : 0;
        const validConnMs = Number.isFinite(connMs) && connMs > 0 ? connMs : now;
        const prevSeenMs = map[f.id] || 0;

        const isRecentlyConnected = Math.abs(now - validConnMs) <= 45_000;
        const isBrandNewAfterBaseline = hasLoadedInitialBaseline && !prevSeenMs;
        const isReconnectedAfterSeen = prevSeenMs > 0 && validConnMs > prevSeenMs + 3000 && isRecentlyConnected;

        if (isBrandNewAfterBaseline || isReconnectedAfterSeen || (!hasLoadedInitialBaseline && isRecentlyConnected && !prevSeenMs)) {
          map[f.id] = Math.max(now, validConnMs);
          mapUpdated = true;
          triggerFriendAddedToast(f, `${f.name} heeft je toegevoegd als vriend!`);
        } else if (!prevSeenMs) {
          map[f.id] = validConnMs;
          mapUpdated = true;
        }
      }

      hasLoadedInitialBaseline = true;
      if (mapUpdated) {
        notifiedFriendsRef.current = map;
        try {
          localStorage.setItem(storageKey, JSON.stringify(map));
        } catch {}
      }
    };

    void checkIncomingFriendships();
    const intervalMs = activeTab === 'friends' ? 3000 : 6000;
    const intervalId = setInterval(checkIncomingFriendships, intervalMs);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [activeUser?.id, activeTab, triggerFriendAddedToast]);

  // Controleer op inkomende kroegentocht-uitnodigingen van vrienden (zodat ontvanger direct een melding ziet)
  useEffect(() => {
    if (!activeUser?.id) {
      setPendingCrawlInvites([]);
      return;
    }
    let cancelled = false;

    const loadInvites = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const list = await fetchPendingPubCrawlInvites();
      if (!cancelled) {
        setPendingCrawlInvites(list);
      }
    };

    void loadInvites();
    const intervalId = setInterval(loadInvites, 5000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [activeUser?.id]);

  // Verwerk inkomende uitnodigingslink in de URL (?invite=... of ?friend=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('invite') || params.get('friend');

    if (inviteCode) {
      if (activeUser) {
        acceptFriendInvite(inviteCode).then((res) => {
          if (res.success) {
            if (res.friend) {
              triggerFriendAddedToast(res.friend, `Je bent nu gekoppeld met ${res.friend.name}!`);
            } else {
              setFriendNotice(res.message);
            }
            setActiveTab('friends');
          } else if (res.message) {
            setFriendNotice(res.message);
          }
          window.history.replaceState({}, document.title, window.location.pathname);
        });
      } else {
        try {
          localStorage.setItem('bierlog_pending_invite', inviteCode);
        } catch {}
      }
    }

    const sharedCrawlParam = params.get('crawl');
    if (sharedCrawlParam) {
      const decoded = decodePubCrawlShareParam(sharedCrawlParam);
      if (decoded) {
        if (activeUser) {
          const currentCrawls = loadPubCrawlsForUser(activeUser.id);
          const nextCrawls = [decoded, ...currentCrawls.filter((c) => c.id !== decoded.id)];
          savePubCrawlsForUser(activeUser.id, nextCrawls);
          setSavedPubCrawls(nextCrawls);
          void syncPubCrawlsToServer(nextCrawls);
          setFriendNotice(`🍻 Kroegentocht "${decoded.title}" (${decoded.city}) is toegevoegd aan jouw kroegentochten!`);
          setActiveTab('extras');
          window.history.replaceState({}, document.title, window.location.pathname);
        } else {
          try {
            localStorage.setItem('bierlog_pending_crawl', sharedCrawlParam);
          } catch {}
        }
      }
    }
  }, [activeUser, triggerFriendAddedToast]);

  // Verwerk bewaarde uitnodiging of gedeelde kroegentocht nadat gebruiker is ingelogd
  useEffect(() => {
    if (!activeUser) return;
    try {
      const pending = localStorage.getItem('bierlog_pending_invite');
      if (pending) {
        localStorage.removeItem('bierlog_pending_invite');
        acceptFriendInvite(pending).then((res) => {
          if (res.success) {
            if (res.friend) {
              triggerFriendAddedToast(res.friend, `Je bent nu gekoppeld met ${res.friend.name}!`);
            } else {
              setFriendNotice(res.message);
            }
            setActiveTab('friends');
          }
        });
      }
      const pendingCrawl = localStorage.getItem('bierlog_pending_crawl');
      if (pendingCrawl) {
        localStorage.removeItem('bierlog_pending_crawl');
        const decoded = decodePubCrawlShareParam(pendingCrawl);
        if (decoded) {
          const currentCrawls = loadPubCrawlsForUser(activeUser.id);
          const nextCrawls = [decoded, ...currentCrawls.filter((c) => c.id !== decoded.id)];
          savePubCrawlsForUser(activeUser.id, nextCrawls);
          setSavedPubCrawls(nextCrawls);
          void syncPubCrawlsToServer(nextCrawls);
          setFriendNotice(`🍻 Kroegentocht "${decoded.title}" (${decoded.city}) is opgeslagen!`);
          setActiveTab('extras');
        }
      }
    } catch {}
  }, [activeUser, triggerFriendAddedToast]);

  // Sync state when active user changes
  const reloadDataForUser = useCallback((user: UserAccount) => {
    const cats = getCategories(user.id);
    const userBeers = getBeers(user.id);
    const userTastings = getTastings(user.id);
    const userGlasses = getGlasses(user.id);
    const loadedSettings = getUserSettings(user.id);
    const loadedCrawls = loadPubCrawlsForUser(user.id);
    const loadedActiveCrawl = loadActivePubCrawl(user.id);
    const loadedSplits = loadGuinnessSplitsForUser(user.id);
    setCategories(cats);
    setBeers(userBeers);
    setTastings(userTastings);
    setGlasses(userGlasses);
    setUserSettings(loadedSettings);
    setSavedPubCrawls(loadedCrawls);
    setActivePubCrawl(loadedActiveCrawl);
    setGuinnessSplits(loadedSplits);
  }, []);

  const handleSaveGuinnessSplit = useCallback(
    (attempt: GuinnessSplitAttempt) => {
      if (!activeUser) return;
      setGuinnessSplits((prev) => {
        const next = [
          { ...attempt, userId: activeUser.id },
          ...prev.filter((item) => item.id !== attempt.id),
        ];
        saveGuinnessSplitsForUser(activeUser.id, next);
        void syncGuinnessSplitsToServer(next);
        return next;
      });
    },
    [activeUser]
  );

  const handleDeleteGuinnessSplit = useCallback(
    (splitId: string) => {
      if (!activeUser) return;
      setGuinnessSplits((prev) => {
        const next = prev.filter((item) => item.id !== splitId);
        saveGuinnessSplitsForUser(activeUser.id, next);
        void deleteGuinnessSplitFromServer(splitId);
        return next;
      });
    },
    [activeUser]
  );

  const handleSavePubCrawl = useCallback(
    (crawl: PubCrawl) => {
      if (!activeUser) return;
      setSavedPubCrawls((prev) => {
        const exists = prev.some((c) => c.id === crawl.id);
        const next = exists
          ? prev.map((c) => (c.id === crawl.id ? { ...crawl, userId: activeUser.id } : c))
          : [{ ...crawl, userId: activeUser.id }, ...prev];
        savePubCrawlsForUser(activeUser.id, next);
        void syncPubCrawlsToServer(next);
        return next;
      });
    },
    [activeUser]
  );

  const handleDeletePubCrawl = useCallback(
    (crawlId: string) => {
      if (!activeUser) return;
      setSavedPubCrawls((prev) => {
        const next = prev.filter((c) => c.id !== crawlId);
        savePubCrawlsForUser(activeUser.id, next);
        void deletePubCrawlFromServer(crawlId);
        return next;
      });
      setActivePubCrawl((prev) => {
        if (prev?.pubCrawl.id === crawlId) {
          saveActivePubCrawl(activeUser.id, null);
          return null;
        }
        return prev;
      });
    },
    [activeUser]
  );

  const handleStartPubCrawl = useCallback(
    (crawl: PubCrawl) => {
      if (!activeUser) return;
      const nextState: ActivePubCrawlState = {
        pubCrawl: crawl,
        currentStopIndex: 0,
        visitedStopIds: [],
        startedAt: new Date().toISOString(),
      };
      setActivePubCrawl(nextState);
      saveActivePubCrawl(activeUser.id, nextState);
    },
    [activeUser]
  );

  const handleUpdateActivePubCrawl = useCallback(
    (next: ActivePubCrawlState | null) => {
      if (!activeUser) return;
      setActivePubCrawl(next);
      saveActivePubCrawl(activeUser.id, next);
      if (!next) {
        setAutoShowActiveRoute(false);
      }
    },
    [activeUser]
  );

  const handleRespondToCrawlInvite = useCallback(
    async (inviteId: string, decision: 'accepted' | 'declined') => {
      if (!activeUser) return;
      setRespondingCrawlInviteId(inviteId);
      try {
        const res = await respondToPubCrawlInviteApi(inviteId, decision);
        if (res.ok) {
          setPendingCrawlInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
          if (decision === 'accepted' && res.pubCrawl) {
            const acceptedCrawl: PubCrawl = {
              ...res.pubCrawl,
              userId: activeUser.id,
            };
            setSavedPubCrawls((prev) => {
              const next = [acceptedCrawl, ...prev.filter((c) => c.id !== acceptedCrawl.id)];
              savePubCrawlsForUser(activeUser.id, next);
              return next;
            });
            setFriendNotice(
              `🍻 Kroegentocht "${acceptedCrawl.title}" (${acceptedCrawl.city}) geaccepteerd en opgeslagen bij je kroegentochten!`
            );
            try {
              confetti({
                particleCount: 45,
                spread: 60,
                origin: { y: 0.2 },
              });
            } catch {}
          } else {
            setFriendNotice('Kroegentocht uitnodiging afgewezen.');
          }
        } else {
          setFriendNotice(res.message);
        }
      } finally {
        setRespondingCrawlInviteId(null);
      }
    },
    [activeUser]
  );

  const handleQuickAddBeerAtLocation = useCallback(
    (locationName: string) => {
      if (viewingFriend) return;
      setEditingBeer(null);
      setBeerModalInitialLocation(locationName);
      setBeerModalOpen(true);
    },
    [viewingFriend]
  );

  // Pas Licht Modus (White Thema) direct toe op het document
  useEffect(() => {
    const isLight = Boolean(activeUser && userSettings.lightMode);
    document.documentElement.classList.toggle('light-mode', isLight);
    document.body.classList.toggle('light-mode', isLight);
  }, [activeUser, userSettings.lightMode]);

  // Pas de gekozen taalvoorkeur ('auto' of handmatig gekozen taal) direct toe op het document
  useEffect(() => {
    setLanguagePreference(userSettings.language || 'auto');
  }, [userSettings.language]);

  // Listen to Firebase Auth state (Zero-Trust: synchroniseert met echte Google Auth sessie)
  const [firebaseUid, setFirebaseUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const cleanEmail = (fbUser.email || '').trim().toLowerCase();
        const canonicalId = (cleanEmail && getCanonicalUserIdForEmail(cleanEmail)) || fbUser.uid;
        setFirebaseUid(canonicalId);
        const stored = getActiveUser();
        const defaultName =
          (fbUser.displayName && fbUser.displayName.trim()) ||
          cleanEmail.split('@')[0] ||
          'Bierliefhebber';

        const initialAccount: UserAccount = {
          id: canonicalId,
          name:
            stored && stored.id === canonicalId && stored.name
              ? stored.name
              : defaultName,
          googleName: defaultName,
          email: cleanEmail || 'gebruiker@bierlog.nl',
          avatarUrl: fbUser.photoURL || undefined,
          createdAt: stored?.createdAt || new Date().toISOString(),
        };
        loginUser(initialAccount);
        setAuthenticatedUser(initialAccount);
        setActiveUserState(initialAccount);
        reloadDataForUser(initialAccount);

        // Synchroniseer Firebase ID-token met de server-sessie en voeg lokale + server-collecties samen
        let targetAccount = initialAccount;
        try {
          const idToken = await fbUser.getIdToken();
          const authRes = await fetch('/api/auth/google', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: idToken }),
          });
          if (authRes.status === 403) {
            const errData = (await authRes.json().catch(() => ({}))) as {
              error?: string;
              accountScheduledForDeletion?: boolean;
            };
            if (errData?.accountScheduledForDeletion) {
              try {
                await signOut(auth);
              } catch {
                // ignore
              }
              logoutUser();
              setAuthenticatedUser(null);
              setActiveUserState(null);
              setLockedAccountNotice(
                errData.error ||
                  'Je profiel is geblokkeerd en staat ingepland voor verwijdering. Je hebt geen toegang meer tot je account.'
              );
              setShowLoginScreen(true);
              return;
            }
          }
          if (authRes.ok) {
            const authData = (await authRes.json()) as { user?: UserAccount };
            if (authData?.user?.id) {
              targetAccount = {
                id: authData.user.id,
                name: authData.user.name || initialAccount.name,
                googleName: authData.user.googleName || initialAccount.googleName,
                email: authData.user.email || initialAccount.email,
                role: authData.user.role,
                avatarUrl: authData.user.avatarUrl || initialAccount.avatarUrl,
                createdAt: authData.user.createdAt || initialAccount.createdAt,
              };
            }
          }
          setLockedAccountNotice(null);
          loginUser(targetAccount);
          await syncUserWithServerDatabase(targetAccount);
          const refreshed = getActiveUser() || targetAccount;
          setAuthenticatedUser(refreshed);
          setActiveUserState(refreshed);
          reloadDataForUser(refreshed);
        } catch {
          // Negeer als server-sync tijdelijk niet bereikbaar is
        }

        if (isClientFirestoreEnabled()) {
          const syncedAccount = await fetchAndSyncGoogleUserProfile(fbUser, targetAccount || stored);
          const finalAccount: UserAccount = {
            ...syncedAccount,
            id: targetAccount.id || syncedAccount.id,
            role: targetAccount.role || syncedAccount.role,
          };
          loginUser(finalAccount);
          setAuthenticatedUser(finalAccount);
          setActiveUserState(finalAccount);
          reloadDataForUser(finalAccount);
        }
      } else {
        setFirebaseUid(null);
        // Controleer of er een actieve server-sessie (HttpOnly cookie) bestaat
        try {
          const res = await fetch('/api/me', {
            method: 'GET',
            credentials: 'include',
          });
          if (res.status === 403) {
            const errData = (await res.json().catch(() => ({}))) as {
              error?: string;
              accountScheduledForDeletion?: boolean;
            };
            if (errData?.accountScheduledForDeletion) {
              logoutUser();
              setAuthenticatedUser(null);
              setActiveUserState(null);
              setLockedAccountNotice(
                errData.error ||
                  'Je profiel is geblokkeerd en staat ingepland voor verwijdering. Je hebt geen toegang meer tot je account.'
              );
              setShowLoginScreen(true);
              return;
            }
          }
          if (res.ok) {
            const data = await res.json();
            if (data?.user?.id) {
              const serverAccount: UserAccount = {
                id: data.user.id,
                name: data.user.name || 'Bierliefhebber',
                googleName: data.user.googleName,
                email: data.user.email || '',
                role: data.user.role,
                avatarUrl: data.user.avatarUrl,
                createdAt: data.user.createdAt || new Date().toISOString(),
              };
              setLockedAccountNotice(null);
              loginUser(serverAccount);
              await syncUserWithServerDatabase(serverAccount);
              setAuthenticatedUser(serverAccount);
              setActiveUserState(serverAccount);
              reloadDataForUser(serverAccount);
              return;
            }
          }
        } catch {
          // Server niet bereikbaar of geen actieve sessie
        }

        logoutUser();
        setAuthenticatedUser(null);
        setActiveUserState(null);
      }
    });

    return () => unsubAuth();
  }, [reloadDataForUser]);

  // Controleer periodiek of een actief (niet-admin) profiel tussentijds door de beheerder is geblokkeerd voor verwijdering
  useEffect(() => {
    if (!authenticatedUser || isSuperAdmin(authenticatedUser)) return;
    let cancelled = false;

    const verifyNotLocked = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/me', {
          method: 'GET',
          credentials: 'include',
        });
        if (cancelled) return;
        if (res.status === 403) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
            accountScheduledForDeletion?: boolean;
          };
          if (errData?.accountScheduledForDeletion) {
            try {
              if (auth?.currentUser) {
                await signOut(auth);
              }
            } catch {
              // ignore
            }
            logoutUser();
            setAuthenticatedUser(null);
            setActiveUserState(null);
            setLockedAccountNotice(
              errData.error ||
                'Je profiel is geblokkeerd en staat ingepland voor verwijdering. Je hebt geen toegang meer tot je account.'
            );
            setShowLoginScreen(true);
          }
        }
      } catch {
        // Negeer netwerkfout
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyNotLocked();
      }
    };

    const intervalId = setInterval(() => {
      void verifyNotLocked();
    }, 30_000);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authenticatedUser]);

  // Firestore Real-Time Subscriptions voor de eigen gebruiker OF wanneer de geverifieerde Admin meekijkt met een andere gebruiker
  useEffect(() => {
    if (!isClientFirestoreEnabled()) return;

    const canSubscribe =
      Boolean(activeUser && firebaseUid) &&
      (activeUser!.id === firebaseUid || isSuperAdmin(authenticatedUser));
    if (!canSubscribe || !activeUser) return;

    const isImpersonating = Boolean(
      authenticatedUser && activeUser.id !== authenticatedUser.id
    );

    const unsubCategories = subscribeToCategories(activeUser.id, (remoteCats) => {
      if (remoteCats.length > 0 || isImpersonating) {
        setCategories(remoteCats);
        if (!isImpersonating) {
          saveCategories(activeUser.id, remoteCats);
        }
      }
    });

    const unsubBeers = subscribeToBeers(activeUser.id, (remoteBeers) => {
      if (remoteBeers.length > 0 || isImpersonating) {
        setBeers(remoteBeers);
        if (!isImpersonating) {
          saveBeers(activeUser.id, remoteBeers);
        }
      }
    });

    const unsubTastings = subscribeToTastings(activeUser.id, (remoteTastings) => {
      if (remoteTastings.length > 0 || isImpersonating) {
        setTastings(remoteTastings);
        if (!isImpersonating) {
          saveTastings(activeUser.id, remoteTastings);
        }
      }
    });

    const unsubGlasses = subscribeToGlasses(activeUser.id, (remoteGlasses) => {
      if (remoteGlasses.length > 0 || isImpersonating) {
        setGlasses(remoteGlasses);
        if (!isImpersonating) {
          saveGlasses(activeUser.id, remoteGlasses);
        }
      }
    });

    const unsubPubDeals = subscribeToPubDeals(activeUser.id, (remoteDeals) => {
      const stored = getStoredPubDeals();
      if (remoteDeals.length > 0) {
        // Merge remote custom/updated deals with stored deals
        const remoteMap = new Map(remoteDeals.map((d) => [d.id, d]));
        const merged = [
          ...remoteDeals,
          ...stored.filter((s) => !remoteMap.has(s.id)),
        ];
        setPubDeals(merged);
        saveStoredPubDeals(merged);
      } else {
        setPubDeals(stored);
      }
    });

    const unsubProfile = subscribeToUserProfile(activeUser.id, (profileUpdates) => {
      setActiveUserState((prev) => {
        if (!prev || prev.id !== activeUser.id) return prev;
        const next: UserAccount = { ...prev, ...profileUpdates };
        if (!isImpersonating) {
          persistActiveUser(next);
          setAuthenticatedUser(next);
        }
        return next;
      });
    });

    return () => {
      unsubProfile();
      unsubCategories();
      unsubBeers();
      unsubTastings();
      unsubGlasses();
      unsubPubDeals();
    };
  }, [activeUser?.id, firebaseUid, authenticatedUser?.id]);

  const handleLogin = (user: UserAccount) => {
    if (!user || !user.id) return;
    loginUser(user);
    setAuthenticatedUser(user);
    setActiveUserState(user);
    reloadDataForUser(user);
    syncUserWithServerDatabase(user)
      .then(() => {
        const refreshed = getActiveUser() || user;
        setAuthenticatedUser(refreshed);
        setActiveUserState(refreshed);
        reloadDataForUser(refreshed);
      })
      .catch(() => {});
    if (isClientFirestoreEnabled() && auth.currentUser && auth.currentUser.uid === user.id) {
      syncUserProfileFirestore(user).catch((e) =>
        console.warn('User profile sync notice:', e)
      );
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore server logout errors
    }
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Firebase signout warning:', e);
    }
    logoutUser();
    setAuthenticatedUser(null);
    setActiveUserState(null);
    setCategories([]);
    setBeers([]);
    setTastings([]);
    setSelectedBeer(null);
    setBeerModalOpen(false);
    setTastingBeer(null);
  };

  const handleSwitchUser = (newUser: UserAccount) => {
    const fbUser = auth.currentUser;
    const isOwnSession = Boolean(
      (fbUser && fbUser.uid === newUser.id) ||
        (authenticatedUser && authenticatedUser.id === newUser.id)
    );
    if (!isOwnSession && !isSuperAdmin(authenticatedUser)) {
      return;
    }
    if (isOwnSession) {
      persistActiveUser(newUser);
      setAuthenticatedUser(newUser);
    }
    setActiveUserState(newUser);
    reloadDataForUser(newUser);
    if (fbUser && fbUser.uid === newUser.id) {
      syncUserProfileFirestore(newUser).catch((e) =>
        console.warn('User profile sync notice:', e)
      );
    }
  };

  const handleUpdateUserProfile = async (updatedUser: UserAccount) => {
    const fbUser = auth.currentUser;
    const isOwnSession = Boolean(
      (fbUser && fbUser.uid === updatedUser.id) ||
        (authenticatedUser && authenticatedUser.id === updatedUser.id)
    );
    if (!isOwnSession && !isSuperAdmin(authenticatedUser)) {
      return;
    }
    setActiveUserState(updatedUser);
    if (isOwnSession && (!authenticatedUser || authenticatedUser.id === updatedUser.id)) {
      persistActiveUser(updatedUser);
      setAuthenticatedUser(updatedUser);
    }
    if (isOwnSession) {
      fetch('/api/me/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: updatedUser.name, avatarUrl: updatedUser.avatarUrl }),
      }).catch(() => {});
    }
    if (fbUser && fbUser.uid === updatedUser.id) {
      try {
        await syncUserProfileFirestore(updatedUser);
      } catch (e) {
        console.warn('User profile sync notice:', e);
      }
    }
  };

  // Admin: Bekijk de volledige website zoals een geselecteerde gebruiker deze ziet
  const handleViewAsUser = (summary: AdminUserSummary) => {
    if (!isSuperAdmin(authenticatedUser)) return;
    registerKnownUserLocally(summary.user);
    setActiveUserState(summary.user);
    setCategories(summary.categories);
    setBeers(summary.beers);
    setTastings(summary.tastings);
    setGlasses(summary.glasses);
    setUserSettings(getUserSettings(summary.user.id));
    setSelectedBeer(null);
    setActiveTab('dashboard');
  };

  const handleStopViewingAsUser = (returnTab: NavTab = 'admin') => {
    if (!authenticatedUser) return;
    persistActiveUser(authenticatedUser);
    setActiveUserState(authenticatedUser);
    reloadDataForUser(authenticatedUser);
    setSelectedBeer(null);
    setActiveTab(returnTab);
  };

  // Add or update category
  const handleAddCategory = async (name: string, color?: string, description?: string): Promise<Category> => {
    if (!activeUser || viewingFriend) throw new Error('No user or viewing friend');
    const catColor = color || '#f59e0b';
    const localCat = addCategoryLocal(activeUser.id, name, catColor, description);
    setCategories((prev) => [...prev, localCat]);

    try {
      await addCategoryFirestore(activeUser.id, name, catColor, description);
    } catch (e) {
      console.warn('Firestore category sync fallback to local:', e);
    }
    return localCat;
  };

  const handleUpdateCategory = async (id: string, name: string, color: string, description?: string) => {
    if (!activeUser || viewingFriend) return;
    const updated = updateCategoryLocal(activeUser.id, id, name, color, description);
    if (updated) {
      setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
    }
    try {
      await updateCategoryFirestore(activeUser.id, id, name, color, description);
    } catch (e) {
      console.warn('Firestore category update fallback to local:', e);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!activeUser || viewingFriend) return;
    deleteCategoryLocal(activeUser.id, id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
    try {
      await deleteCategoryFirestore(activeUser.id, id);
    } catch (e) {
      console.warn('Firestore category delete fallback to local:', e);
    }
  };

  // Preset categories suggestion loader
  const handleLoadPresetSuggestions = () => {
    if (!activeUser || viewingFriend) return;
    const presets = [
      { name: 'IPA (India Pale Ale)', color: '#f59e0b', desc: 'Hoppig, fris en bitter' },
      { name: 'Tripel', color: '#eab308', desc: 'Goudblond, krachtig en kruidig' },
      { name: 'Blond', color: '#10b981', desc: 'Toegankelijk en fris moutig' },
      { name: 'Stout / Porter', color: '#78350f', desc: 'Donker met koffie- en chocoladetonen' },
      { name: 'Geuze / Zuur', color: '#06b6d4', desc: 'Spontane gisting, complex en friszuur' },
    ];
    presets.forEach((p) => {
      handleAddCategory(p.name, p.color, p.desc);
    });
  };

  // Beers CRUD
  const handleSaveBeer = async (
    beerData: Omit<Beer, 'id' | 'userId' | 'dateAdded'>,
    tastingData: { rating: number; notes?: string; location?: string; servingType?: 'tap' | 'fles' | 'blik'; date: string }
  ) => {
    if (!activeUser || viewingFriend) return;

    if (editingBeer) {
      // Just edit beer profile info
      const updated = updateBeerLocal(activeUser.id, editingBeer.id, beerData);
      if (updated) {
        setBeers((prev) => prev.map((b) => (b.id === editingBeer.id ? updated : b)));
        if (selectedBeer?.id === editingBeer.id) {
          setSelectedBeer(updated);
        }
      }
      try {
        await updateBeerFirestore(activeUser.id, editingBeer.id, beerData);
      } catch (e) {
        console.warn('Firestore beer update fallback:', e);
      }

      // Also update the corresponding tasting so rating, notes, location, and date changes are saved
      const beerTastings = tastings
        .filter((t) => t.beerId === editingBeer.id)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (beerTastings.length > 0) {
        const targetTasting = beerTastings[0];
        const tastingUpdates: Partial<Tasting> = {
          beerId: editingBeer.id,
          rating: tastingData.rating,
          notes: tastingData.notes,
          location: tastingData.location,
          servingType: tastingData.servingType,
          date: tastingData.date,
          photoUrl: beerData.photoUrl,
        };
        const updatedTasting = updateTastingLocal(activeUser.id, targetTasting.id, tastingUpdates);
        if (updatedTasting) {
          setTastings((prev) => prev.map((t) => (t.id === targetTasting.id ? updatedTasting : t)));
        }
        try {
          await updateTastingFirestore(activeUser.id, targetTasting.id, tastingUpdates);
        } catch (e) {
          console.warn('Firestore tasting update fallback:', e);
        }
      } else {
        const createdTasting = addTastingLocal(activeUser.id, {
          beerId: editingBeer.id,
          rating: tastingData.rating,
          notes: tastingData.notes,
          location: tastingData.location,
          servingType: tastingData.servingType,
          photoUrl: beerData.photoUrl,
          date: tastingData.date,
        });
        setTastings((prev) => [...prev, createdTasting]);
        try {
          await addTastingFirestore(
            activeUser.id,
            {
              beerId: editingBeer.id,
              rating: tastingData.rating,
              notes: tastingData.notes,
              location: tastingData.location,
              servingType: tastingData.servingType,
              photoUrl: beerData.photoUrl,
              date: tastingData.date,
            },
            createdTasting.id
          );
        } catch (e) {
          console.warn('Firestore tasting create fallback:', e);
        }
      }
    } else {
      // Create beer profile AND first tasting
      const createdBeer = addBeerLocal(activeUser.id, beerData);
      setBeers((prev) => [...prev, createdBeer]);

      const createdTasting = addTastingLocal(activeUser.id, {
        beerId: createdBeer.id,
        rating: tastingData.rating,
        notes: tastingData.notes,
        location: tastingData.location,
        servingType: tastingData.servingType,
        photoUrl: beerData.photoUrl,
        date: tastingData.date,
      });
      setTastings((prev) => [...prev, createdTasting]);

      try {
        await addBeerFirestore(activeUser.id, beerData, createdBeer.id);
        await addTastingFirestore(
          activeUser.id,
          {
            beerId: createdBeer.id,
            rating: tastingData.rating,
            notes: tastingData.notes,
            location: tastingData.location,
            servingType: (tastingData as any).servingType,
            photoUrl: beerData.photoUrl,
            date: tastingData.date,
          },
          createdTasting.id
        );
      } catch (e) {
        console.warn('Firestore beer create fallback:', e);
      }
    }
    if (tastingData.location && activePubCrawl) {
      const cleanLoc = tastingData.location.trim().toLowerCase();
      const matchedIdx = activePubCrawl.pubCrawl.stops.findIndex(
        (st) =>
          cleanLoc.includes(st.pubName.trim().toLowerCase()) ||
          `${st.pubName}, ${activePubCrawl.pubCrawl.city}`.toLowerCase() === cleanLoc
      );
      if (matchedIdx !== -1) {
        const stopId = activePubCrawl.pubCrawl.stops[matchedIdx].id;
        const nextVisited = activePubCrawl.visitedStopIds.includes(stopId)
          ? activePubCrawl.visitedStopIds
          : [...activePubCrawl.visitedStopIds, stopId];
        handleUpdateActivePubCrawl({
          ...activePubCrawl,
          currentStopIndex: matchedIdx,
          visitedStopIds: nextVisited,
        });
      }
    }
    setEditingBeer(null);
    setBeerModalInitialLocation('');
  };

  const handleAddTasting = async (beerId: string, tastingData: Omit<Tasting, 'id' | 'beerId'>) => {
    if (!activeUser || viewingFriend) return;
    const createdTasting = addTastingLocal(activeUser.id, { beerId, ...tastingData });
    setTastings((prev) => [...prev, createdTasting]);

    if (tastingData.location && activePubCrawl) {
      const cleanLoc = tastingData.location.trim().toLowerCase();
      const matchedIdx = activePubCrawl.pubCrawl.stops.findIndex(
        (st) =>
          cleanLoc.includes(st.pubName.trim().toLowerCase()) ||
          `${st.pubName}, ${activePubCrawl.pubCrawl.city}`.toLowerCase() === cleanLoc
      );
      if (matchedIdx !== -1) {
        const stopId = activePubCrawl.pubCrawl.stops[matchedIdx].id;
        const nextVisited = activePubCrawl.visitedStopIds.includes(stopId)
          ? activePubCrawl.visitedStopIds
          : [...activePubCrawl.visitedStopIds, stopId];
        handleUpdateActivePubCrawl({
          ...activePubCrawl,
          currentStopIndex: matchedIdx,
          visitedStopIds: nextVisited,
        });
      }
    }

    try {
      await addTastingFirestore(activeUser.id, { beerId, ...tastingData }, createdTasting.id);
    } catch (e) {
      console.warn('Firestore tasting create fallback:', e);
    }
  };

  const handleUpdateTasting = async (tastingId: string, updates: Partial<Tasting>) => {
    if (!activeUser || viewingFriend) return;
    const updated = updateTastingLocal(activeUser.id, tastingId, updates);
    if (updated) {
      setTastings((prev) => prev.map((t) => (t.id === tastingId ? updated : t)));
    }
    try {
      await updateTastingFirestore(activeUser.id, tastingId, updates);
    } catch (e) {
      console.warn('Firestore tasting update fallback:', e);
    }
  };

  const handleDeleteTasting = async (tastingId: string) => {
    if (!activeUser || viewingFriend) return;
    deleteTastingLocal(activeUser.id, tastingId);
    setTastings((prev) => prev.filter((t) => t.id !== tastingId));
    try {
      await deleteTastingFirestore(activeUser.id, tastingId);
    } catch (e) {
      console.warn('Firestore tasting delete fallback:', e);
    }
  };

  const handleDeleteBeer = async (beerId: string) => {
    if (!activeUser || viewingFriend) return;
    const relatedTastings = tastings.filter((t) => t.beerId === beerId);
    deleteBeerLocal(activeUser.id, beerId);
    setBeers((prev) => prev.filter((b) => b.id !== beerId));
    setTastings((prev) => prev.filter((t) => t.beerId !== beerId));
    if (selectedBeer?.id === beerId) {
      setSelectedBeer(null);
    }
    try {
      await deleteBeerFirestore(activeUser.id, beerId);
      for (const t of relatedTastings) {
        await deleteTastingFirestore(activeUser.id, t.id);
      }
    } catch (e) {
      console.warn('Firestore beer delete fallback:', e);
    }
  };

  const handleToggleFavorite = async (beer: Beer) => {
    if (!activeUser || viewingFriend) return;
    const newStatus = !beer.favorite;
    const updated = updateBeerLocal(activeUser.id, beer.id, { favorite: newStatus });
    if (updated) {
      setBeers((prev) => prev.map((b) => (b.id === beer.id ? updated : b)));
      if (selectedBeer?.id === beer.id) {
        setSelectedBeer(updated);
      }
    }
    try {
      await updateBeerFirestore(activeUser.id, beer.id, { favorite: newStatus });
    } catch (e) {
      console.warn('Firestore favorite update fallback:', e);
    }
  };

  const handleUpdateBeerPhotoPosition = async (
    beerId: string,
    photoPosition: string,
    photoZoom?: number,
    newPhotoUrl?: string
  ) => {
    if (!activeUser || viewingFriend) return;
    const updates: Partial<Beer> = {
      photoPosition,
      photoZoom,
      ...(newPhotoUrl ? { photoUrl: newPhotoUrl } : {}),
    };
    const updated = updateBeerLocal(activeUser.id, beerId, updates);
    if (updated) {
      setBeers((prev) => prev.map((b) => (b.id === beerId ? updated : b)));
      if (selectedBeer?.id === beerId) {
        setSelectedBeer(updated);
      }
    }
    try {
      await updateBeerFirestore(activeUser.id, beerId, updates);
    } catch (e) {
      console.warn('Firestore photo position fallback:', e);
    }
  };

  // Beer Glasses CRUD
  const handleAddGlass = async (glassData: Omit<BeerGlass, 'id' | 'userId' | 'dateAdded'> & { dateAdded?: string }) => {
    if (!activeUser || viewingFriend) return;
    const createdGlass = addGlassLocal(activeUser.id, glassData);
    setGlasses((prev) => [...prev, createdGlass]);
    try {
      await addGlassFirestore(activeUser.id, glassData, createdGlass.id);
    } catch (e) {
      console.warn('Firestore glass create fallback:', e);
    }
  };

  const handleUpdateGlass = async (glassId: string, updates: Partial<BeerGlass>) => {
    if (!activeUser || viewingFriend) return;
    const updated = updateGlassLocal(activeUser.id, glassId, updates);
    if (updated) {
      setGlasses((prev) => prev.map((g) => (g.id === glassId ? updated : g)));
    }
    try {
      await updateGlassFirestore(activeUser.id, glassId, updates);
    } catch (e) {
      console.warn('Firestore glass update fallback:', e);
    }
  };

  const handleDeleteGlass = async (glassId: string) => {
    if (!activeUser || viewingFriend) return;
    deleteGlassLocal(activeUser.id, glassId);
    setGlasses((prev) => prev.filter((g) => g.id !== glassId));
    try {
      await deleteGlassFirestore(activeUser.id, glassId);
    } catch (e) {
      console.warn('Firestore glass delete fallback:', e);
    }
  };

  // Pub Glass Deals CRUD (Landelijke Bier & Glas-Actie Finder)
  const handleAddPubDeal = async (newDeal: PubGlassDeal) => {
    setPubDeals((prev) => {
      const next = [newDeal, ...prev.filter((d) => d.id !== newDeal.id)];
      saveStoredPubDeals(next);
      return next;
    });
    if (activeUser) {
      try {
        await savePubDealFirestore(activeUser.id, newDeal);
      } catch (e) {
        console.warn('Firestore pubDeal create fallback:', e);
      }
    }
  };

  const handleUpdatePubDeals = async (nextDeals: PubGlassDeal[]) => {
    setPubDeals(nextDeals);
    saveStoredPubDeals(nextDeals);
    if (activeUser) {
      try {
        for (const deal of nextDeals) {
          await savePubDealFirestore(activeUser.id, deal);
        }
      } catch (e) {
        console.warn('Firestore pubDeals update fallback:', e);
      }
    }
  };

  const handleDeletePubDeal = async (dealId: string) => {
    setPubDeals((prev) => {
      const next = prev.filter((d) => d.id !== dealId);
      saveStoredPubDeals(next);
      return next;
    });
    if (activeUser) {
      try {
        await deletePubDealFirestore(activeUser.id, dealId);
      } catch (e) {
        console.warn('Firestore pubDeal delete fallback:', e);
      }
    }
  };

  // Demo sample data loader
  const handleResetToSampleData = () => {
    if (!activeUser) return;
    const { categories: sampleCats, beers: sampleBeers, tastings: sampleTastings } = loadSampleCraftData(
      activeUser.id
    );
    setCategories(sampleCats);
    setBeers(sampleBeers);
    setTastings(sampleTastings);
  };

  // Clear all data (uitsluitend voor het huidige actieve account)
  const handleClearAllData = () => {
    if (!activeUser) return;
    saveCategories(activeUser.id, []);
    saveBeers(activeUser.id, []);
    saveTastings(activeUser.id, []);
    saveGlasses(activeUser.id, []);
    void clearServerCollectionsNow(activeUser.id);
    setCategories([]);
    setBeers([]);
    setTastings([]);
    setGlasses([]);
    setSelectedBeer(null);
  };

  // AVG / GDPR Recht op vergetelheid: volledig account en alle gekoppelde gegevens definitief verwijderen
  const handleDeleteAccount = async () => {
    if (!activeUser) return;
    const targetId = activeUser.id;
    await deleteUserAccountCompletely(targetId);
    try {
      if (auth?.currentUser) {
        await signOut(auth);
      }
    } catch {
      // negeer Firebase signout fout
    }
    logoutUser();
    setAuthenticatedUser(null);
    setActiveUserState(null);
    setCategories([]);
    setBeers([]);
    setTastings([]);
    setGlasses([]);
    setSavedPubCrawls([]);
    setActivePubCrawl(null);
    setFriendsList([]);
    setPendingCrawlInvites([]);
    setSelectedBeer(null);
    setViewingFriend(null);
    setShowLoginScreen(false);
  };

  // Update User Settings
  const handleUpdateSettings = (nextSettings: UserSettings) => {
    if (!activeUser) return;
    const saved = saveUserSettings(activeUser.id, nextSettings);
    setUserSettings(saved);
  };

  // Verwerk geïmporteerde back-up (inclusief alle geüploade foto's) direct in de lokale server-database voor activeUser
  const handleDataImported = async (importedData?: ImportedBackupPayload) => {
    if (!activeUser) return;
    registerKnownUserLocally(activeUser);
    const meta = { email: activeUser.email, name: activeUser.name };
    if (importedData) {
      setCategories(importedData.categories);
      setBeers(importedData.beers);
      setTastings(importedData.tastings);
      setGlasses(importedData.glasses);
      await pushUserRecordsToServerNow(activeUser.id, meta);
      if (isClientFirestoreEnabled()) {
        try {
          await syncImportedDataToFirestore(activeUser.id, importedData);
        } catch (e) {
          console.warn('Firestore import sync melding:', e);
        }
      }
    } else {
      reloadDataForUser(activeUser);
      await pushUserRecordsToServerNow(activeUser.id, meta);
    }
  };

  // If user is not logged in, present the Landing Page ("Voorpagina") or LoginScreen
  if (!activeUser) {
    let hasInvite = false;
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        hasInvite = Boolean(
          params.get('invite') ||
            params.get('friend') ||
            localStorage.getItem('bierlog_pending_invite')
        );
      }
    } catch {}

    if (!showLoginScreen) {
      return (
        <>
          <LandingPage
            hasPendingInvite={hasInvite}
            onOpenLegal={(tab) => setLegalModalTab(tab)}
            onOpenLogin={(mode = 'login') => {
              setLoginInitialMode(mode);
              setShowLoginScreen(true);
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          />
          <AgeGateModal
            isOpen={!ageVerified}
            onConfirmAdult={() => setAgeVerified(true)}
            onOpenLegal={(tab) => setLegalModalTab(tab)}
          />
          <LegalPrivacyModal
            isOpen={legalModalTab !== null}
            initialTab={legalModalTab || 'privacy'}
            onClose={() => setLegalModalTab(null)}
          />
        </>
      );
    }

    return (
      <>
        <LoginScreen
          onLogin={(user) => {
            setLockedAccountNotice(null);
            handleLogin(user);
          }}
          recentUsers={getAllUsers()}
          initialMode={loginInitialMode}
          initialError={lockedAccountNotice}
          onOpenLegal={(tab) => setLegalModalTab(tab)}
          onBackToLanding={() => {
            setLockedAccountNotice(null);
            setShowLoginScreen(false);
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
        />
        <AgeGateModal
          isOpen={!ageVerified}
          onConfirmAdult={() => setAgeVerified(true)}
          onOpenLegal={(tab) => setLegalModalTab(tab)}
        />
        <LegalPrivacyModal
          isOpen={legalModalTab !== null}
          initialTab={legalModalTab || 'privacy'}
          onClose={() => setLegalModalTab(null)}
        />
      </>
    );
  }

  const displayBeers = viewingFriend ? viewingFriend.beers : beers;
  const displayTastings = viewingFriend ? viewingFriend.tastings : tastings;
  const displayCategories = viewingFriend ? viewingFriend.categories : categories;
  const displayGlasses = viewingFriend ? viewingFriend.glasses : glasses;

  const handleViewFriendList = async (friend: FriendUser) => {
    try {
      const recs = await fetchFriendRecords(friend.id);
      if (recs) {
        setViewingFriend({
          friend,
          beers: recs.beers || [],
          tastings: recs.tastings || [],
          categories: recs.categories || [],
          glasses: recs.glasses || [],
        });
        setActiveTab('list');
      }
    } catch (e) {
      console.error('Fout bij laden van vriendcollectie:', e);
    }
  };

  // Category lookup for selected beer
  const selectedBeerCategory = displayCategories.find((c) => c.id === selectedBeer?.categoryId);
  const selectedBeerTastings = selectedBeer
    ? displayTastings.filter((t) => t.beerId === selectedBeer.id)
    : [];

  const isOwnerAdmin = isSuperAdmin(authenticatedUser || activeUser);
  const isViewingAsOtherUser = Boolean(
    isOwnerAdmin &&
      authenticatedUser &&
      activeUser &&
      activeUser.id !== authenticatedUser.id
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-amber-500 selection:text-zinc-950">
      {/* Admin Meekijk-Balk wanneer je de website bekijkt als een andere gebruiker */}
      {isViewingAsOtherUser && (
        <div className="sticky top-0 z-50 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-zinc-950 px-4 py-2.5 shadow-lg border-b border-amber-600/40">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Admin Modus: Je bekijkt de website nu zoals{' '}
                <u className=" decoration-2">{activeUser.name}</u> ({activeUser.email}) hem ziet ({beers.length} bieren &bull; {glasses.length} glazen)
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleStopViewingAsUser('admin')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-amber-300 text-xs font-extrabold transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Terug naar Admin Panel
              </button>
              <button
                type="button"
                onClick={() => handleStopViewingAsUser('dashboard')}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-zinc-900/20 hover:bg-zinc-900/30 text-zinc-950 border border-zinc-950/30 text-xs font-extrabold transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Eigen Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tijdelijke popup-melding voor beide partijen wanneer een vriend is toegevoegd */}
      {friendAddedToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-2rem)] max-w-md pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="bg-zinc-900/95 backdrop-blur-md border-2 border-emerald-500/50 rounded-2xl p-4 shadow-2xl shadow-emerald-950/60 flex items-center justify-between gap-3.5">
            <div className="flex items-center gap-3 min-w-0">
              {friendAddedToast.friendAvatar ? (
                <img
                  src={friendAddedToast.friendAvatar}
                  alt={friendAddedToast.friendName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-emerald-500/40 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-extrabold text-base flex items-center justify-center shrink-0">
                  {friendAddedToast.friendName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Vriend gekoppeld! 🍻</span>
                </div>
                <p className="text-sm font-bold text-zinc-100 truncate mt-0.5">
                  {friendAddedToast.message}
                </p>
                {friendAddedToast.friendEmail && (
                  <p className="text-[11px] text-zinc-400 truncate">
                    {friendAddedToast.friendEmail}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeTab !== 'friends' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('friends');
                    setFriendAddedToast(null);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer"
                >
                  Bekijk
                </button>
              )}
              <button
                type="button"
                onClick={() => setFriendAddedToast(null)}
                aria-label="Melding sluiten"
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Meldingen banner voor vrienduitnodiging */}
      {friendNotice && (
        <div className="bg-amber-500/20 border-b border-amber-500/30 text-amber-200 px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm">
          <span>{friendNotice}</span>
          <button
            type="button"
            onClick={() => setFriendNotice(null)}
            className="text-amber-300 hover:text-white font-bold ml-4"
          >
            Sluiten &times;
          </button>
        </div>
      )}

      {/* Viewing Friend Banner */}
      {viewingFriend && (
        <div className="bg-zinc-900 border-b border-amber-500/40 text-amber-300 px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm shadow-md">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400" />
            <span>
              Je bekijkt de biercollectie van <strong>{viewingFriend.friend.name}</strong> ({viewingFriend.beers.length} bieren &bull; {viewingFriend.tastings.length} proeverijen)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setViewingFriend(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Terug naar mijn eigen lijst
          </button>
        </div>
      )}

      {/* Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab === 'friends' || tab === 'extras' || tab === 'deals' || tab === 'counter' || tab === 'settings' || tab === 'admin') {
            setViewingFriend(null);
          }
          setActiveTab(tab);
        }}
        activeUser={activeUser}
        onAddNewBeer={() => {
          if (viewingFriend) return;
          setEditingBeer(null);
          setBeerModalInitialLocation('');
          setBeerModalOpen(true);
        }}
        onLogout={handleLogout}
        beerCount={displayBeers.length}
        glassCount={displayGlasses.reduce((sum, g) => sum + (Number(g.quantity) || 0), 0)}
        activeDealCount={
          pubDeals.filter(
            (d) =>
              d.hasActiveDeal &&
              (!d.actieEindDatum || d.actieEindDatum >= new Date().toISOString().split('T')[0])
          ).length
        }
        pendingCrawlInviteCount={pendingCrawlInvites.length}
        settings={userSettings}
        readOnly={Boolean(viewingFriend)}
      />

      {/* Globale melding voor inkomende kroegentocht-uitnodigingen van vrienden (Accepteren / Afwijzen) */}
      {pendingCrawlInvites.length > 0 && !viewingFriend && (
        <div className="bg-gradient-to-r from-amber-500/20 via-zinc-900 to-zinc-950 border-b border-amber-500/45 px-4 py-3 shadow-lg">
          <div className="max-w-7xl mx-auto space-y-2.5">
            {pendingCrawlInvites.map((invite) => {
              const isBusy = respondingCrawlInviteId === invite.id;
              return (
                <div
                  key={invite.id}
                  className="bg-zinc-950/85 border border-amber-500/35 rounded-2xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {invite.senderAvatarUrl ? (
                      <img
                        src={invite.senderAvatarUrl}
                        alt={invite.senderName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover border border-amber-500/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-extrabold text-sm flex items-center justify-center shrink-0">
                        <Bell className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-amber-400">
                        Kroegentocht uitnodiging van {invite.senderName}
                      </div>
                      <div className="text-sm font-bold text-white truncate">
                        {invite.pubCrawl.title} · {invite.pubCrawl.city} ({invite.pubCrawl.stops.length} kroegen)
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {invite.pubCrawl.stops.map((s) => s.pubName).join(' → ')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRespondToCrawlInvite(invite.id, 'accepted')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 font-extrabold text-xs transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accepteren
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRespondToCrawlInvite(invite.id, 'declined')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-rose-500/20 disabled:opacity-60 text-zinc-300 hover:text-rose-200 border border-zinc-700 hover:border-rose-500/40 font-bold text-xs transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Afwijzen
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Actieve Kroegentocht Snelbalk (zichtbaar op alle schermen zodra een kroegentocht gestart is) */}
      {activePubCrawl && !viewingFriend && (
        <div className="bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-zinc-900 border-b border-amber-500/40 px-4 py-2.5 shadow-md">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-200 min-w-0">
              <Compass className="w-4 h-4 text-amber-400 shrink-0 animate-spin" style={{ animationDuration: '10s' }} />
              <div className="truncate">
                <span className="font-extrabold text-amber-300">
                  Actieve Kroegentocht ({activePubCrawl.pubCrawl.city}):
                </span>{' '}
                {activePubCrawl.pubCrawl.stops[activePubCrawl.currentStopIndex] ? (
                  <span>
                    Stop {activePubCrawl.currentStopIndex + 1}/{activePubCrawl.pubCrawl.stops.length} &bull;{' '}
                    <strong className="text-white">
                      {activePubCrawl.pubCrawl.stops[activePubCrawl.currentStopIndex].pubName}
                    </strong>
                  </span>
                ) : (
                  <span>{activePubCrawl.pubCrawl.title}</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activePubCrawl.pubCrawl.stops[activePubCrawl.currentStopIndex] && (
                <button
                  type="button"
                  onClick={() =>
                    handleQuickAddBeerAtLocation(
                      `${activePubCrawl.pubCrawl.stops[activePubCrawl.currentStopIndex].pubName}, ${activePubCrawl.pubCrawl.city}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold text-xs shadow-sm transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Bier aanmelden bij {activePubCrawl.pubCrawl.stops[activePubCrawl.currentStopIndex].pubName}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAutoShowActiveRoute(true);
                  setActiveTab('extras');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-amber-300 border border-amber-500/30 text-xs font-bold transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                Bekijk Route
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === 'dashboard' && (
          <DashboardView
            activeUser={activeUser}
            viewingFriendUser={viewingFriend?.friend}
            readOnly={Boolean(viewingFriend)}
            beers={displayBeers}
            tastings={displayTastings}
            categories={displayCategories}
            onSelectBeer={(beer) => setSelectedBeer(beer)}
            onAddNewBeer={() => {
              if (viewingFriend) return;
              setEditingBeer(null);
              setBeerModalOpen(true);
            }}
            onNavigateToTab={(tab) => {
              if (tab === 'settings') setViewingFriend(null);
              setActiveTab(tab);
            }}
          />
        )}

        {activeTab === 'list' && (
          <BeerListView
            beers={displayBeers}
            tastings={displayTastings}
            categories={displayCategories}
            onSelectBeer={(beer) => setSelectedBeer(beer)}
            onEditBeer={(beer) => {
              if (viewingFriend) return;
              setEditingBeer(beer);
              setBeerModalOpen(true);
            }}
            onDeleteBeer={handleDeleteBeer}
            onToggleFavorite={handleToggleFavorite}
            onAddNewBeer={() => {
              if (viewingFriend) return;
              setEditingBeer(null);
              setBeerModalOpen(true);
            }}
            onOpenCategories={() => setActiveTab('categories')}
            readOnly={Boolean(viewingFriend)}
          />
        )}

        {activeTab === 'top' && (
          <TopRankingsView
            beers={displayBeers}
            tastings={displayTastings}
            categories={displayCategories}
            onSelectBeer={(beer) => setSelectedBeer(beer)}
            onToggleFavorite={handleToggleFavorite}
            onAddNewBeer={() => {
              if (viewingFriend) return;
              setEditingBeer(null);
              setBeerModalOpen(true);
            }}
            readOnly={Boolean(viewingFriend)}
          />
        )}

        {activeTab === 'categories' && (
          <CategoriesView
            categories={displayCategories}
            beers={displayBeers}
            tastings={displayTastings}
            onAddCategory={handleAddCategory}
            onUpdateCategory={handleUpdateCategory}
            onDeleteCategory={handleDeleteCategory}
            onLoadPresetSuggestions={handleLoadPresetSuggestions}
            onSelectBeer={(beer) => setSelectedBeer(beer)}
            readOnly={Boolean(viewingFriend)}
          />
        )}

        {activeTab === 'glasses' && (
          <BeerGlassesView
            glasses={displayGlasses}
            onAddGlass={handleAddGlass}
            onUpdateGlass={handleUpdateGlass}
            onDeleteGlass={handleDeleteGlass}
            readOnly={Boolean(viewingFriend)}
          />
        )}

        {activeTab === 'friends' && (
          <FriendsView
            activeUser={activeUser}
            onViewFriendList={handleViewFriendList}
            onFriendAdded={(friend, msg) => triggerFriendAddedToast(friend, msg)}
          />
        )}

        {(activeTab === 'extras' || activeTab === 'deals' || activeTab === 'counter') && (
          <ExtrasHubView
            activeUser={activeUser}
            deals={pubDeals}
            onAddDeal={handleAddPubDeal}
            onUpdateDeals={handleUpdatePubDeals}
            onDeleteDeal={handleDeletePubDeal}
            initialTool={activeTab === 'deals' ? 'deals' : activeTab === 'counter' ? 'counter' : 'overview'}
            settings={userSettings}
            savedPubCrawls={savedPubCrawls}
            activePubCrawl={activePubCrawl}
            friends={friendsList}
            tastings={tastings}
            guinnessSplits={guinnessSplits}
            onSaveGuinnessSplit={handleSaveGuinnessSplit}
            onDeleteGuinnessSplit={handleDeleteGuinnessSplit}
            pendingCrawlInvites={pendingCrawlInvites}
            onRespondToCrawlInvite={handleRespondToCrawlInvite}
            respondingCrawlInviteId={respondingCrawlInviteId}
            autoShowActiveRoute={autoShowActiveRoute}
            onSavePubCrawl={handleSavePubCrawl}
            onDeletePubCrawl={handleDeletePubCrawl}
            onStartPubCrawl={handleStartPubCrawl}
            onUpdateActivePubCrawl={handleUpdateActivePubCrawl}
            onQuickAddBeerAtLocation={handleQuickAddBeerAtLocation}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            activeUser={activeUser}
            settings={userSettings}
            categories={categories}
            beers={beers}
            tastings={tastings}
            glasses={glasses}
            isAdmin={Boolean(isOwnerAdmin && !isViewingAsOtherUser && isSuperAdmin(activeUser))}
            onOpenAdminPanel={() => setActiveTab('admin')}
            onUpdateSettings={handleUpdateSettings}
            onUpdateUserProfile={handleUpdateUserProfile}
            onSwitchUser={handleSwitchUser}
            onDataImported={handleDataImported}
            onResetToSampleData={handleResetToSampleData}
            onClearAllData={handleClearAllData}
            onDeleteAccount={isViewingAsOtherUser ? undefined : handleDeleteAccount}
            onOpenLegalModal={(tab) => setLegalModalTab(tab)}
            onLogout={handleLogout}
            onUpdateBeerPhotoPosition={handleUpdateBeerPhotoPosition}
            onUpdateGlass={handleUpdateGlass}
          />
        )}

        {activeTab === 'admin' && isOwnerAdmin && authenticatedUser && (
          <AdminPanelView
            adminUser={authenticatedUser}
            currentlyViewingUser={isViewingAsOtherUser ? activeUser : null}
            onViewAsUser={handleViewAsUser}
            onStopViewingAsUser={() => handleStopViewingAsUser('admin')}
            onBackToSettings={() => setActiveTab('settings')}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800 bg-zinc-950 py-6 text-center text-xs font-mono text-zinc-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span translate="no" data-no-translate="true" className="notranslate font-bold text-zinc-300">
              CERVISIUM
            </span>
            <span>· PERSOONLIJK BIERLOGBOEK</span>
            <span className="px-2 py-0.5 rounded-lg bg-zinc-900 border border-amber-500/30 text-amber-400 text-[10px] font-bold">
              NIX18 · 18+
            </span>
            <span
              translate="no"
              data-no-translate="true"
              className="notranslate text-zinc-400 tabular-nums"
              title={versionDate ? `Laatst bijgewerkt op ${versionDate}` : 'Huidige applicatieversie'}
            >
              · v{appVersion}
              {versionDate ? ` (${versionDate})` : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px] text-zinc-500">
            <button
              type="button"
              onClick={() => setLegalModalTab('privacy')}
              className="hover:text-zinc-200 hover:underline cursor-pointer"
            >
              Privacy (AVG)
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab('cookies')}
              className="hover:text-zinc-200 hover:underline cursor-pointer"
            >
              Cookies
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab('terms')}
              className="hover:text-zinc-200 hover:underline cursor-pointer"
            >
              Voorwaarden
            </button>
            <span className="hidden md:inline text-zinc-700">|</span>
            <span className="hidden md:inline">{activeUser.email}</span>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-amber-500 hover:underline font-medium cursor-pointer"
            >
              Profiel &amp; Instellingen
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="text-rose-400 hover:underline font-medium cursor-pointer"
            >
              Uitloggen
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <AccountModal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        activeUser={activeUser}
        categories={categories}
        beers={beers}
        tastings={tastings}
        glasses={glasses}
        onSwitchUser={handleSwitchUser}
        onDataImported={handleDataImported}
        onResetToSampleData={handleResetToSampleData}
        onClearAllData={handleClearAllData}
      />

      <BeerModal
        isOpen={beerModalOpen}
        onClose={() => {
          setBeerModalOpen(false);
          setEditingBeer(null);
          setBeerModalInitialLocation('');
        }}
        onSave={handleSaveBeer}
        categories={categories}
        beers={beers}
        tastings={tastings}
        glasses={glasses}
        onAddCategory={handleAddCategory}
        activePubCrawl={activePubCrawl}
        savedPubCrawls={savedPubCrawls}
        initialLocation={beerModalInitialLocation}
        onSelectExistingBeer={(beer, draft) => {
          setBeerModalOpen(false);
          setEditingBeer(null);
          setEditingTasting(null);
          setPrefillTastingDraft(draft || null);
          setTastingBeer(beer);
        }}
        onOpenCategoryManager={() => {
          setBeerModalOpen(false);
          setActiveTab('categories');
        }}
        initialBeer={editingBeer}
        initialTasting={
          editingBeer
            ? [...tastings.filter((t) => t.beerId === editingBeer.id)].sort(
                (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
              )[0] || null
            : null
        }
      />

      <BeerDetailModal
        beer={selectedBeer}
        tastings={selectedBeerTastings}
        category={selectedBeerCategory}
        isOpen={!!selectedBeer}
        onClose={() => setSelectedBeer(null)}
        readOnly={Boolean(viewingFriend)}
        onEdit={(beer) => {
          if (viewingFriend) return;
          setSelectedBeer(null);
          setEditingBeer(beer);
          setBeerModalOpen(true);
        }}
        onDelete={handleDeleteBeer}
        onToggleFavorite={handleToggleFavorite}
        onOpenAddTasting={(beer) => {
          if (viewingFriend) return;
          setEditingTasting(null);
          setPrefillTastingDraft(null);
          setTastingBeer(beer);
        }}
        onDeleteTasting={handleDeleteTasting}
        onEditTasting={(tasting) => {
          if (viewingFriend) return;
          setPrefillTastingDraft(null);
          setTastingBeer(selectedBeer);
          setEditingTasting(tasting);
        }}
        onUpdatePhotoPosition={handleUpdateBeerPhotoPosition}
      />

      {/* Add Tasting Modal ("Nog een keer gedronken") */}
      <AddTastingModal
        isOpen={!!tastingBeer}
        beer={tastingBeer}
        currentTastings={tastingBeer ? tastings.filter((t) => t.beerId === tastingBeer.id) : []}
        allLocations={Array.from(
          new Set(
            tastings
              .map((t) => t.location?.trim())
              .filter((l): l is string => Boolean(l))
          )
        )}
        activePubCrawl={activePubCrawl}
        savedPubCrawls={savedPubCrawls}
        onClose={() => {
          setTastingBeer(null);
          setEditingTasting(null);
          setPrefillTastingDraft(null);
        }}
        onSaveTasting={handleAddTasting}
        onUpdateTasting={handleUpdateTasting}
        initialTasting={editingTasting || undefined}
        prefillDraft={prefillTastingDraft || undefined}
      />

      <AgeGateModal
        isOpen={!ageVerified}
        onConfirmAdult={() => setAgeVerified(true)}
        onOpenLegal={(tab) => setLegalModalTab(tab)}
      />

      <LegalPrivacyModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
        onOpenSettings={() => setActiveTab('settings')}
      />
    </div>
  );
}
