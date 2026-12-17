import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  RefreshCw,
  Wallet,
  Scale,
  TrendingUp,
  CheckCircle2,
  Clock,
  Download,
  Search,
  Copy,
  Check,
  AlertCircle,
  Fuel,
} from 'lucide-react';
import { NxpcFlowResponse, NxpcTransaction } from '../types';
import { fetchNxpcFlow } from '../services/msuApi';

interface NxpcRoiViewProps {
  walletAddress: string;
}

type DatePreset = '7d' | '30d' | '90d' | 'month' | 'all' | 'custom';
type RecoveryMode = 'out_plus_balance' | 'total_out' | 'total_in';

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

function formatNxpc(val: number, maxDecimals = 4): string {
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function formatIdr(val: number): string {
  if (!Number.isFinite(val)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

function shortenAddress(addr?: string): string {
  if (!addr) return '—';
  if (addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export const NxpcRoiView: React.FC<NxpcRoiViewProps> = ({ walletAddress }) => {
  const initialRange = useMemo(() => getPresetRange('30d'), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [startDate, setStartDate] = useState<string>(initialRange.from);
  const [endDate, setEndDate] = useState<string>(initialRange.to);

  const [flowData, setFlowData] = useState<NxpcFlowResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Break-even (Balik Modal) Calculator State
  const [capitalInput, setCapitalInput] = useState<string>('');
  const [nxpcIdrPriceInput, setNxpcIdrPriceInput] = useState<string>(() => {
    try {
      return localStorage.getItem('msu_nxpc_idr_price') || '';
    } catch {
      return '';
    }
  });
  const [recoveryMode, setRecoveryMode] = useState<RecoveryMode>('out_plus_balance');

  // Table Filters
  const [directionFilter, setDirectionFilter] = useState<'all' | 'IN' | 'OUT'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'contract' | 'transfer'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(15);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  // Load saved modal awal per wallet
  useEffect(() => {
    const clean = walletAddress.trim().toLowerCase();
    if (!clean) return;
    try {
      const saved = localStorage.getItem(`msu_roi_capital_${clean}`);
      setCapitalInput(saved || '');
    } catch {
      setCapitalInput('');
    }
  }, [walletAddress]);

  const handleCapitalChange = (val: string) => {
    setCapitalInput(val);
    const clean = walletAddress.trim().toLowerCase();
    if (!clean) return;
    try {
      if (val.trim()) {
        localStorage.setItem(`msu_roi_capital_${clean}`, val);
      } else {
        localStorage.removeItem(`msu_roi_capital_${clean}`);
      }
    } catch {
      // ignore storage error
    }
  };

  const handleIdrPriceChange = (val: string) => {
    setNxpcIdrPriceInput(val);
    try {
      if (val.trim()) {
        localStorage.setItem('msu_nxpc_idr_price', val);
      } else {
        localStorage.removeItem('msu_nxpc_idr_price');
      }
    } catch {
      // ignore storage error
    }
  };

  const loadFlow = useCallback(
    async (fromVal: string, toVal: string) => {
      const clean = walletAddress.trim();
      if (!clean) return;

      setIsLoading(true);
      setErrorMsg(null);
      try {
        const fromIso = fromVal ? new Date(`${fromVal}T00:00:00`).toISOString() : undefined;
        const toIso = toVal ? new Date(`${toVal}T23:59:59.999`).toISOString() : undefined;
        const data = await fetchNxpcFlow(clean, fromIso, toIso);
        setFlowData(data);
        setCurrentPage(1);
      } catch (err: any) {
        setErrorMsg(err.message || 'Gagal memuat riwayat IN/OUT NXPC.');
      } finally {
        setIsLoading(false);
      }
    },
    [walletAddress]
  );

  // Auto fetch on mount & wallet change
  useEffect(() => {
    loadFlow(startDate, endDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletAddress]);

  const handleSelectPreset = (preset: Exclude<DatePreset, 'custom'>) => {
    const range = getPresetRange(preset);
    setDatePreset(preset);
    setStartDate(range.from);
    setEndDate(range.to);
    loadFlow(range.from, range.to);
  };

  const handleApplyDateRange = (e: React.FormEvent) => {
    e.preventDefault();
    loadFlow(startDate, endDate);
  };

  const summary = flowData?.summary;
  const balances = flowData?.balances;

  // Compute Balik Modal (ROI) Metrics
  const roiMetrics = useMemo(() => {
    const capital = parseFloat(capitalInput) || 0;
    const idrPrice = parseFloat(nxpcIdrPriceInput) || 0;

    const totalIn = summary?.totalIn || 0;
    const totalOut = summary?.totalOut || 0;
    const liquidBalance = balances?.totalLiquidNxpc || 0;

    let recovered = 0;
    let recoveryLabel = '';
    if (recoveryMode === 'out_plus_balance') {
      recovered = totalOut + liquidBalance;
      recoveryLabel = 'NXPC Keluar (OUT) + Saldo Wallet';
    } else if (recoveryMode === 'total_out') {
      recovered = totalOut;
      recoveryLabel = 'Total NXPC Keluar (OUT)';
    } else {
      recovered = totalIn;
      recoveryLabel = 'Total NXPC Masuk (IN)';
    }

    const diff = recovered - capital;
    const progressPercent = capital > 0 ? (recovered / capital) * 100 : 0;
    const isBreakEven = capital > 0 && recovered >= capital;

    return {
      capital,
      idrPrice,
      recovered,
      recoveryLabel,
      diff,
      progressPercent,
      isBreakEven,
    };
  }, [capitalInput, nxpcIdrPriceInput, recoveryMode, summary, balances]);

  // Filter Transactions
  const filteredTransactions = useMemo(() => {
    const list = flowData?.transactions || [];
    return list.filter((tx) => {
      if (directionFilter !== 'all' && tx.direction !== directionFilter) {
        return false;
      }
      if (typeFilter === 'contract' && !tx.category.startsWith('CONTRACT_')) {
        return false;
      }
      if (typeFilter === 'transfer' && !tx.category.startsWith('TRANSFER_')) {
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
  }, [flowData, directionFilter, typeFilter, searchQuery]);

  const totalPages = Math.ceil(filteredTransactions.length / pageSize) || 1;
  const paginatedTxs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, currentPage, pageSize]);

  const handleCopyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  const handleExportCsv = () => {
    if (filteredTransactions.length === 0) return;
    const headers = [
      'Waktu (ISO)',
      'Arah',
      'Aktivitas',
      'Jumlah NXPC',
      'Gas Fee NXPC',
      'From',
      'To',
      'Tx Hash',
    ];
    const rows = filteredTransactions.map((tx: NxpcTransaction) =>
      [
        `"${tx.isoTime}"`,
        `"${tx.direction}"`,
        `"${tx.activityLabel}"`,
        tx.amountNxpc,
        tx.gasFeeNxpc,
        `"${tx.from}"`,
        `"${tx.to}"`,
        `"${tx.hash}"`,
      ].join(',')
    );
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `nxpc_in_out_${walletAddress.slice(0, 8)}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Section Header & Date Filter Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Balik Modal &amp; Arus NXPC (IN / OUT)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Cek mutasi NXPC masuk dan keluar (Contract IN/OUT &amp; Transfer) di Henesys L1 pada rentang tanggal pilihan Anda. Swap NXPC ↔ NESO dikecualikan agar tidak dihitung sebagai IN/OUT.
            </p>
          </div>

          {/* Quick Date Presets */}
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

        {/* Custom Date Pickers */}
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
            <span>{isLoading ? 'Memuat Data...' : 'Cek In & Out NXPC'}</span>
          </button>
        </form>

        {flowData?.meta?.earliestTxAt && (
          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
            <span>
              Riwayat wallet tersedia sejak{' '}
              <span className="font-mono text-slate-300">
                {new Date(flowData.meta.earliestTxAt).toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {flowData.meta.totalRawNormalTxs} tx normal · {flowData.meta.totalRawInternalTxs} tx internal dipindai
            </span>
          </div>
        )}
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* 4 Summary KPI Cards for Selected Date Range */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">NXPC Masuk (IN)</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 tracking-tight">
            +{formatNxpc(summary?.totalIn || 0)} NXPC
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {summary?.inCount || 0} tx · Contract IN {formatNxpc(summary?.contractIn || 0)} · Transfer {formatNxpc(summary?.transferIn || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">NXPC Keluar (OUT)</span>
            <ArrowUpRight className="h-4 w-4 text-rose-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-400 tracking-tight">
            -{formatNxpc(summary?.totalOut || 0)} NXPC
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {summary?.outCount || 0} tx · Contract OUT {formatNxpc(summary?.contractOut || 0)} · Transfer {formatNxpc(summary?.transferOut || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Selisih Arus (IN − OUT)</span>
            <Scale className="h-4 w-4 text-sky-400 shrink-0" />
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums tracking-tight ${
              (summary?.netFlow || 0) >= 0 ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {(summary?.netFlow || 0) >= 0 ? '+' : ''}
            {formatNxpc(summary?.netFlow || 0)} NXPC
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-slate-400 tabular-nums">
            <Fuel className="h-3 w-3 text-slate-500 shrink-0" />
            <span>Gas fee periode: {formatNxpc(summary?.totalGasOut || 0)} NXPC</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Saldo Wallet Saat Ini</span>
            <Wallet className="h-4 w-4 text-amber-400 shrink-0" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-300 tracking-tight">
            {formatNxpc(balances?.totalLiquidNxpc || 0)} NXPC
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums truncate">
            {formatNxpc(balances?.nxpcBalance || 0)} NXPC · {Math.round(balances?.totalNeso || 0).toLocaleString()} NESO
          </div>
        </div>
      </div>

      {/* Break-Even (Balik Modal) Calculator Panel */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">Kalkulator Balik Modal</h3>
          </div>
          <span className="text-xs text-slate-400">
            Rasio resmi: 100,000 NESO = 1 NXPC
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
          {/* Left Column: Inputs */}
          <div className="lg:col-span-6 p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Modal Awal (NXPC)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={capitalInput}
                onChange={(e) => handleCapitalChange(e.target.value)}
                placeholder="Contoh: 500"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2 px-3 font-mono text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
              {/* Quick-fill helpers from real IN/OUT metrics */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCapitalChange(String(Number((summary?.totalIn || 0).toFixed(4))))}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700 hover:text-white transition-colors font-mono tabular-nums"
                >
                  Pakai Total IN ({formatNxpc(summary?.totalIn || 0)})
                </button>
                <button
                  type="button"
                  onClick={() => handleCapitalChange(String(Number((summary?.contractIn || 0).toFixed(4))))}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700 hover:text-white transition-colors font-mono tabular-nums"
                >
                  Pakai Contract IN ({formatNxpc(summary?.contractIn || 0)})
                </button>
                <button
                  type="button"
                  onClick={() => handleCapitalChange(String(Number((summary?.totalOut || 0).toFixed(4))))}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700 hover:text-white transition-colors font-mono tabular-nums"
                >
                  Pakai Total OUT ({formatNxpc(summary?.totalOut || 0)})
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Metode Hitung Pengembalian
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'out_plus_balance', label: 'OUT + Saldo Wallet' },
                  { id: 'total_out', label: 'Total NXPC Keluar (OUT)' },
                  { id: 'total_in', label: 'Total NXPC Masuk (IN)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecoveryMode(opt.id as RecoveryMode)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      recoveryMode === opt.id
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Estimasi Harga 1 NXPC dalam IDR (Opsional)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={nxpcIdrPriceInput}
                onChange={(e) => handleIdrPriceChange(e.target.value)}
                placeholder="Contoh: 15000 (biarkan kosong jika hanya hitung NXPC)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2 px-3 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Right Column: Results & Progress */}
          <div className="lg:col-span-6 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">
                  Status Balik Modal ({roiMetrics.recoveryLabel})
                </span>
                {roiMetrics.capital <= 0 ? (
                  <span className="text-xs font-medium text-slate-400">
                    Isi Modal Awal
                  </span>
                ) : roiMetrics.isBreakEven ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Sudah Balik Modal</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                    <Clock className="h-4 w-4" />
                    <span>Belum Balik Modal</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] text-slate-400">Modal Awal</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                    {formatNxpc(roiMetrics.capital)} NXPC
                  </div>
                  {roiMetrics.idrPrice > 0 && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {formatIdr(roiMetrics.capital * roiMetrics.idrPrice)}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px] text-slate-400">Nilai Terkumpul</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-sky-300 mt-0.5">
                    {formatNxpc(roiMetrics.recovered)} NXPC
                  </div>
                  {roiMetrics.idrPrice > 0 && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {formatIdr(roiMetrics.recovered * roiMetrics.idrPrice)}
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-400">Progres BEP</span>
                  <span
                    className={
                      roiMetrics.isBreakEven ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'
                    }
                  >
                    {roiMetrics.capital > 0 ? `${roiMetrics.progressPercent.toFixed(1)}%` : '0%'}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-300 ${
                      roiMetrics.isBreakEven
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, roiMetrics.progressPercent))}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Net Break-Even Callout */}
            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                {roiMetrics.capital <= 0
                  ? 'Masukkan modal awal untuk menghitung profit atau sisa kekurangan.'
                  : roiMetrics.diff >= 0
                    ? 'Keuntungan Bersih (Profit):'
                    : 'Sisa Kekurangan Menuju BEP:'}
              </span>
              {roiMetrics.capital > 0 && (
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-sm font-bold ${
                      roiMetrics.diff >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {roiMetrics.diff >= 0 ? '+' : ''}
                    {formatNxpc(roiMetrics.diff)} NXPC
                  </div>
                  {roiMetrics.idrPrice > 0 && (
                    <div className="text-[11px] text-slate-400">
                      {roiMetrics.diff >= 0 ? '+' : ''}
                      {formatIdr(roiMetrics.diff * roiMetrics.idrPrice)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* NXPC IN/OUT Transactions Ledger */}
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

            <div className="flex items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg text-xs">
              {[
                { id: 'all', label: 'Semua Arah' },
                { id: 'IN', label: 'Masuk (IN)' },
                { id: 'OUT', label: 'Keluar (OUT)' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setDirectionFilter(d.id as any);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    directionFilter === d.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg text-xs">
              {[
                { id: 'all', label: 'Semua Jenis' },
                { id: 'contract', label: 'Contract (IN / OUT)' },
                { id: 'transfer', label: 'Transfer Biasa' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t.id as any);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === t.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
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
                <th className="py-3 px-4 whitespace-nowrap">Arah</th>
                <th className="py-3 px-4 whitespace-nowrap">Aktivitas</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Jumlah (NXPC)</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Gas Fee</th>
                <th className="py-3 px-4 whitespace-nowrap">Lawan / Kontrak</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Tx Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">
              {isLoading && !flowData ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Mengambil data transaksi NXPC dari Henesys L1...
                  </td>
                </tr>
              ) : paginatedTxs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    Tidak ada transaksi NXPC IN/OUT pada rentang tanggal ini.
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
                    <td className="py-2.5 px-4 whitespace-nowrap font-semibold">
                      {tx.direction === 'IN' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                          <span>IN</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          <span>OUT</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium text-slate-200">
                      {tx.activityLabel}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap font-semibold ${
                        tx.direction === 'IN' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {tx.direction === 'IN' ? '+' : '-'}
                      {formatNxpc(tx.amountNxpc, 6)} NXPC
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap text-slate-400">
                      {tx.gasFeeNxpc > 0 ? `${formatNxpc(tx.gasFeeNxpc, 6)}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-400">
                      {shortenAddress(tx.counterparty)}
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
                <option value={15}>15 baris</option>
                <option value={25}>25 baris</option>
                <option value={50}>50 baris</option>
              </select>
              <span>dari {filteredTransactions.length.toLocaleString()} transaksi</span>
            </div>

            <div className="flex items-center gap-1 font-mono">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="px-3 py-1">
                Halaman {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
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
