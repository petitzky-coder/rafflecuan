import React, { useState, useEffect, useCallback, useTransition, useMemo } from 'react';
import { TopBar, AppTab } from './components/TopBar';
import { WalletBar } from './components/WalletBar';
import { StatsOverview } from './components/StatsOverview';
import { CharacterGrid } from './components/CharacterGrid';
import { RaffleTable } from './components/RaffleTable';
import { ActiveRafflesView } from './components/ActiveRafflesView';
import { NxpcRoiView } from './components/NxpcRoiView';
import { NesoSpendView } from './components/NesoSpendView';
import { WalletCompareView } from './components/WalletCompareView';
import { ServerLayerExplorer } from './components/ServerLayerExplorer';
import { CharacterDetailModal } from './components/CharacterDetailModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import {
  Character,
  CharacterScanResult,
  RaffleHistoryEvent,
  WalletStats,
  ServerInfoItem,
} from './types';
import {
  fetchServerInfo,
  fetchAllCharacters,
  runBatchScan,
  getCustomApiKey,
  refreshSingleCharacter,
} from './services/msuApi';
import { computeRewardSummary } from './utils/rewards';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

type HistoryWeekFilter = 'all' | 'this_week' | 'last_week' | '2_weeks_ago' | '3_weeks_ago';

function getHistoryWeekBounds(filter: HistoryWeekFilter) {
  if (filter === 'all') {
    return {
      startMs: null as number | null,
      endMs: null as number | null,
      rangeText: '30 hari terakhir',
      periodLabel: '30 hari terakhir',
      description:
        'Seluruh hasil draw raffle (Boss, Field, Konten) dalam 30 hari terakhir dengan rincian status, item drop, dan NESO.',
    };
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date();
  const endOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();

  const weekMeta: Record<Exclude<HistoryWeekFilter, 'all'>, { offset: number; label: string }> = {
    this_week: { offset: 0, label: 'Minggu Ini' },
    last_week: { offset: 1, label: 'Minggu Kemarin' },
    '2_weeks_ago': { offset: 2, label: '2 Minggu Kemarin' },
    '3_weeks_ago': { offset: 3, label: '3 Minggu Kemarin' },
  };

  const { offset, label } = weekMeta[filter];
  const endMs = endOfTodayMs - offset * 7 * DAY_MS;
  const startMs = endMs - 7 * DAY_MS;

  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  const rangeText = `${fmt(startMs)} – ${fmt(endMs - 1)}`;

  return {
    startMs,
    endMs,
    rangeText,
    periodLabel: `${label}: ${rangeText}`,
    description: `Hasil draw raffle khusus periode ${label} (${rangeText}) tanpa digabung antar minggu.`,
  };
}

export default function App() {
  const [, startTransition] = useTransition();
  const [walletAddress, setWalletAddress] = useState<string>('');
  const raffleDays = 30;
  const [historyWeekFilter, setHistoryWeekFilter] = useState<HistoryWeekFilter>('all');
  const [activeTab, setActiveTab] = useState<AppTab>('overview');

  // Application Data States
  const [characters, setCharacters] = useState<Character[]>([]);
  const [scanResults, setScanResults] = useState<Record<string, CharacterScanResult>>({});
  const [events, setEvents] = useState<RaffleHistoryEvent[]>([]);
  const [walletStats, setWalletStats] = useState<WalletStats | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfoItem[]>([]);

  // Scan & Progress States
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isRefreshingSingleChar, setIsRefreshingSingleChar] = useState<boolean>(false);
  const [scanProgressText, setScanProgressText] = useState<string>('');
  const [scanProgressPercent, setScanProgressPercent] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Modals & Character selection
  const [selectedCharacterForModal, setSelectedCharacterForModal] = useState<Character | null>(null);
  const [selectedCharacterForFilter, setSelectedCharacterForFilter] = useState<string | undefined>(undefined);
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState<boolean>(false);
  const [hasCustomKey, setHasCustomKey] = useState<boolean>(Boolean(getCustomApiKey()));

  // 1. Initial Load: Fetch Server status
  useEffect(() => {
    let isSubscribed = true;
    async function init() {
      const info = await fetchServerInfo();
      if (isSubscribed) {
        setServerInfo(info);
      }
    }
    init();
    return () => {
      isSubscribed = false;
    };
  }, []);

  // 2. Perform Full Wallet Scan
  const handleScanWallet = useCallback(
    async (targetAddress: string, days = 30) => {
      const cleanAddress = targetAddress.trim();
      if (!cleanAddress) return;

      setIsScanning(true);
      setErrorMessage(null);
      setSuccessNotice(null);
      setScanProgressPercent(10);
      setScanProgressText('Menghubungkan ke MSU OpenAPI...');

      try {
        // Step 1: Fetch all characters in wallet
        setScanProgressText('Mengambil daftar karakter dari wallet...');
        setScanProgressPercent(25);
        const chars = await fetchAllCharacters(cleanAddress, (count) => {
          setScanProgressText(`Mengambil karakter... (${count} terdeteksi)`);
        });

        startTransition(() => {
          setCharacters(chars);
        });

        if (chars.length === 0) {
          setScanProgressPercent(100);
          setWalletStats(null);
          setScanResults({});
          setEvents([]);
          setSuccessNotice('Tidak ada karakter ditemukan pada alamat wallet ini.');
          setIsScanning(false);
          return;
        }

        // Step 2: Batch scan all characters for raffle participation & history
        setScanProgressText(
          `Memindai riwayat raffle untuk ${chars.length} karakter (Rentang: ${days} hari)...`
        );
        setScanProgressPercent(50);

        const now = new Date();
        const fromDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
        const toDate = now.toISOString();

        const batchData = await runBatchScan(cleanAddress, chars, fromDate, toDate);

        setScanProgressPercent(90);
        setScanProgressText('Menyusun statistik dan indeks hadiah...');

        const resultsMap: Record<string, CharacterScanResult> = {};
        for (const res of batchData.characters) {
          resultsMap[res.characterAssetKey] = res;
        }

        startTransition(() => {
          setScanResults(resultsMap);
          setEvents(batchData.events || []);
          setWalletStats(batchData.walletStats);
        });

        setScanProgressPercent(100);
        setSuccessNotice(
          `Berhasil mengumpulkan data: ${chars.length} karakter, ${batchData.events.length} riwayat raffle.`
        );
      } catch (err: any) {
        console.error('Scan error:', err);
        setErrorMessage(err.message || 'Terjadi kesalahan saat memindai wallet.');
      } finally {
        setIsScanning(false);
      }
    },
    []
  );


  const handleApplyWallet = useCallback(
    (newAddress: string) => {
      const clean = newAddress.trim();
      if (!clean) return;
      setWalletAddress(clean);
      handleScanWallet(clean, raffleDays);
    },
    [handleScanWallet, raffleDays]
  );

  const historyWeekBounds = useMemo(
    () => getHistoryWeekBounds(historyWeekFilter),
    [historyWeekFilter]
  );

  const filteredHistoryEvents = useMemo(() => {
    const { startMs, endMs } = historyWeekBounds;
    if (startMs === null || endMs === null) return events;
    return events.filter((evt) => {
      const t = new Date(evt.raffledAt || 0).getTime();
      return t >= startMs && t < endMs;
    });
  }, [events, historyWeekBounds]);

  const displayedEvents = activeTab === 'history' ? filteredHistoryEvents : events;

  const displayedWalletStats = useMemo<WalletStats | null>(() => {
    if (activeTab !== 'history' || historyWeekFilter === 'all') {
      return walletStats;
    }
    if (!walletStats && characters.length === 0) {
      return null;
    }

    const activeCharSet = new Set<string>();
    let totalWins = 0;
    let totalLosses = 0;
    let totalClaimed = 0;
    let totalClaimable = 0;

    for (const evt of filteredHistoryEvents) {
      if (evt.characterAssetKey) {
        activeCharSet.add(evt.characterAssetKey);
      }
      const state = (evt.state || '').toUpperCase();
      const hasWonPrizes = (evt.prizes || []).some(
        (p) => parseFloat(p.winCount?.value || '0') > 0
      );
      const isWin = state.includes('WIN') || state.includes('CLAIM') || hasWonPrizes;

      if (isWin) {
        totalWins++;
        if (state.includes('CLAIMED')) totalClaimed++;
        if (state.includes('CLAIMABLE')) totalClaimable++;
      } else if (state.includes('LOSE')) {
        totalLosses++;
      }
    }

    const totalParticipations = filteredHistoryEvents.length;
    const overallWinRate =
      totalParticipations > 0 ? Number(((totalWins / totalParticipations) * 100).toFixed(1)) : 0;
    const rewardSummary = computeRewardSummary(filteredHistoryEvents);

    return {
      totalCharacters: walletStats?.totalCharacters ?? characters.length,
      charactersWithHistory: activeCharSet.size,
      totalParticipations,
      totalWins,
      totalLosses,
      totalClaimed,
      totalClaimable,
      totalNesoWon: rewardSummary.neso,
      totalActiveRaffles: walletStats?.totalActiveRaffles ?? 0,
      overallWinRate,
      rewardSummary,
    };
  }, [activeTab, historyWeekFilter, walletStats, characters.length, filteredHistoryEvents]);

  const displayedPeriodLabel =
    activeTab === 'history' ? historyWeekBounds.periodLabel : '30 hari terakhir';

  const handleFilterHistoryByCharacter = (charName: string) => {
    setSelectedCharacterForFilter(charName);
    setActiveTab('history');
  };

  const handleRefreshSingleCharacter = async (char: Character) => {
    setIsRefreshingSingleChar(true);
    try {
      const refreshed = await refreshSingleCharacter(char.assetKey, walletAddress, raffleDays);
      setScanResults((prev) => ({
        ...prev,
        [char.assetKey]: {
          ...prev[char.assetKey],
          characterAssetKey: char.assetKey,
          characterName: char.name,
          characterData: char.data,
          tokenId: char.tokenId,
          categoryNo: char.categoryNo,
          activeRaffles: refreshed.activeRaffles || [],
          raffleHistories: refreshed.raffleHistories || [],
          stats: refreshed.stats || prev[char.assetKey]?.stats,
        },
      }));

      const withoutCurrent = events.filter((e) => e.characterAssetKey !== char.assetKey);
      const newEvents = (refreshed.raffleHistories || []).map((h: any) => ({
        ...h,
        characterAssetKey: char.assetKey,
        characterName: char.name,
        characterLevel: char.data?.level,
        characterJob: char.data?.jobCode,
        characterImage: char.data?.imageUrl,
      }));
      const combined = [...withoutCurrent, ...newEvents].sort(
        (a, b) =>
          new Date(b.raffledAt || 0).getTime() - new Date(a.raffledAt || 0).getTime()
      );
      setEvents(combined);

      setWalletStats((prevStats) => {
        if (!prevStats) return prevStats;
        return {
          ...prevStats,
          rewardSummary: computeRewardSummary(combined),
        };
      });

      setSuccessNotice(`Data raffle untuk ${char.name} berhasil diperbarui.`);
    } catch (err: any) {
      setErrorMessage(err.message || `Gagal memperbarui data untuk ${char.name}`);
    } finally {
      setIsRefreshingSingleChar(false);
    }
  };

  const availableCharacterNames = characters.map((c) => c.name);

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col selection:bg-amber-500 selection:text-slate-950">
      {/* Top Bar */}
      <TopBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        serverInfo={serverInfo}
        onOpenApiKeyModal={() => setIsApiKeyModalOpen(true)}
        onRefreshAll={() => handleScanWallet(walletAddress, raffleDays)}
        isScanning={isScanning}
        hasCustomKey={hasCustomKey}
      />

      {/* Main Viewport Container */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Universal Wallet Input Bar (hidden on multi-wallet compare tab) */}
        {activeTab !== 'compare' && (
          <WalletBar
            walletAddress={walletAddress}
            onApplyWallet={handleApplyWallet}
            isScanning={isScanning}
            scanProgressText={scanProgressText}
            scanProgressPercent={scanProgressPercent}
            totalCharactersFound={characters.length}
          />
        )}

        {/* Status Alerts */}
        {errorMessage && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <div className="flex-1">{errorMessage}</div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-red-400 hover:text-white"
            >
              Tutup
            </button>
          </div>
        )}

        {successNotice && !isScanning && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="flex-1">{successNotice}</div>
            <button
              onClick={() => setSuccessNotice(null)}
              className="text-emerald-400 hover:text-white"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Global Wallet KPI Strip */}
        {activeTab !== 'roi' && activeTab !== 'neso_spend' && activeTab !== 'compare' && (
          <StatsOverview
            stats={displayedWalletStats}
            totalCharacters={characters.length}
            events={displayedEvents}
            periodLabel={displayedPeriodLabel}
          />
        )}

        {/* View Switching */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <CharacterGrid
              characters={characters}
              scanResults={scanResults}
              onSelectCharacter={(char) => setSelectedCharacterForModal(char)}
              onFilterHistoryByCharacter={handleFilterHistoryByCharacter}
            />

            {/* Quick Recent Activity preview if history exists */}
            {events.length > 0 && (
              <div className="pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-base font-semibold text-white">
                    Riwayat Raffle Terbaru
                  </h3>
                  <button
                    onClick={() => setActiveTab('history')}
                    className="text-xs text-amber-400 hover:text-amber-300 transition-colors font-medium"
                  >
                    Buka Semua ({events.length}) &rarr;
                  </button>
                </div>
                <RaffleTable
                  events={events.slice(0, 10)}
                  selectedCharacterName={selectedCharacterForFilter}
                  onClearCharacterFilter={() => setSelectedCharacterForFilter(undefined)}
                  onSelectCharacterName={(name) => setSelectedCharacterForFilter(name)}
                  availableCharacters={availableCharacterNames}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Log Riwayat Raffle Seluruh Karakter
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {historyWeekBounds.description}
                </p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg text-xs">
                  {[
                    { id: 'all', label: 'Semua (30 Hari)' },
                    { id: 'this_week', label: 'Minggu Ini' },
                    { id: 'last_week', label: 'Minggu Kemarin' },
                    { id: '2_weeks_ago', label: '2 Minggu Kemarin' },
                    { id: '3_weeks_ago', label: '3 Minggu Kemarin' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setHistoryWeekFilter(opt.id as HistoryWeekFilter)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                        historyWeekFilter === opt.id
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {filteredHistoryEvents.length} Catatan
                </span>
              </div>
            </div>

            <RaffleTable
              events={filteredHistoryEvents}
              selectedCharacterName={selectedCharacterForFilter}
              onClearCharacterFilter={() => setSelectedCharacterForFilter(undefined)}
              onSelectCharacterName={(name) => setSelectedCharacterForFilter(name)}
              availableCharacters={availableCharacterNames}
            />
          </div>
        )}

        {activeTab === 'active' && (
          <ActiveRafflesView characters={Object.values(scanResults)} />
        )}

        {activeTab === 'neso_spend' && (
          <NesoSpendView
            walletAddress={walletAddress}
            raffleEvents={events}
            hasScannedRaffle={walletStats !== null}
            isScanningRaffle={isScanning}
            onRequestRaffleScan={() => handleScanWallet(walletAddress, raffleDays)}
          />
        )}

        {activeTab === 'roi' && (
          <NxpcRoiView walletAddress={walletAddress} />
        )}

        {activeTab === 'compare' && <WalletCompareView />}

        {activeTab === 'server' && (
          <ServerLayerExplorer serverInfo={serverInfo} />
        )}
      </main>

      {/* Character Detail Modal */}
      <CharacterDetailModal
        character={selectedCharacterForModal}
        scanResult={
          selectedCharacterForModal ? scanResults[selectedCharacterForModal.assetKey] : undefined
        }
        onClose={() => setSelectedCharacterForModal(null)}
        onRefreshCharacter={
          selectedCharacterForModal
            ? () => handleRefreshSingleCharacter(selectedCharacterForModal)
            : undefined
        }
        isRefreshing={isRefreshingSingleChar}
      />

      {/* API Key Modal */}
      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        onClose={() => setIsApiKeyModalOpen(false)}
        onKeyUpdated={() => {
          setHasCustomKey(Boolean(getCustomApiKey()));
          handleScanWallet(walletAddress, raffleDays);
        }}
      />

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-800 bg-[#090d16] py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span>MSU Character Raffle Tracker</span>
            <span aria-hidden="true">·</span>
            <span>MapleStory Universe OpenAPI</span>
          </div>
          <div className="font-mono text-[11px] text-slate-600">
            Ain World · Endpoints: characters · server · raffles · history/stream
          </div>
        </div>
      </footer>
    </div>
  );
}
