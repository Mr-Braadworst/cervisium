import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { UserAccount } from '../types';
import {
  AdminDashboardStats,
  AdminUserSummary,
  fetchAdminDashboardData,
  formatStorageGB,
  formatStorageMB,
  formatStorageHuman,
  isSuperAdmin,
  isOwnerEmail,
  updateAdminUserProfileLabel,
  verifyAdminServerSide,
  buildCompleteAdminExportJson,
  importCompleteAdminDataJson,
  AdminImportReport,
  fetchSystemSettings,
  updateCustomDomain,
  scheduleAdminUserDeletion,
  restoreAdminUserAccount,
  deleteAdminUserPermanently,
} from '../services/adminService';
import {
  ShieldCheck,
  Database,
  Users,
  Beer as BeerIcon,
  HardDrive,
  RefreshCw,
  Eye,
  ArrowLeft,
  Activity,
  Search,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Tag,
  Sparkles,
  Download,
  Upload,
  Lock,
  ChevronRight,
  Star,
  AlertTriangle,
  FileJson,
  Globe,
  Save,
  Link as LinkIcon,
  Trash2,
  RotateCcw,
  Timer,
  X,
  Ban,
} from 'lucide-react';

interface AdminPanelViewProps {
  adminUser: UserAccount;
  currentlyViewingUser: UserAccount | null;
  onViewAsUser: (summary: AdminUserSummary) => void;
  onStopViewingAsUser: () => void;
  onBackToSettings: () => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  adminUser,
  currentlyViewingUser,
  onViewAsUser,
  onStopViewingAsUser,
  onBackToSettings,
}) => {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState<string>('');
  const [previewUser, setPreviewUser] = useState<AdminUserSummary | null>(null);
  const [unitMode, setUnitMode] = useState<'auto' | 'mb' | 'gb'>('auto');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [savingUserLabel, setSavingUserLabel] = useState<boolean>(false);

  // Admin Export & Import states
  const [skipDuplicatesOnImport, setSkipDuplicatesOnImport] = useState<boolean>(true);
  const [importingAdminData, setImportingAdminData] = useState<boolean>(false);
  const [importProgressLabel, setImportProgressLabel] = useState<string>('');
  const [importProgressPct, setImportProgressPct] = useState<number>(0);
  const [importReport, setImportReport] = useState<AdminImportReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const authorized = isSuperAdmin(adminUser);

  // Custom Domain state
  const [customDomainInput, setCustomDomainInput] = useState<string>('https://cervisium.nl');
  const [savingDomain, setSavingDomain] = useState<boolean>(false);
  const [domainStatus, setDomainStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Geplande accountverwijdering met instelbare timer & profiel terugzetten
  const [userFilter, setUserFilter] = useState<'all' | 'scheduled'>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [scheduleTarget, setScheduleTarget] = useState<AdminUserSummary | null>(null);
  const [timerDays, setTimerDays] = useState<number>(30);
  const [timerHours, setTimerHours] = useState<number>(0);
  const [timerMinutes, setTimerMinutes] = useState<number>(0);
  const [deletionReason, setDeletionReason] = useState<string>('');
  const [submittingDeletionAction, setSubmittingDeletionAction] = useState<boolean>(false);
  const [restoringUserId, setRestoringUserId] = useState<string | null>(null);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<AdminUserSummary | null>(null);
  const [userActionNotice, setUserActionNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSaveCustomDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDomain(true);
    setDomainStatus(null);
    const res = await updateCustomDomain(customDomainInput);
    if (res.success && res.customDomain) {
      setCustomDomainInput(res.customDomain);
      setDomainStatus({
        type: 'success',
        text: `Domein opgeslagen! Alle vrienden-uitnodigingen worden nu gegenereerd met: ${res.customDomain}`,
      });
    } else {
      setDomainStatus({
        type: 'error',
        text: res.error || 'Fout bij opslaan van het domein.',
      });
    }
    setSavingDomain(false);
  };

  const loadStats = useCallback(async () => {
    if (!authorized) {
      setStats(null);
      setError('Geen toegang: dit paneel is uitsluitend toegankelijk voor de eigenaar.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      fetchSystemSettings().then((sys) => {
        if (sys && sys.customDomain) {
          setCustomDomainInput(sys.customDomain);
        }
      });
      const serverCheck = await verifyAdminServerSide(adminUser);
      if (!serverCheck.verified) {
        setStats(null);
        setError('Server-side Admin verificatie geweigerd (403 Forbidden).');
        setLoading(false);
        return;
      }
      const result = await fetchAdminDashboardData(adminUser);
      setStats(result);
    } catch (err) {
      setStats(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Kon admin-gegevens niet ophalen.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminUser, authorized]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Live aftelklok voor ingeplande accountverwijderingen
  const scheduledDeletionCount = useMemo(() => {
    if (!stats) return 0;
    return stats.users.filter((u) => Boolean(u.user.scheduledDeletionAt)).length;
  }, [stats]);

  useEffect(() => {
    if (scheduledDeletionCount === 0 && !scheduleTarget) return;
    const hasShortTimer = Boolean(
      stats?.users.some((u) => {
        if (!u.user.scheduledDeletionAt) return false;
        const diff = new Date(u.user.scheduledDeletionAt).getTime() - Date.now();
        return diff > 0 && diff < 3600_000;
      })
    );
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, hasShortTimer ? 1000 : 30_000);
    return () => clearInterval(interval);
  }, [scheduledDeletionCount, scheduleTarget, stats]);

  const formatCountdownRemaining = useCallback(
    (iso: string): { label: string; expired: boolean; exactDate: string } => {
      const targetMs = new Date(iso).getTime();
      const exactDate = Number.isFinite(targetMs)
        ? new Date(targetMs).toLocaleString('nl-NL', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : iso;

      const diffMs = targetMs - nowMs;
      if (!Number.isFinite(diffMs) || diffMs <= 0) {
        return {
          label: 'Timer verlopen — wordt binnenkort gewist',
          expired: true,
          exactDate,
        };
      }
      const totalMinutes = Math.floor(diffMs / 60_000);
      const days = Math.floor(totalMinutes / (60 * 24));
      const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
      const mins = totalMinutes % 60;
      const secs = Math.floor((diffMs % 60_000) / 1000);

      if (days > 0) {
        return {
          label: `Nog ${days} ${days === 1 ? 'dag' : 'dagen'} en ${hours} uur`,
          expired: false,
          exactDate,
        };
      }
      if (hours > 0) {
        return {
          label: `Nog ${hours} uur en ${mins} min`,
          expired: false,
          exactDate,
        };
      }
      return {
        label: `Nog ${mins} min en ${secs} sec`,
        expired: false,
        exactDate,
      };
    },
    [nowMs]
  );

  const openScheduleDeletionModal = (summary: AdminUserSummary) => {
    setScheduleTarget(summary);
    setUserActionNotice(null);
    setDeletionReason(summary.user.deletionReason || '');
    if (summary.user.scheduledDeletionAt) {
      const diffMs = Math.max(
        60_000,
        new Date(summary.user.scheduledDeletionAt).getTime() - Date.now()
      );
      const totalMins = Math.ceil(diffMs / 60_000);
      const d = Math.min(365, Math.floor(totalMins / (60 * 24)));
      const h = Math.floor((totalMins % (60 * 24)) / 60);
      const m = totalMins % 60;
      setTimerDays(d);
      setTimerHours(h);
      setTimerMinutes(m);
    } else {
      // Standaard: 1 maand (30 dagen)
      setTimerDays(30);
      setTimerHours(0);
      setTimerMinutes(0);
    }
  };

  const handleConfirmScheduleDeletion = async () => {
    if (!scheduleTarget) return;
    const totalMinutes = timerDays * 24 * 60 + timerHours * 60 + timerMinutes;
    if (totalMinutes < 1) {
      setUserActionNotice({
        type: 'error',
        text: 'Stel een timer in van minimaal 1 minuut.',
      });
      return;
    }

    setSubmittingDeletionAction(true);
    setUserActionNotice(null);
    try {
      const res = await scheduleAdminUserDeletion(adminUser, scheduleTarget.user.id, {
        days: timerDays,
        hours: timerHours,
        minutes: timerMinutes,
        reason: deletionReason.trim() || undefined,
      });
      if (!res.success) {
        setUserActionNotice({
          type: 'error',
          text: res.error || 'Kon verwijdering niet inplannen.',
        });
        return;
      }

      const formattedDate = res.scheduledDeletionAt
        ? new Date(res.scheduledDeletionAt).toLocaleString('nl-NL', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';

      if (currentlyViewingUser?.id === scheduleTarget.user.id) {
        onStopViewingAsUser();
      }
      setUserActionNotice({
        type: 'success',
        text: `Profiel van ${scheduleTarget.user.name} is direct geblokkeerd en wordt definitief verwijderd op ${formattedDate}. Tot die tijd kun je het profiel altijd weer terugzetten.`,
      });
      setScheduleTarget(null);
      await loadStats();
    } finally {
      setSubmittingDeletionAction(false);
    }
  };

  const handleRestoreUser = async (summary: AdminUserSummary) => {
    setRestoringUserId(summary.user.id);
    setUserActionNotice(null);
    try {
      const res = await restoreAdminUserAccount(adminUser, summary.user.id);
      if (!res.success) {
        setUserActionNotice({
          type: 'error',
          text: res.error || 'Kon profiel niet terugzetten.',
        });
        return;
      }
      setUserActionNotice({
        type: 'success',
        text: `Profiel van ${summary.user.name} is teruggezet! De geplande verwijdering is geannuleerd en de gebruiker kan weer inloggen.`,
      });
      await loadStats();
    } finally {
      setRestoringUserId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeleteTarget) return;
    setSubmittingDeletionAction(true);
    setUserActionNotice(null);
    try {
      const res = await deleteAdminUserPermanently(adminUser, permanentDeleteTarget.user.id);
      if (!res.success) {
        setUserActionNotice({
          type: 'error',
          text: res.error || 'Kon profiel niet definitief verwijderen.',
        });
        return;
      }
      if (currentlyViewingUser?.id === permanentDeleteTarget.user.id) {
        onStopViewingAsUser();
      }
      setUserActionNotice({
        type: 'success',
        text: `Profiel en alle gegevens van ${permanentDeleteTarget.user.name} zijn definitief verwijderd.`,
      });
      setPermanentDeleteTarget(null);
      await loadStats();
    } finally {
      setSubmittingDeletionAction(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!stats) return [];
    const baseList =
      userFilter === 'scheduled'
        ? stats.users.filter((u) => Boolean(u.user.scheduledDeletionAt))
        : stats.users;
    const q = userSearch.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(
      (u) =>
        u.user.name.toLowerCase().includes(q) ||
        u.user.email.toLowerCase().includes(q) ||
        u.user.id.toLowerCase().includes(q)
    );
  }, [stats, userSearch, userFilter]);

  const handleExportFullAdminBackup = () => {
    if (!stats) return;
    try {
      const jsonString = buildCompleteAdminExportJson(stats, adminUser);
      const blob = new Blob([jsonString], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cervisium_complete_admin_export_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Exporteren mislukt.');
    }
  };

  const handleImportAdminFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 100 * 1024 * 1024) {
      setImportError('Het geselecteerde JSON-bestand is groter dan het maximum van 100 MB.');
      return;
    }

    setImportingAdminData(true);
    setImportError(null);
    setImportReport(null);
    setImportProgressLabel('JSON-bestand inlezen & valideren...');
    setImportProgressPct(5);

    try {
      const rawText = await file.text();
      const report = await importCompleteAdminDataJson(
        rawText,
        adminUser,
        stats,
        { skipDuplicates: skipDuplicatesOnImport },
        (label, pct) => {
          setImportProgressLabel(label);
          setImportProgressPct(pct);
        }
      );
      setImportReport(report);
      await loadStats();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Importeren van het JSON-bestand is mislukt.'
      );
    } finally {
      setImportingAdminData(false);
    }
  };

  if (!authorized) {
    return (
      <div className="max-w-xl mx-auto my-16 p-8 rounded-3xl bg-zinc-900 border border-rose-500/40 text-center space-y-4 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-extrabold text-zinc-100">Toegang Geweigerd</h2>
        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
          Dit beheerderspaneel is strikt beveiligd en uitsluitend toegankelijk voor het geverifieerde Google-account van de eigenaar.
        </p>
        <button
          onClick={onBackToSettings}
          className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-colors"
        >
          Terug naar Instellingen
        </button>
      </div>
    );
  }

  const usedPercent = stats
    ? Math.min(100, (stats.totalBytesUsed / stats.quotaBytes) * 100)
    : 0;

  // Schatting hoeveel bieren met foto (max 80 KB per gecomprimeerde foto) er nog bij passen
  const estimatedRemainingBeersWithPhoto = stats
    ? Math.floor(stats.totalBytesRemaining / (80 * 1024))
    : 0;

  const formatByMode = (bytes: number, isQuotaOrRemaining = false): string => {
    if (unitMode === 'gb') {
      return formatStorageGB(bytes, isQuotaOrRemaining ? 2 : 3);
    }
    if (unitMode === 'mb') {
      return formatStorageMB(bytes, isQuotaOrRemaining ? 1 : 2);
    }
    if (isQuotaOrRemaining) {
      return formatStorageGB(bytes, 2);
    }
    return formatStorageHuman(bytes);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-14">
      {/* Top Security & Admin Header */}
      <div className="bg-gradient-to-r from-amber-950/80 via-zinc-900 to-zinc-900 border border-amber-500/40 rounded-3xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={onBackToSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-zinc-300 text-xs font-bold border border-zinc-700 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Instellingen
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Geverifieerde Eigenaar
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-zinc-100 tracking-tight flex items-center gap-2.5 pt-1">
              Cervisium Beheer &amp; Admin Panel
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
              Realtime inzicht in je opslag (MB &amp; GB gebruikt en vrij), app-gebruik, geregistreerde accounts en de mogelijkheid om de website exact te bekijken zoals een specifieke gebruiker hem ziet.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              onClick={loadStats}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-zinc-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-amber-500/20 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Scannen...' : 'Ververs Scan'}
            </button>

            {stats && (
              <button
                onClick={handleExportFullAdminBackup}
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-bold transition-colors"
                title="Download alle gebruikers, rollen en records als JSON"
              >
                <Download className="w-4 h-4 text-amber-400" />
                Exporteer Data
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ADMIN DATA EXPORT & IMPORT (MIGRATIE & BACK-UP SECTIE) */}
      <div className="bg-zinc-900/90 border border-amber-500/30 rounded-3xl p-6 shadow-xl space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <FileJson className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-extrabold text-zinc-100">
                  Data Migratie: Exporteer &amp; Importeer Data
                </h2>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Server-side Beveiligd
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5 max-w-3xl">
                Exporteer één compleet JSON-bestand met alle geregistreerde gebruikers, rollen (<code className="text-amber-300">admin</code> / <code className="text-amber-300">user</code>), categorieën, biertjes, proefnotities, glazen en geüploade foto&apos;s, of importeer een bestaand bestand veilig.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* A. EXPORTEER DATA */}
          <div className="p-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 flex flex-col justify-between space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Download className="w-4 h-4" />
                1. Exporteer Alle Data (JSON)
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Download een volledige back-up met alle{' '}
                <strong className="text-zinc-200">{stats?.totalUsers ?? 0} gebruikers</strong>, hun rollen en alle bijbehorende records &amp; afbeeldingen.
              </p>
            </div>

            <button
              type="button"
              disabled={!stats || loading}
              onClick={handleExportFullAdminBackup}
              className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all"
            >
              <Download className="w-4 h-4" />
              Exporteer Data (Compleet JSON-bestand)
            </button>
          </div>

          {/* B. IMPORTEER DATA */}
          <div className="p-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Upload className="w-4 h-4" />
                2. Importeer Data (Beveiligde Upload)
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Laad een eerder geëxporteerd JSON-bestand in de database. Alle velden en afbeeldingen worden strikt gevalideerd.
              </p>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={skipDuplicatesOnImport}
                  onChange={(e) => setSkipDuplicatesOnImport(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-500"
                />
                <span className="text-xs font-semibold text-zinc-200">
                  Sla duplicaten over (op basis van e-mailadres &amp; record-ID)
                </span>
              </label>
            </div>

            <div>
              <input
                type="file"
                accept=".json,application/json"
                id="admin-database-import-input"
                onChange={handleImportAdminFile}
                disabled={importingAdminData}
                className="hidden"
              />
              <label
                htmlFor="admin-database-import-input"
                className={`w-full py-3 px-4 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all ${
                  importingAdminData
                    ? 'bg-zinc-900 border-zinc-800 text-zinc-500 cursor-wait'
                    : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/20 cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4" />
                {importingAdminData
                  ? 'Bezig met valideren & importeren...'
                  : 'Importeer Data (.json bestand kiezen)'}
              </label>
            </div>
          </div>
        </div>

        {importingAdminData && (
          <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-500/40 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-amber-300">
              <span>{importProgressLabel}</span>
              <span>{importProgressPct}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-300"
                style={{ width: `${importProgressPct}%` }}
              />
            </div>
          </div>
        )}

        {importError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        {importReport && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs space-y-1.5">
            <div className="font-extrabold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Database-import succesvol afgerond!
            </div>
            <p className="text-zinc-300">
              <strong>Geïmporteerd:</strong> {importReport.usersImported} gebruikers,{' '}
              {importReport.beersImported} bieren, {importReport.tastingsImported} proefnotities,{' '}
              {importReport.glassesImported} bierglazen, {importReport.categoriesImported} categorieën en{' '}
              {importReport.pubDealsImported} kroeg-acties.
            </p>
            <p className="text-zinc-400">
              <strong>Overgeslagen duplicaten:</strong> {importReport.usersSkippedDuplicate} bestaande gebruikers &amp;{' '}
              {importReport.recordsSkippedDuplicate} bestaande records overgeslagen.
            </p>
          </div>
        )}
      </div>

      {/* SECTIE: EIGEN DOMEIN & UITNODIGINGSLINKS */}
      <div className="bg-zinc-900/90 border border-amber-500/30 rounded-3xl p-6 shadow-xl space-y-5">
        <div className="flex items-start gap-3 border-b border-zinc-800 pb-4">
          <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-zinc-100">
              Eigen Domein &amp; Uitnodigingslinks
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Stel jouw eigen domein in (bijv. <code className="text-amber-300">https://cervisium.nl</code> of <code className="text-amber-300">cervisium.nl</code>). Alle vrienden-uitnodigingslinks die gebruikers in de app kopiëren of via WhatsApp/E-mail delen, worden automatisch met dit domein gegenereerd.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveCustomDomain} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
              <LinkIcon className="w-3.5 h-3.5 text-amber-400" />
              Systeem Domein voor Uitnodigingen
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={customDomainInput}
                onChange={(e) => setCustomDomainInput(e.target.value)}
                placeholder="https://cervisium.nl"
                className="flex-1 px-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500 text-zinc-100 text-sm outline-none transition-colors"
                required
              />
              <button
                type="submit"
                disabled={savingDomain}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all shrink-0 cursor-pointer"
              >
                <Save className={`w-4 h-4 ${savingDomain ? 'animate-spin' : ''}`} />
                {savingDomain ? 'Opslaan...' : 'Domein Opslaan'}
              </button>
            </div>
          </div>

          {/* Live Preview van de link */}
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-semibold text-zinc-300">Voorbeeld uitnodigingslink voor gebruikers:</span>
            <code className="text-amber-300 font-mono bg-zinc-900 px-3 py-1 rounded-lg border border-amber-500/20 shrink-0">
              {(customDomainInput.trim().startsWith('http')
                ? customDomainInput.trim().replace(/\/+$/, '')
                : `https://${customDomainInput.trim()}`.replace(/\/+$/, '')) || 'https://cervisium.nl'}
              /?invite=voorbeeld-id
            </code>
          </div>

          {domainStatus && (
            <div
              className={`p-3.5 rounded-2xl text-xs flex items-center gap-2.5 ${
                domainStatus.type === 'success'
                  ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
              }`}
            >
              {domainStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{domainStatus.text}</span>
            </div>
          )}
        </form>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs sm:text-sm flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !stats ? (
        <div className="p-14 rounded-3xl bg-zinc-900/70 border border-zinc-800 text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
          <p className="text-sm font-bold text-zinc-200">
            Opslagcapaciteit en gebruikersprofielen worden gescand...
          </p>
          <p className="text-xs text-zinc-500">
            Alle collecties (bieren, proefnotities, bierglazen, categorieën en foto&apos;s) worden doorgerekend.
          </p>
        </div>
      ) : stats ? (
        <>
          {/* 1. SERVER OPSLAG, RAM-GEBRUIK & APP CAPACITEIT CARD */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                  <HardDrive className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-zinc-100">
                    Server Opslag, RAM-geheugen &amp; App Data
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Realtime meting van de schijfopslag van je server, het actuele RAM-gebruik en de ruimte van alle bieren &amp; foto&apos;s
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                {/* Eenheid schakelaar */}
                <div className="inline-flex items-center rounded-xl bg-zinc-950 border border-zinc-800 p-1 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setUnitMode('auto')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      unitMode === 'auto'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Slim (KB/MB/GB)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitMode('mb')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      unitMode === 'mb'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    MB
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitMode('gb')}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      unitMode === 'gb'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    GB
                  </button>
                </div>

                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800/80 border border-zinc-700 text-[11px] font-semibold text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  Scan: {new Date(stats.scannedAt).toLocaleTimeString('nl-NL')}
                </span>
              </div>
            </div>

            {/* SERVER OPSLAG (DISK) & SERVER RAM-GEBRUIK */}
            {stats.serverMetrics && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Server Schijfopslag */}
                {(() => {
                  const diskTotal = stats.serverMetrics.diskTotalBytes || stats.quotaBytes;
                  const diskUsed = stats.serverMetrics.diskUsedBytes || stats.totalBytesUsed;
                  const diskFree = stats.serverMetrics.diskFreeBytes || stats.totalBytesRemaining;
                  const effectiveTotal = diskUsed + diskFree > 0 ? diskUsed + diskFree : diskTotal;
                  const diskPct =
                    effectiveTotal > 0 ? Math.min(100, (diskUsed / effectiveTotal) * 100) : 0;

                  return (
                    <div className="p-5 rounded-2xl bg-zinc-950/90 border border-amber-500/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                          <HardDrive className="w-4 h-4" />
                          <span>Server Schijfopslag (Disk)</span>
                        </div>
                        <span className="text-xs font-mono font-bold text-amber-300">
                          {diskPct.toLocaleString('nl-NL', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                          % gebruikt
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black text-zinc-100 font-mono">
                          {formatByMode(diskUsed, false)}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono">
                          van {formatByMode(diskTotal, true)} schijfruimte
                        </div>
                      </div>

                      <div className="w-full h-3 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden p-0.5">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-500"
                          style={{ width: `${Math.max(diskPct, 2)}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-0.5">
                        <span>
                          Beschikbaar: <strong className="text-emerald-300">{formatByMode(diskFree, true)}</strong>
                        </span>
                        <span>
                          In MB: <strong className="text-zinc-300">{formatStorageMB(diskFree, 0)} vrij</strong>
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Server RAM-gebruik */}
                {(() => {
                  const ramTotal = stats.serverMetrics.ramTotalBytes || 1;
                  const ramUsed = stats.serverMetrics.ramUsedBytes || 0;
                  const ramFree = stats.serverMetrics.ramFreeBytes || 0;
                  const appRss = stats.serverMetrics.appRamRssBytes || 0;
                  const ramPct = Math.min(100, (ramUsed / ramTotal) * 100);

                  return (
                    <div className="p-5 rounded-2xl bg-zinc-950/90 border border-emerald-500/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                          <Activity className="w-4 h-4" />
                          <span>Server RAM-Geheugen</span>
                        </div>
                        <span className="text-xs font-mono font-bold text-emerald-300">
                          {ramPct.toLocaleString('nl-NL', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                          % in gebruik
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl font-black text-zinc-100 font-mono">
                          {formatByMode(ramUsed, false)}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono">
                          van {formatByMode(ramTotal, true)} RAM
                        </div>
                      </div>

                      <div className="w-full h-3 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden p-0.5">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-500"
                          style={{ width: `${Math.max(ramPct, 2)}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-0.5">
                        <span>
                          Beschikbaar RAM: <strong className="text-emerald-300">{formatByMode(ramFree, false)}</strong>
                        </span>
                        <span>
                          Cervisium Proces RAM: <strong className="text-amber-300">{formatStorageMB(appRss, 1)}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* 3 App Data Cards: App Data Gebruikt / Foto's / Nog Ruimte Voor Bieren */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* App Data Gebruikt */}
              <div className="p-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-400 uppercase tracking-wider">
                  <span>Cervisium Collectie &amp; Data</span>
                  <Database className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-zinc-100 font-mono">
                  {formatByMode(stats.totalBytesUsed, false)}
                </div>
                <div className="text-xs text-zinc-400 flex items-center justify-between pt-1">
                  <span>
                    Collectie: <strong className="text-zinc-200">{formatStorageMB(stats.totalBytesUsed, 2)}</strong>
                  </span>
                  {stats.serverMetrics?.dbSizeBytes && stats.serverMetrics.dbSizeBytes > 0 ? (
                    <span className="text-[11px] text-amber-300 font-semibold">
                      DB op schijf: {formatStorageMB(stats.serverMetrics.dbSizeBytes, 1)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-400">
                      In GB: <strong className="text-zinc-300">{formatStorageGB(stats.totalBytesUsed, 3)}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* Resterend / Nog Over */}
              <div className="p-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-400 uppercase tracking-wider">
                  <span>Vrije Serveropslag</span>
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-emerald-300 font-mono">
                  {formatByMode(stats.totalBytesRemaining, true)}
                </div>
                <div className="text-xs text-zinc-400 flex items-center justify-between pt-1">
                  <span>
                    Totaal: <strong className="text-zinc-200">{formatByMode(stats.quotaBytes, true)}</strong>
                  </span>
                  <span className="text-[11px] text-emerald-400/90 font-semibold">
                    {formatStorageMB(stats.totalBytesRemaining, 0)} vrij
                  </span>
                </div>
              </div>

              {/* Schatting Bieren */}
              <div className="p-5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  <span>Capaciteit voor Bieren</span>
                  <Sparkles className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-zinc-100 font-mono">
                  {estimatedRemainingBeersWithPhoto.toLocaleString('nl-NL')}
                </div>
                <div className="text-xs text-zinc-400 flex items-center justify-between pt-1">
                  <span>Bieren incl. foto (max 80 KB/foto)</span>
                  <span className="text-amber-300 font-semibold">Ruim voldoende</span>
                </div>
              </div>
            </div>

            {/* Uitsplitsing per Collectie & Foto's */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Bieren Collectie</div>
                <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
                  {formatByMode(stats.collectionBytes.beers)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalBeers} {stats.totalBeers === 1 ? 'bier' : 'bieren'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Bierglazen</div>
                <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
                  {formatByMode(stats.collectionBytes.glasses)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalGlasses} {stats.totalGlasses === 1 ? 'glas' : 'glazen'} ({stats.totalGlassPieces} stuks)
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Proefnotities</div>
                <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
                  {formatByMode(stats.collectionBytes.tastings)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalTastings} {stats.totalTastings === 1 ? 'proefnotitie' : 'proefnotities'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Categorieën</div>
                <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
                  {formatByMode(stats.collectionBytes.categories)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalCategories} {stats.totalCategories === 1 ? 'categorie' : 'categorieën'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Foto-opslag</div>
                <div className="text-sm font-extrabold text-amber-300 mt-0.5">
                  {formatByMode(stats.photoBytesUsed)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalPhotos} {stats.totalPhotos === 1 ? 'foto' : "foto's"}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                <div className="text-[11px] text-zinc-400">Tekst &amp; Indexen</div>
                <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
                  {formatByMode(stats.metadataBytesUsed)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.totalDocuments} {stats.totalDocuments === 1 ? 'document' : 'documenten'}
                </div>
              </div>
            </div>
          </div>

          {/* 2. APP GEBRUIK & STATISTIEKEN KPI'S */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 shadow-lg">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider">Gebruikers</span>
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-black text-zinc-100">{stats.totalUsers}</div>
              <div className="text-xs text-zinc-400 flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                <span>{stats.activeUsersToday} vandaag actief &bull; {stats.activeUsersLast7Days} deze week</span>
              </div>
            </div>

            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 shadow-lg">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider">Totaal Biertjes</span>
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                  <BeerIcon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-black text-zinc-100">{stats.totalBeers}</div>
              <div className="text-xs text-zinc-400">
                {stats.totalTastings} proefnotities &bull; gem.{' '}
                {stats.totalUsers > 0 ? (stats.totalBeers / stats.totalUsers).toFixed(1) : '0'} per gebruiker
              </div>
            </div>

            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 shadow-lg">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider">Totaal Bierglazen</span>
                <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400">
                  <Tag className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-black text-zinc-100">{stats.totalGlasses}</div>
              <div className="text-xs text-zinc-400">
                {stats.totalGlassPieces} fysieke glazen in kasten &bull; {stats.totalCategories} bierstijlen
              </div>
            </div>

            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 shadow-lg">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider">Geüploade Foto&apos;s</span>
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
                  <ImageIcon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-black text-zinc-100">{stats.totalPhotos}</div>
              <div className="text-xs text-zinc-400">
                {formatStorageHuman(stats.photoBytesUsed)} aan afbeeldingen in database
              </div>
            </div>
          </div>

          {/* 3. GEBRUIKERSLIJST & "BEKIJK WEBSITE ALS GEBRUIKER" */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-zinc-900/90 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5 min-w-0">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-800 pb-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-zinc-100 flex items-center gap-2">
                    <Users className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>Alle Gebruikers ({stats.users.length})</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Beheer geregistreerde accounts, bekijk de website als een gebruiker of plan een accountverwijdering met herstelperiode.
                  </p>
                </div>

                {/* Zoek gebruiker */}
                <div className="relative w-full md:w-64 shrink-0">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Zoek op naam of e-mail..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {userActionNotice && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
                    userActionNotice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {userActionNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span className="leading-relaxed">{userActionNotice.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUserActionNotice(null)}
                    className="text-zinc-400 hover:text-zinc-100 shrink-0 cursor-pointer"
                    aria-label="Sluit melding"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Filter tussen alle gebruikers en geplande verwijderingen */}
              {scheduledDeletionCount > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUserFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      userFilter === 'all'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    Alle gebruikers ({stats.users.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserFilter('scheduled')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      userFilter === 'scheduled'
                        ? 'bg-rose-500 text-white border-rose-400'
                        : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    Ingepland voor verwijdering ({scheduledDeletionCount})
                  </button>
                </div>
              )}

              {filteredUsers.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500 bg-zinc-950/50 rounded-2xl border border-dashed border-zinc-800">
                  {userFilter === 'scheduled'
                    ? 'Er staan momenteel geen profielen ingepland voor verwijdering.'
                    : 'Geen gebruikers gevonden voor deze zoekopdracht.'}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {filteredUsers.map((summary) => {
                    const isSelf = summary.user.id === adminUser.id || isOwnerEmail(summary.user.email);
                    const isCurrentlyImpersonating =
                      currentlyViewingUser?.id === summary.user.id;
                    const isEditingThisUser = editingUserId === summary.user.id;
                    const scheduledDeletionAt = summary.user.scheduledDeletionAt;
                    const countdown = scheduledDeletionAt
                      ? formatCountdownRemaining(scheduledDeletionAt)
                      : null;

                    return (
                      <div
                        key={summary.user.id}
                        className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                          scheduledDeletionAt
                            ? 'bg-rose-950/20 border-rose-500/40'
                            : isCurrentlyImpersonating
                            ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/30'
                            : 'bg-zinc-950/85 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {/* Rij 1: Profielgegevens op volle breedte */}
                        <div className="flex items-start gap-3.5 min-w-0">
                          {summary.user.avatarUrl ? (
                            <img
                              src={summary.user.avatarUrl}
                              alt={summary.user.name}
                              className={`w-12 h-12 rounded-2xl object-cover ring-2 shrink-0 ${
                                scheduledDeletionAt
                                  ? 'ring-rose-500/50 opacity-75 grayscale'
                                  : 'ring-amber-500/30'
                              }`}
                            />
                          ) : (
                            <div
                              className={`w-12 h-12 rounded-2xl font-extrabold text-lg flex items-center justify-center shrink-0 border ${
                                scheduledDeletionAt
                                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                  : 'bg-amber-500/20 border-amber-500/30 text-amber-300'
                              }`}
                            >
                              {summary.user.name.charAt(0).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap min-w-0">
                                <h3 className="text-sm sm:text-base font-extrabold text-zinc-100 truncate">
                                  {summary.user.name}
                                </h3>
                                {isSelf && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    Eigenaar (Jij)
                                  </span>
                                )}
                                {scheduledDeletionAt && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                    <Ban className="w-3 h-3" />
                                    Geblokkeerd
                                  </span>
                                )}
                                {isCurrentlyImpersonating && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    Nu aan het bekijken
                                  </span>
                                )}
                              </div>

                              <span className="text-[11px] font-mono font-bold text-amber-300 shrink-0">
                                {formatStorageHuman(summary.storageBytes)}
                              </span>
                            </div>

                            <div className="text-xs text-zinc-400 truncate">
                              {summary.user.email ? (
                                <span className="font-mono">{summary.user.email}</span>
                              ) : (
                                <span className="text-zinc-500 italic">
                                  Geen e-mailadres gekoppeld — gebruik &lsquo;Naam aanpassen&rsquo;
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] text-zinc-400 flex-wrap">
                              <span className="inline-flex items-center gap-1 font-semibold text-zinc-200">
                                <BeerIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                {summary.beersCount} {summary.beersCount === 1 ? 'bier' : 'bieren'}
                              </span>
                              <span className="text-zinc-700">&bull;</span>
                              <span>{summary.tastingsCount} {summary.tastingsCount === 1 ? 'proefnotitie' : 'proefnotities'}</span>
                              <span className="text-zinc-700">&bull;</span>
                              <span>{summary.glassesCount} glazen ({summary.glassesTotalPieces} stuks)</span>
                              <span className="text-zinc-700">&bull;</span>
                              <span>{summary.categoriesCount} categorieën</span>
                            </div>
                          </div>
                        </div>

                        {/* Rij 2: Actiebalk netjes onder het profiel, zonder wringen */}
                        <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onViewAsUser(summary)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold shadow-sm shadow-amber-500/20 transition-all cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>Bekijk als {summary.user.name.split(' ')[0]}</span>
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPreviewUser(
                                  previewUser?.user.id === summary.user.id ? null : summary
                                )
                              }
                              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                                previewUser?.user.id === summary.user.id
                                  ? 'bg-zinc-800 border-amber-500/40 text-amber-300'
                                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300'
                              }`}
                            >
                              {previewUser?.user.id === summary.user.id ? 'Sluit info' : 'Collectie info'}
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingThisUser) {
                                    setEditingUserId(null);
                                  } else {
                                    setEditingUserId(summary.user.id);
                                    setEditName(
                                      summary.user.name.startsWith('Bierliefhebber Account #') ||
                                        summary.user.name.startsWith('Gebruiker (')
                                        ? ''
                                        : summary.user.name
                                    );
                                    setEditEmail(summary.user.email || '');
                                  }
                                }}
                                className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                {isEditingThisUser ? 'Annuleren' : 'Naam aanpassen'}
                              </button>
                            )}
                          </div>

                          {!isSelf && !scheduledDeletionAt && (
                            <button
                              type="button"
                              onClick={() => openScheduleDeletionModal(summary)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-300 text-xs font-bold transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Verwijderen</span>
                            </button>
                          )}
                        </div>

                        {/* Statuspaneel & herstelknoppen voor geblokkeerde accounts in afwachting van verwijdering */}
                        {!isSelf && scheduledDeletionAt && countdown && (
                          <div className="p-3.5 rounded-xl bg-rose-950/45 border border-rose-500/30 space-y-3">
                            <div className="space-y-1 text-xs">
                              <div className="flex items-center gap-2 text-rose-200 font-bold flex-wrap">
                                <Timer className="w-4 h-4 text-rose-400 shrink-0" />
                                <span>{countdown.label}</span>
                                <span className="text-[11px] font-mono text-rose-300/80">
                                  &bull; Definitief op {countdown.exactDate}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400 leading-relaxed">
                                Profiel is geblokkeerd (inloggen uitgeschakeld).
                                {summary.user.deletionReason ? (
                                  <span className="text-zinc-300">
                                    {' '}
                                    Notitie: &ldquo;{summary.user.deletionReason}&rdquo;
                                  </span>
                                ) : null}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={restoringUserId === summary.user.id}
                                onClick={() => handleRestoreUser(summary)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {restoringUserId === summary.user.id
                                    ? 'Terugzetten...'
                                    : 'Profiel terugzetten'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openScheduleDeletionModal(summary)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>Timer aanpassen</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPermanentDeleteTarget(summary)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors cursor-pointer sm:ml-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Nu wissen</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline formulier om naam/e-mail aan een bestaand database-account te koppelen */}
                        {isEditingThisUser && (
                          <div className="pt-3.5 border-t border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="Accountnaam invullen (bijv. voornaam)..."
                              className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                            />
                            <input
                              type="email"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              placeholder="E-mailadres (optioneel)..."
                              className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              disabled={savingUserLabel}
                              onClick={async () => {
                                setSavingUserLabel(true);
                                try {
                                  await updateAdminUserProfileLabel(
                                    adminUser,
                                    summary.user.id,
                                    editName,
                                    editEmail
                                  );
                                  setEditingUserId(null);
                                  await loadStats();
                                } finally {
                                  setSavingUserLabel(false);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition-colors shrink-0"
                            >
                              {savingUserLabel ? 'Opslaan...' : 'Opslaan'}
                            </button>
                          </div>
                        )}

                        {/* Uitklapbare snelle collectie-inspectie binnen het Admin Panel */}
                        {previewUser?.user.id === summary.user.id && (
                          <div className="pt-3.5 border-t border-zinc-800 space-y-3">
                            <div className="flex items-center justify-between text-xs text-zinc-400 flex-wrap gap-2">
                              <span>
                                Account: <strong className="text-zinc-200">{summary.user.name}</strong>
                              </span>
                              <span>
                                Laatst actief:{' '}
                                <strong className="text-zinc-200">
                                  {new Date(summary.lastActivityIso).toLocaleString('nl-NL')}
                                </strong>
                              </span>
                              <span>
                                Gemiddelde beoordeling:{' '}
                                <strong className="text-amber-400">
                                  {summary.avgRating > 0 ? `${summary.avgRating.toFixed(1)} / 10` : 'Nog geen scores'}
                                </strong>
                              </span>
                            </div>

                            {summary.beers.length === 0 && summary.glasses.length === 0 ? (
                              <p className="text-xs text-zinc-500 italic">
                                Deze gebruiker heeft nog geen biertjes of bierglazen toegevoegd ({summary.categoriesCount} categorieën aanwezig).
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {summary.beers.length > 0 && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                                    {summary.beers.slice(0, 12).map((b) => (
                                      <div
                                        key={b.id}
                                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          {b.photoUrl ? (
                                            <img
                                              src={b.photoUrl}
                                              alt={b.name}
                                              className="w-8 h-8 rounded-lg object-cover shrink-0"
                                            />
                                          ) : (
                                            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0">
                                              <BeerIcon className="w-4 h-4" />
                                            </div>
                                          )}
                                          <div className="min-w-0">
                                            <div className="font-bold text-zinc-100 truncate">{b.name}</div>
                                            <div className="text-[10px] text-zinc-400 truncate">
                                              {b.brewery || 'Brouwerij onbekend'} &bull; {b.abv}%
                                            </div>
                                          </div>
                                        </div>
                                        {b.favorite && (
                                          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {currentlyViewingUser && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-200 min-w-0">
                    Je bekijkt de website momenteel als{' '}
                    <strong>{currentlyViewingUser.name}</strong> ({currentlyViewingUser.email}).
                  </div>
                  <button
                    onClick={onStopViewingAsUser}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold shrink-0 cursor-pointer"
                  >
                    Terug naar eigen account
                  </button>
                </div>
              )}
            </div>

            {/* 4. RECENTE APP ACTIVITEIT TIJDLIJN */}
            <div className="lg:col-span-4 bg-zinc-900/90 border border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4 min-w-0">
              <div className="border-b border-zinc-800 pb-3">
                <h2 className="text-base font-extrabold text-zinc-100 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  Recente App Activiteit
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Laatste toevoegingen en sessies in de database
                </p>
              </div>

              {stats.recentActivity.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Nog geen recente activiteit geregistreerd.
                </div>
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {stats.recentActivity.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-400 truncate">
                          {item.userName}
                        </span>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {new Date(item.dateIso).toLocaleDateString('nl-NL', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-zinc-200 truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{item.subtitle}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}

      {/* Modal: Profiel blokkeren & verwijdering inplannen met instelbare timer */}
      {scheduleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
          onClick={() => !submittingDeletionAction && setScheduleTarget(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-zinc-900 border border-zinc-700 shadow-2xl p-5 sm:p-6 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
                  <Timer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-zinc-100">
                    {scheduleTarget.user.scheduledDeletionAt
                      ? 'Verwijder-timer aanpassen'
                      : 'Profiel verwijderen met timer'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {scheduleTarget.user.name}
                    {scheduleTarget.user.email ? ` · ${scheduleTarget.user.email}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingDeletionAction}
                onClick={() => setScheduleTarget(null)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Sluiten"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 leading-relaxed space-y-1">
              <div className="font-bold text-rose-300 flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span>Directe blokkade van profieltoegang</span>
              </div>
              <p className="text-rose-100/85">
                Zodra je dit bevestigt kan deze gebruiker <strong>niet meer inloggen of in het profiel</strong>.
                Pas nadat de timer afloopt worden het account en alle bieren, glazen en foto&apos;s definitief gewist.
                Tot die tijd kun je het profiel altijd weer met één klik terugzetten.
              </p>
            </div>

            {/* Snelle timer-presets */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Kies een standaard wachttijd
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { label: '1 uur', d: 0, h: 1, m: 0 },
                  { label: '1 dag', d: 1, h: 0, m: 0 },
                  { label: '7 dagen', d: 7, h: 0, m: 0 },
                  { label: '14 dagen', d: 14, h: 0, m: 0 },
                  { label: '1 maand (30d)', d: 30, h: 0, m: 0 },
                  { label: '2 maanden (60d)', d: 60, h: 0, m: 0 },
                ].map((preset) => {
                  const isActive =
                    timerDays === preset.d &&
                    timerHours === preset.h &&
                    timerMinutes === preset.m;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setTimerDays(preset.d);
                        setTimerHours(preset.h);
                        setTimerMinutes(preset.m);
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-500 text-zinc-950 border-amber-400 shadow-sm'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aangepaste timer invoer */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Of stel zelf de timer in
              </label>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400 block">Dagen</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={timerDays}
                    onChange={(e) =>
                      setTimerDays(Math.max(0, Math.min(365, Math.floor(Number(e.target.value) || 0))))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400 block">Uren</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={timerHours}
                    onChange={(e) =>
                      setTimerHours(Math.max(0, Math.min(23, Math.floor(Number(e.target.value) || 0))))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400 block">Minuten</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={timerMinutes}
                    onChange={(e) =>
                      setTimerMinutes(Math.max(0, Math.min(59, Math.floor(Number(e.target.value) || 0))))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Live voorvertoning exacte verwijderdatum */}
            {(() => {
              const totalMs = ((timerDays * 24 + timerHours) * 60 + timerMinutes) * 60_000;
              const previewDate =
                totalMs >= 60_000
                  ? new Date(nowMs + totalMs).toLocaleString('nl-NL', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : null;
              return (
                <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-400">Definitieve verwijdering op:</span>
                  <span className={`font-bold text-right ${previewDate ? 'text-amber-300' : 'text-rose-400'}`}>
                    {previewDate || 'Stel minimaal 1 minuut in'}
                  </span>
                </div>
              );
            })()}

            {/* Optionele beheerdersnotitie */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Reden / notitie (optioneel, alleen zichtbaar voor jou)
              </label>
              <input
                type="text"
                maxLength={250}
                value={deletionReason}
                onChange={(e) => setDeletionReason(e.target.value)}
                placeholder="Bijv. inactief account of op verzoek..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submittingDeletionAction}
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-colors cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="button"
                disabled={
                  submittingDeletionAction ||
                  timerDays * 24 * 60 + timerHours * 60 + timerMinutes < 1
                }
                onClick={handleConfirmScheduleDeletion}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold shadow-lg shadow-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Timer className="w-4 h-4" />
                {submittingDeletionAction
                  ? 'Opslaan...'
                  : scheduleTarget.user.scheduledDeletionAt
                  ? 'Timer bijwerken'
                  : 'Blokkeren & Verwijdering Plannen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bevestiging voor direct definitief verwijderen */}
      {permanentDeleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => !submittingDeletionAction && setPermanentDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-zinc-900 border border-rose-500/40 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-zinc-100">
                  Direct definitief verwijderen?
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Hiermee worden het account van{' '}
                  <strong className="text-zinc-100">{permanentDeleteTarget.user.name}</strong> en alle
                  bijbehorende bieren ({permanentDeleteTarget.beersCount}), proefnotities (
                  {permanentDeleteTarget.tastingsCount}) en glazen ({permanentDeleteTarget.glassesCount})
                  <strong className="text-rose-300"> direct en onomkeerbaar</strong> gewist zonder op de
                  timer te wachten.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={submittingDeletionAction}
                onClick={() => setPermanentDeleteTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-colors cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="button"
                disabled={submittingDeletionAction}
                onClick={handleConfirmPermanentDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {submittingDeletionAction ? 'Verwijderen...' : 'Ja, nu definitief wissen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
