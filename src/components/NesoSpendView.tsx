import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Coins,
  Percent,
  Download,
  Search,
  Copy,
  Check,
  AlertCircle,
  Wallet,
  Pickaxe,
  Info,
} from 'lucide-react';
import {
  NesoSpendCategory,
  NesoSpendResponse,
  NesoSpendTransaction,
  RaffleHistoryEvent,
} from '../types';
import { fetchNesoSpend } from '../services/msuApi';

interface NesoSpendViewProps {
  walletAddress: string;
  raffleEvents?: RaffleHistoryEvent[];
  hasScannedRaffle?: boolean;
  isScanningRaffle?: boolean;
  onRequestRaffleScan?: () => void;
}

type DatePreset = '7d' | '30d' | '90d' | 'month' | 'all' | 'custom';
type CategoryFilter = 'all' | 'MARKETPLACE_BUY' | 'ENHANCEMENT' | 'MARKETPLACE_FEE';

function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPresetRange(preset: Exclude<DatePreset, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const to = toLocalDateInputValue(now);
  if (preset === 'all') {
    return { from: '', to: '' };
  }
  if (preset === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toLocalDateInputValue(startOfMonth), to };
  }
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from: toLocalDateInputValue(start), to };
}

function formatNeso(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Math.round(val).toLocaleString('en-US');
}

function formatCompactNeso(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '0';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return Math.round(val).toLocaleString('en-US');
}

function formatNxpc(val: number, maxDecimals = 2): string {
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function shortenAddress(addr?: string): string {
  if (!addr) return '—';
  if (addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export const NesoSpendView: React.FC<NesoSpendViewProps> = ({
  walletAddress,
  raffleEvents = [],
  hasScannedRaffle = false,
  isScanningRaffle = false,
  onRequestRaffleScan,
}) => {
  const initialRange = useMemo(() => getPresetRange('30d'), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [startDate, setStartDate] = useState<string>(initialRange.from);
  const [endDate, setEndDate] = useState<string>(initialRange.to);

  const [includeSellerFee, setIncludeSellerFee] = useState<boolean>(false);

  const [spendData, setSpendData] = useState<NesoSpendResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Table Filters
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const loadSpend = useCallback(
    async (fromVal: string, toVal: string) => {
      const clean = walletAddress.trim();
      if (!clean) {
        setSpendData(null);
        setErrorMsg(null);
        return;
      }

      setIsLoading(true);
      setErrorMsg(null);
      try {
        const fromIso = fromVal ? new Date(`${fromVal}T00:00:00`).toISOString() : undefined;
        const toIso = toVal ? new Date(`${toVal}T23:59:59.999`).toISOString() : undefined;
        const data = await fetchNesoSpend(clean, fromIso, toIso);
        setSpendData(data);
        setCurrentPage(1);
      } catch (err: any) {
        setErrorMsg(err.message || 'Gagal memuat data NESO spend.');
      } finally {
        setIsLoading(false);
      }
    },
    [walletAddress]
  );

  useEffect(() => {
    if (!walletAddress.trim()) {
      setSpendData(null);
      setErrorMsg(null);
      return;
    }
    loadSpend(startDate, endDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletAddress]);

  const handleSelectPreset = (preset: Exclude<DatePreset, 'custom'>) => {
    const range = getPresetRange(preset);
    setDatePreset(preset);
    setStartDate(range.from);
    setEndDate(range.to);
    if (walletAddress.trim()) {
      loadSpend(range.from, range.to);
    }
  };

  const handleApplyDateRange = (e: React.FormEvent) => {
    e.preventDefault();
    loadSpend(startDate, endDate);
  };

  const summary = spendData?.summary;
  const minted = spendData?.minted;

  // Check if selected date range fits inside MSU OpenAPI's 30-day raffle history retention
  const farmingMintInfo = useMemo(() => {
    if (!minted) return null;
    const nowMs = Date.now();
    const thirtyOneDaysAgoMs = nowMs - 31 * 24 * 60 * 60 * 1000;
    const fromMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const toMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;

    const isWithin30Days = fromMs !== null && fromMs >= thirtyOneDaysAgoMs;
    let bossClaimedNeso = 0;
    let bossUnclaimedNeso = 0;
    let bossClaimedCount = 0;

    if (isWithin30Days && hasScannedRaffle) {
      for (const evt of raffleEvents) {
        if (!(evt.layerInfo?.layerType || '').includes('BOSS')) continue;
        const tMs = new Date(evt.raffledAt || 0).getTime();
        if (fromMs !== null && tMs < fromMs) continue;
        if (toMs !== null && tMs > toMs) continue;
        const st = (evt.state || '').toUpperCase();
        const isClaimed = st.includes('CLAIMED');
        let evtClaimed = 0;
        for (const p of evt.prizes || []) {
          const itemId = p.rewardKey?.itemId || 0;
          const itemName = (p.itemName || '').toLowerCase();
          if (itemId !== 1 && itemName !== 'neso') continue;
          const winVal = parseFloat(p.winCount?.value || '0');
          const recVal = parseFloat(p.receivedCount?.value || '0');
          if (winVal <= 0 && recVal <= 0) continue;
          if (isClaimed) {
            const amt = recVal > 0 ? recVal : winVal;
            bossClaimedNeso += amt;
            evtClaimed += amt;
          } else {
            bossUnclaimedNeso += winVal;
          }
        }
        if (evtClaimed > 0) bossClaimedCount++;
      }
    }

    const farmingNeso = Math.max(0, minted.periodNeso - bossClaimedNeso);
    const exceedsMinted = bossClaimedNeso > minted.periodNeso;

    return {
      isWithin30Days,
      bossClaimedNeso,
      bossUnclaimedNeso,
      bossClaimedCount,
      farmingNeso,
      exceedsMinted,
    };
  }, [minted, startDate, endDate, raffleEvents, hasScannedRaffle]);

  const activeTotalSpend = useMemo(() => {
    if (!summary) return 0;
    return includeSellerFee ? summary.totalSpendWithFeeNeso : summary.totalSpendNeso;
  }, [summary, includeSellerFee]);

  const shareStats = useMemo(() => {
    if (!summary) {
      return { mktPct: 0, enhPct: 0, feePct: 0, base: 0 };
    }
    const mkt = summary.marketplaceBuyNeso;
    const enh = summary.enhancementNeso;
    const fee = includeSellerFee ? summary.marketplaceFeeNeso : 0;
    const base = mkt + enh + fee;
    if (base <= 0) {
      return { mktPct: 0, enhPct: 0, feePct: 0, base: 0 };
    }
    return {
      mktPct: (mkt / base) * 100,
      enhPct: (enh / base) * 100,
      feePct: (fee / base) * 100,
      base,
    };
  }, [summary, includeSellerFee]);

  const filteredTransactions = useMemo(() => {
    const list = spendData?.transactions || [];
    return list.filter((tx) => {
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchHash = tx.hash.toLowerCase().includes(q);
        const matchAddr = tx.counterparty.toLowerCase().includes(q);
        const matchLabel = tx.activityLabel.toLowerCase().includes(q);
        if (!matchHash && !matchAddr && !matchLabel) return false;
      }
      return true;
    });
  }, [spendData, categoryFilter, searchQuery]);

  const totalPages = Math.ceil(filteredTransactions.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTxs = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, safeCurrentPage, pageSize]);

  const recentDaily = useMemo(() => {
    const list = spendData?.dailyBreakdown || [];
    return list.slice(-30);
  }, [spendData]);

  const maxDailyNeso = useMemo(() => {
    return recentDaily.reduce((max, d) => {
      const val = includeSellerFee ? d.totalNeso + d.feeNeso : d.totalNeso;
      return val > max ? val : max;
    }, 0);
  }, [recentDaily, includeSellerFee]);

  const handleCopyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) return;
    const headers = [
      'Waktu (ISO)',
      'Kategori',
      'Aktivitas',
      'Jumlah NESO',
      'Setara NXPC',
      'Fee Termasuk (NESO)',
      'Lawan / Kontrak',
      'Tx Hash',
    ];
    const rows = filteredTransactions.map((tx: NesoSpendTransaction) =>
      [
        `"${tx.isoTime}"`,
        `"${tx.category}"`,
        `"${tx.activityLabel}"`,
        Math.round(tx.amountNeso),
        Number(tx.amountNxpcEq.toFixed(4)),
        Math.round(tx.feeNeso),
        `"${tx.counterparty}"`,
        `"${tx.hash}"`,
      ].join(',')
    );
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `neso_spend_${walletAddress.slice(0, 8)}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const renderCategoryCell = (category: NesoSpendCategory) => {
    if (category === 'MARKETPLACE_BUY') {
      return (
        <span className="inline-flex items-center gap-1.5 font-medium text-sky-400">
          <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
          <span>Marketplace</span>
        </span>
      );
    }
    if (category === 'ENHANCEMENT') {
      return (
        <span className="inline-flex items-center gap-1.5 font-medium text-purple-400">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>Enhancement</span>
        </span>
      );
    }
    if (category === 'MARKETPLACE_FEE') {
      return (
        <span className="inline-flex items-center gap-1.5 font-medium text-amber-400">
          <Percent className="h-3.5 w-3.5 shrink-0" />
          <span>Fee Jual 5%</span>
        </span>
      );
    }
    return <span className="text-slate-400">Lainnya</span>;
  };

  if (!walletAddress.trim()) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 p-12 text-center">
        <Wallet className="mx-auto h-10 w-10 text-slate-600 mb-3" />
        <h3 className="text-base font-semibold text-slate-300">Belum Ada Wallet</h3>
        <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
          Masukkan alamat wallet di atas dan klik &ldquo;Gunakan Wallet&rdquo; untuk mengecek total NESO yang dibelanjakan di Marketplace dan Enhancement.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Date Range Picker */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              NESO Spend (Marketplace &amp; Enhancement)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hitung pengeluaran NESO on-chain di Henesys L1 untuk pembelian Marketplace (NFT &amp; Item) serta Enhancement (StarForce / Potential) pada periode waktu pilihan Anda. Swap NESO → NXPC dan transfer antar wallet dikecualikan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg self-start">
            {[
              { id: '7d', label: '7 Hari' },
              { id: '30d', label: '30 Hari' },
              { id: '90d', label: '90 Hari' },
              { id: 'month', label: 'Bulan Ini' },
              { id: 'all', label: 'Semua Waktu' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPreset(item.id as Exclude<DatePreset, 'custom'>)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  datePreset === item.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleApplyDateRange}
          className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 pt-3 border-t border-slate-800/80"
        >
          <div className="flex-1 min-w-[160px]">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Dari Tanggal
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2 pl-9 pr-3 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none [color-scheme:dark]"
              />
            </div>
          </div>

          <div className="flex-1 min-w-[160px]">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Sampai Tanggal
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2 pl-9 pr-3 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none [color-scheme:dark]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading || !walletAddress.trim()}
            className="flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Memuat Data...' : 'Cek NESO Spend'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            {spendData?.meta?.totalRawTokenTxs !== undefined && (
              <span className="font-mono tabular-nums">
                {spendData.meta.totalRawTokenTxs.toLocaleString()} log transfer NESO dipindai
              </span>
            )}
            {spendData?.meta?.truncated && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">
                  Dibatasi 15.000 transfer terbaru — perkecil rentang tanggal untuk histori lebih lama
                </span>
              </>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSellerFee}
              onChange={(e) => setIncludeSellerFee(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500 focus:ring-offset-0"
            />
            <span>Sertakan Fee Penjualan Marketplace (5%) dalam Total Spend</span>
          </label>
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">
              {includeSellerFee ? 'Total Spend (+ Fee 5%)' : 'Total NESO Spend'}
            </span>
            <Coins className="h-4 w-4 text-amber-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-300 tracking-tight">
            {formatNeso(activeTotalSpend)} NESO
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            ≈ {formatNxpc(activeTotalSpend / 100_000)} NXPC ·{' '}
            {(
              (summary?.marketplaceBuyCount || 0) +
              (summary?.enhancementCount || 0) +
              (includeSellerFee ? summary?.marketplaceFeeCount || 0 : 0)
            ).toLocaleString()}{' '}
            tx
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Marketplace (Pembelian)</span>
            <ShoppingBag className="h-4 w-4 text-sky-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-sky-300 tracking-tight">
            {formatNeso(summary?.marketplaceBuyNeso || 0)} NESO
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {(summary?.marketplaceBuyCount || 0).toLocaleString()} tx · NFT{' '}
            {formatCompactNeso(summary?.marketplaceBuyNftNeso || 0)} · Item{' '}
            {formatCompactNeso(summary?.marketplaceBuyFtNeso || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Enhancement</span>
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-purple-300 tracking-tight">
            {formatNeso(summary?.enhancementNeso || 0)} NESO
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {(summary?.enhancementCount || 0).toLocaleString()} tx · ≈{' '}
            {formatNxpc((summary?.enhancementNeso || 0) / 100_000)} NXPC
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Fee Penjualan (5%)</span>
            <Percent className="h-4 w-4 text-rose-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-300 tracking-tight">
            {formatNeso(summary?.marketplaceFeeNeso || 0)} NESO
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums truncate">
            {(summary?.marketplaceFeeCount || 0).toLocaleString()} jual · Omzet{' '}
            {formatCompactNeso(summary?.marketplaceSalesGrossNeso || 0)} NESO
          </div>
        </div>
      </div>

      {/* NESO Minted (All-Time & Farming Non-Raffle Boss) */}
      {minted && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Pickaxe className="h-4 w-4 text-emerald-400 shrink-0" />
              <h3 className="text-sm font-semibold text-white">
                NESO Minted (All-Time &amp; Farming Non-Raffle Boss)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              Distributor: {shortenAddress(minted.distributorAddress)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs font-medium text-slate-400">
                Total NESO Minted (Seluruh Waktu)
              </div>
              <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-emerald-300 tracking-tight">
                {formatNeso(minted.allTimeNeso)} NESO
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
                ≈ {formatNxpc(minted.allTimeNxpcEq)} NXPC · {minted.allTimeCount.toLocaleString()} tx
                {minted.firstMintAt && (
                  <>
                    {' '}
                    · sejak{' '}
                    {new Date(minted.firstMintAt).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </>
                )}
              </div>
              {minted.allTimeTruncated && (
                <div className="mt-1 text-[10px] text-amber-400">
                  Mencapai batas 15.000 transfer terbaru
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs font-medium text-slate-400">
                NESO Minted (Periode Aktif)
              </div>
              <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-teal-300 tracking-tight">
                {formatNeso(minted.periodNeso)} NESO
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
                ≈ {formatNxpc(minted.periodNxpcEq)} NXPC · {minted.periodCount.toLocaleString()} tx
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                Termasuk Farming + claim Raffle Boss (tidak termasuk swap NXPC &amp; jual Marketplace)
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs font-medium text-slate-400">
                NESO Minted Farming (Non-Raffle Boss)
              </div>
              {farmingMintInfo && !farmingMintInfo.isWithin30Days ? (
                <div className="mt-1.5 space-y-1">
                  <div className="text-sm font-semibold text-slate-300">
                    Tersedia maks. 30 hari
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Pilih preset <span className="text-slate-300">7 Hari</span> atau{' '}
                    <span className="text-slate-300">30 Hari</span> untuk memisahkan Raffle Boss.
                  </p>
                </div>
              ) : !hasScannedRaffle ? (
                <div className="mt-1.5 space-y-2">
                  <div className="text-xs text-slate-400">
                    Perlu data raffle 30 hari untuk mengurangi claim Raffle Boss.
                  </div>
                  {onRequestRaffleScan && (
                    <button
                      type="button"
                      onClick={onRequestRaffleScan}
                      disabled={isScanningRaffle}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw className={`h-3 w-3 ${isScanningRaffle ? 'animate-spin' : ''}`} />
                      <span>{isScanningRaffle ? 'Memindai Raffle...' : 'Scan Raffle 30 Hari'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-lime-300 tracking-tight">
                    {formatNeso(farmingMintInfo?.farmingNeso || 0)} NESO
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
                    Raffle Boss claimed: -{formatNeso(farmingMintInfo?.bossClaimedNeso || 0)} NESO
                    {farmingMintInfo && farmingMintInfo.bossUnclaimedNeso > 0 && (
                      <span className="text-slate-500">
                        {' '}
                        (belum claim: {formatCompactNeso(farmingMintInfo.bossUnclaimedNeso)})
                      </span>
                    )}
                  </div>
                  {farmingMintInfo?.exceedsMinted && (
                    <div className="mt-1 text-[10px] text-amber-400">
                      Claim raffle periode ini mungkin di-mint di luar rentang tanggal terpilih.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-500 pt-1">
            <Info className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Total Minted (seluruh waktu) dihitung akurat dari transfer masuk on-chain kontrak distributor{' '}
              <span className="font-mono text-slate-400">0xb7bfc7ae</span> (kecuali swap NXPC→NESO, penjualan Marketplace, dan transfer wallet). Karena event log on-chain tidak membedakan asal Raffle Boss vs Farming dan MSU OpenAPI hanya menyimpan histori raffle 30 hari, pemisahan{' '}
              <span className="text-slate-300">Minted Farming</span> dihitung dari{' '}
              <span className="font-mono text-slate-400">Minted Periode − Raffle Boss Claimed</span> pada rentang ≤30 hari.
            </span>
          </div>
        </div>
      )}

      {/* Proportion Bar + Daily Trend */}
      {summary && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Proporsi Pengeluaran NESO</h3>
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                Marketplace {shareStats.mktPct.toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-purple-400" />
                Enhancement {shareStats.enhPct.toFixed(1)}%
              </span>
              {includeSellerFee && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
                  Fee 5% {shareStats.feePct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800 flex">
            {shareStats.mktPct > 0 && (
              <div
                className="h-full bg-sky-400 transition-all duration-300"
                style={{ width: `${shareStats.mktPct}%` }}
                title={`Marketplace: ${formatNeso(summary.marketplaceBuyNeso)} NESO (${shareStats.mktPct.toFixed(1)}%)`}
              />
            )}
            {shareStats.enhPct > 0 && (
              <div
                className="h-full bg-purple-400 transition-all duration-300"
                style={{ width: `${shareStats.enhPct}%` }}
                title={`Enhancement: ${formatNeso(summary.enhancementNeso)} NESO (${shareStats.enhPct.toFixed(1)}%)`}
              />
            )}
            {includeSellerFee && shareStats.feePct > 0 && (
              <div
                className="h-full bg-rose-400 transition-all duration-300"
                style={{ width: `${shareStats.feePct}%` }}
                title={`Fee Penjualan 5%: ${formatNeso(summary.marketplaceFeeNeso)} NESO (${shareStats.feePct.toFixed(1)}%)`}
              />
            )}
          </div>

          {/* Compact Daily Stacked Bars (up to last 30 active days in period) */}
          {recentDaily.length > 1 && maxDailyNeso > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Aktivitas Harian ({recentDaily.length} hari aktif terakhir di periode)</span>
                <span className="font-mono tabular-nums">
                  Puncak: {formatCompactNeso(maxDailyNeso)} NESO/hari
                </span>
              </div>
              <div className="h-24 flex items-end gap-1 pt-2">
                {recentDaily.map((d) => {
                  const total = includeSellerFee ? d.totalNeso + d.feeNeso : d.totalNeso;
                  const heightPct = total > 0 ? Math.max(4, (total / maxDailyNeso) * 100) : 0;
                  const mktH = total > 0 ? (d.marketplaceNeso / total) * 100 : 0;
                  const enhH = total > 0 ? (d.enhancementNeso / total) * 100 : 0;
                  const feeH = includeSellerFee && total > 0 ? (d.feeNeso / total) * 100 : 0;
                  return (
                    <div
                      key={d.date}
                      className="flex-1 h-full flex flex-col justify-end group min-w-[6px]"
                      title={`${d.date}\nMarketplace: ${formatNeso(d.marketplaceNeso)} NESO\nEnhancement: ${formatNeso(d.enhancementNeso)} NESO${
                        includeSellerFee ? `\nFee 5%: ${formatNeso(d.feeNeso)} NESO` : ''
                      }`}
                    >
                      <div
                        className="w-full rounded-t-sm overflow-hidden flex flex-col justify-end opacity-85 group-hover:opacity-100 transition-opacity"
                        style={{ height: `${heightPct}%` }}
                      >
                        {feeH > 0 && (
                          <div className="w-full bg-rose-400" style={{ height: `${feeH}%` }} />
                        )}
                        {enhH > 0 && (
                          <div className="w-full bg-purple-400" style={{ height: `${enhH}%` }} />
                        )}
                        {mktH > 0 && (
                          <div className="w-full bg-sky-400" style={{ height: `${mktH}%` }} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                <span>{recentDaily[0]?.date}</span>
                <span>{recentDaily[recentDaily.length - 1]?.date}</span>
              </div>
            </div>
          )}

          {/* Transparency line for excluded non-spend flows */}
          {(summary.excludedSwapNeso > 0 || summary.excludedTransferNeso > 0) && (
            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-mono tabular-nums">
              <span>Dikecualikan dari spend:</span>
              <span>Swap NESO→NXPC {formatNeso(summary.excludedSwapNeso)} NESO</span>
              <span>·</span>
              <span>Transfer antar wallet {formatNeso(summary.excludedTransferNeso)} NESO</span>
            </div>
          )}
        </div>
      )}

      {/* Transactions Ledger */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari hash, alamat, aktivitas..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg text-xs">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'MARKETPLACE_BUY', label: 'Marketplace' },
                { id: 'ENHANCEMENT', label: 'Enhancement' },
                { id: 'MARKETPLACE_FEE', label: 'Fee Jual 5%' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat.id as CategoryFilter);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTransactions.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor CSV ({filteredTransactions.length})</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-medium">
                <th className="py-3 px-4 whitespace-nowrap">Waktu</th>
                <th className="py-3 px-4 whitespace-nowrap">Kategori</th>
                <th className="py-3 px-4 whitespace-nowrap">Aktivitas</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Jumlah (NESO)</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Setara NXPC</th>
                <th className="py-3 px-4 whitespace-nowrap">Tujuan / Kontrak</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Tx Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">
              {isLoading && !spendData ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Memindai riwayat pengeluaran NESO dari Henesys L1...
                  </td>
                </tr>
              ) : paginatedTxs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    Tidak ada transaksi NESO spend pada rentang tanggal &amp; filter ini.
                  </td>
                </tr>
              ) : (
                paginatedTxs.map((tx, idx) => (
                  <tr key={`${tx.hash}-${idx}`} className="hover:bg-slate-800/40 transition-colors h-11">
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-400">
                      {new Date(tx.isoTime).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {renderCategoryCell(tx.category)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium text-slate-200">
                      {tx.activityLabel}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap font-semibold ${
                        tx.category === 'ENHANCEMENT'
                          ? 'text-purple-300'
                          : tx.category === 'MARKETPLACE_FEE'
                            ? 'text-rose-300'
                            : 'text-sky-300'
                      }`}
                    >
                      -{formatNeso(tx.amountNeso)} NESO
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap text-slate-400">
                      {formatNxpc(tx.amountNxpcEq, 4)}
                    </td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-400">
                      {shortenAddress(tx.counterparty)}
                      {tx.recipientCount > 1 && (
                        <span className="ml-1 text-[10px] text-slate-500">
                          (+{tx.recipientCount - 1})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleCopyHash(tx.hash)}
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300 transition-colors"
                        title={`Salin tx hash: ${tx.hash}`}
                      >
                        <span>{shortenAddress(tx.hash)}</span>
                        {copiedHash === tx.hash ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredTransactions.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span>Menampilkan</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded border border-slate-800 bg-slate-950 py-1 px-2 text-slate-200 focus:outline-none"
              >
                <option value={20}>20 baris</option>
                <option value={50}>50 baris</option>
                <option value={100}>100 baris</option>
              </select>
              <span>dari {filteredTransactions.length.toLocaleString()} transaksi</span>
            </div>

            <div className="flex items-center gap-1 font-mono">
              <button
                type="button"
                onClick={() => setCurrentPage(Math.max(1, safeCurrentPage - 1))}
                disabled={safeCurrentPage <= 1}
                className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="px-3 py-1">
                Halaman {safeCurrentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
                disabled={safeCurrentPage >= totalPages}
                className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Selanjutnya
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
