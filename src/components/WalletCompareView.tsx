import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Play,
  Square,
  Trash2,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  BarChart3,
  Scale,
  Layers,
  Info,
  SlidersHorizontal,
  Copy,
  Check,
} from 'lucide-react';
import {
  NesoMintTransaction,
  NesoSpendTransaction,
  RaffleHistoryEvent,
  RewardSummary,
} from '../types';
import {
  fetchAllCharacters,
  runBatchScan,
  fetchNesoSpend,
} from '../services/msuApi';
import { computeRewardSummary } from '../utils/rewards';
import { analyzeCorrelation, computeMedian } from '../utils/statistics';

type CompareWeekFilter = 'all' | 'this_week' | 'last_week' | '2_weeks_ago' | '3_weeks_ago';
type SpendMetricKey = 'total' | 'enhancement' | 'marketplace';
type OutcomeMetricKey = 'winRate' | 'nesoPerEntry';
type SortField =
  | 'label'
  | 'charCount'
  | 'activeCharCount'
  | 'totalCp'
  | 'avgCp'
  | 'liquidNxpc'
  | 'bossEntries'
  | 'entries'
  | 'wins'
  | 'winRate'
  | 'totalRewardNesoPc'
  | 'nesoWon'
  | 'powerCrystalWon'
  | 'nesoPerEntry'
  | 'totalSpend'
  | 'marketplaceSpend'
  | 'enhancementSpend'
  | 'allTimeMintedNeso'
  | 'farmingMintedNeso';

interface WalletInputEntry {
  address: string;
  label?: string;
}

interface ScannedWalletRecord {
  address: string;
  label?: string;
  status: 'pending' | 'scanning' | 'done' | 'error';
  error?: string;
  charCount: number;
  totalCp: number;
  avgCp: number;
  maxCp: number;
  avgLevel: number;
  nxpcBalance: number;
  nesoBalance: number;
  liquidNxpc: number;
  allTimeMintedNeso: number;
  allTimeMintedCount: number;
  allTimeMintTruncated: boolean;
  events: RaffleHistoryEvent[];
  spendTxs: NesoSpendTransaction[];
  mintTxs: NesoMintTransaction[];
  scannedAt?: string;
}

interface ComputedWalletRow {
  address: string;
  label: string;
  status: ScannedWalletRecord['status'];
  error?: string;
  charCount: number;
  activeCharCount: number;
  totalCp: number;
  avgCp: number;
  maxCp: number;
  avgLevel: number;
  nxpcBalance: number;
  nesoBalance: number;
  liquidNxpc: number;
  bossEntries: number;
  entries: number;
  wins: number;
  losses: number;
  winRate: number;
  rewardSummary: RewardSummary;
  nesoWon: number;
  powerCrystalWon: number;
  totalRewardNesoPc: number;
  nesoPerEntry: number;
  marketplaceSpend: number;
  marketplaceFee: number;
  enhancementSpend: number;
  totalSpend: number;
  allTimeMintedNeso: number;
  allTimeMintedCount: number;
  allTimeMintTruncated: boolean;
  periodMintedNeso: number;
  bossRaffleClaimedNeso: number;
  farmingMintedNeso: number;
  selectedSpend: number;
  selectedOutcome: number;
  isEquivalent: boolean;
  excludeReasons: string[];
}

const STORAGE_WALLET_LIST = 'msu_compare_wallet_list_v1';

function getWeekBounds(filter: CompareWeekFilter) {
  if (filter === 'all') {
    return {
      startMs: null as number | null,
      endMs: null as number | null,
      label: 'Semua (30 Hari)',
      rangeText: '30 hari terakhir',
    };
  }
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date();
  const endOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();

  const meta: Record<Exclude<CompareWeekFilter, 'all'>, { offset: number; label: string }> = {
    this_week: { offset: 0, label: 'Minggu Ini' },
    last_week: { offset: 1, label: 'Minggu Kemarin' },
    '2_weeks_ago': { offset: 2, label: '2 Minggu Kemarin' },
    '3_weeks_ago': { offset: 3, label: '3 Minggu Kemarin' },
  };
  const { offset, label } = meta[filter];
  const endMs = endOfTodayMs - offset * 7 * DAY_MS;
  const startMs = endMs - 7 * DAY_MS;

  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
    });

  return {
    startMs,
    endMs,
    label,
    rangeText: `${fmt(startMs)} – ${fmt(endMs - 1)}`,
  };
}

function parseWalletList(raw: string): { entries: WalletInputEntry[]; invalidLines: string[] } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const entries: WalletInputEntry[] = [];
  const invalidLines: string[] = [];

  for (const line of lines) {
    // Support formats: "0x..." or "0x..., Label" or "Label: 0x..." or "0x... Label"
    const match = line.match(/0x[a-fA-F0-9]{40}/);
    if (!match) {
      invalidLines.push(line);
      continue;
    }
    const addr = match[0];
    const key = addr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rest = line
      .replace(addr, '')
      .replace(/^[\s,;|:\-–]+|[\s,;|:\-–]+$/g, '')
      .trim();

    entries.push({
      address: addr,
      label: rest || undefined,
    });
  }

  return { entries, invalidLines };
}

function shortenAddress(addr: string): string {
  if (addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatNeso(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Math.round(val).toLocaleString('en-US');
}

function formatCompact(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '0';
  if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return Math.round(val).toLocaleString('en-US');
}

export const WalletCompareView: React.FC = () => {
  const [rawInput, setRawInput] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_WALLET_LIST) || '';
    } catch {
      return '';
    }
  });

  const [records, setRecords] = useState<Record<string, ScannedWalletRecord>>({});
  const [walletOrder, setWalletOrder] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [currentScanLabel, setCurrentScanLabel] = useState<string>('');
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [totalToScan, setTotalToScan] = useState<number>(0);
  const [inputWarning, setInputWarning] = useState<string | null>(null);
  const cancelRef = useRef<boolean>(false);

  // Analysis Controls
  const [weekFilter, setWeekFilter] = useState<CompareWeekFilter>('last_week');
  const [layerFilter, setLayerFilter] = useState<string>('all'); // 'all' | 'type:boss' | 'type:field' | 'type:contents' | 'layer:<id>'
  const [spendMetric, setSpendMetric] = useState<SpendMetricKey>('total');
  const [outcomeMetric, setOutcomeMetric] = useState<OutcomeMetricKey>('winRate');
  const [includeSellerFee, setIncludeSellerFee] = useState<boolean>(false);
  const [minEntries, setMinEntries] = useState<number>(1);

  // Equivalence ("Kesetaraan Wallet") Filters
  const [showEquivalenceFilters, setShowEquivalenceFilters] = useState<boolean>(true);
  const [minTotalCpM, setMinTotalCpM] = useState<string>(''); // in millions (e.g. 5 = 5M CP)
  const [maxTotalCpM, setMaxTotalCpM] = useState<string>('');
  const [minBossEntries, setMinBossEntries] = useState<string>('');
  const [maxBossEntries, setMaxBossEntries] = useState<string>('');
  const [minLiquidNxpc, setMinLiquidNxpc] = useState<string>('');
  const [maxLiquidNxpc, setMaxLiquidNxpc] = useState<string>('');

  // Table Sorting
  const [sortField, setSortField] = useState<SortField>('totalSpend');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [hoveredAddr, setHoveredAddr] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);

  const handleCopyAddress = (address: string) => {
    navigator.clipboard.writeText(address);
    setCopiedAddress(address.toLowerCase());
    setTimeout(() => setCopiedAddress(null), 1500);
  };

  useEffect(() => {
    try {
      if (rawInput.trim()) {
        localStorage.setItem(STORAGE_WALLET_LIST, rawInput);
      } else {
        localStorage.removeItem(STORAGE_WALLET_LIST);
      }
    } catch {
      // ignore storage errors
    }
  }, [rawInput]);

  const parsedInput = useMemo(() => parseWalletList(rawInput), [rawInput]);

  const scanSingleWallet = async (entry: WalletInputEntry, fromIso: string, toIso: string) => {
    const key = entry.address.toLowerCase();
    setRecords((prev) => ({
      ...prev,
      [key]: {
        address: entry.address,
        label: entry.label || prev[key]?.label,
        status: 'scanning',
        charCount: prev[key]?.charCount || 0,
        totalCp: prev[key]?.totalCp || 0,
        avgCp: prev[key]?.avgCp || 0,
        maxCp: prev[key]?.maxCp || 0,
        avgLevel: prev[key]?.avgLevel || 0,
        nxpcBalance: prev[key]?.nxpcBalance || 0,
        nesoBalance: prev[key]?.nesoBalance || 0,
        liquidNxpc: prev[key]?.liquidNxpc || 0,
        allTimeMintedNeso: prev[key]?.allTimeMintedNeso || 0,
        allTimeMintedCount: prev[key]?.allTimeMintedCount || 0,
        allTimeMintTruncated: prev[key]?.allTimeMintTruncated || false,
        events: prev[key]?.events || [],
        spendTxs: prev[key]?.spendTxs || [],
        mintTxs: prev[key]?.mintTxs || [],
      },
    }));

    try {
      const [chars, spendRes] = await Promise.all([
        fetchAllCharacters(entry.address),
        fetchNesoSpend(entry.address, fromIso, toIso),
      ]);

      let totalCp = 0;
      let maxCp = 0;
      let totalLevel = 0;
      for (const c of chars) {
        const cp = parseInt(c.data?.combatPower || '0', 10) || 0;
        const lv = Number(c.data?.level || 0) || 0;
        totalCp += cp;
        if (cp > maxCp) maxCp = cp;
        totalLevel += lv;
      }
      const avgCp = chars.length > 0 ? totalCp / chars.length : 0;
      const avgLevel = chars.length > 0 ? totalLevel / chars.length : 0;

      let events: RaffleHistoryEvent[] = [];
      if (chars.length > 0) {
        const batch = await runBatchScan(entry.address, chars, fromIso, toIso);
        events = batch.events || [];
      }

      setRecords((prev) => ({
        ...prev,
        [key]: {
          address: entry.address,
          label: entry.label || prev[key]?.label,
          status: 'done',
          charCount: chars.length,
          totalCp,
          avgCp,
          maxCp,
          avgLevel,
          nxpcBalance: spendRes.balances?.nxpcBalance || 0,
          nesoBalance: spendRes.balances?.totalNeso || 0,
          liquidNxpc: spendRes.balances?.totalLiquidNxpc || 0,
          allTimeMintedNeso: spendRes.minted?.allTimeNeso || 0,
          allTimeMintedCount: spendRes.minted?.allTimeCount || 0,
          allTimeMintTruncated: Boolean(spendRes.minted?.allTimeTruncated),
          events,
          spendTxs: spendRes.transactions || [],
          mintTxs: spendRes.minted?.transactions || [],
          scannedAt: new Date().toISOString(),
        },
      }));
    } catch (err: any) {
      setRecords((prev) => ({
        ...prev,
        [key]: {
          address: entry.address,
          label: entry.label || prev[key]?.label,
          status: 'error',
          error: err.message || 'Gagal memindai wallet',
          charCount: 0,
          totalCp: 0,
          avgCp: 0,
          maxCp: 0,
          avgLevel: 0,
          nxpcBalance: 0,
          nesoBalance: 0,
          liquidNxpc: 0,
          allTimeMintedNeso: 0,
          allTimeMintedCount: 0,
          allTimeMintTruncated: false,
          events: [],
          spendTxs: [],
          mintTxs: [],
        },
      }));
    }
  };

  const handleStartScan = async (onlyPendingOrError = false) => {
    const { entries, invalidLines } = parsedInput;
    if (entries.length === 0) {
      setInputWarning('Masukkan minimal 1 alamat wallet EVM valid (format 0x... 40 karakter hex).');
      return;
    }
    if (invalidLines.length > 0) {
      setInputWarning(
        `${invalidLines.length} baris dilewati karena tidak mengandung alamat 0x valid.`
      );
    } else {
      setInputWarning(null);
    }

    const keys = entries.map((e) => e.address.toLowerCase());
    setWalletOrder(keys);

    // Initialize pending state for new entries
    setRecords((prev) => {
      const next = { ...prev };
      for (const e of entries) {
        const k = e.address.toLowerCase();
        if (!next[k]) {
          next[k] = {
            address: e.address,
            label: e.label,
            status: 'pending',
            charCount: 0,
            totalCp: 0,
            avgCp: 0,
            maxCp: 0,
            avgLevel: 0,
            nxpcBalance: 0,
            nesoBalance: 0,
            liquidNxpc: 0,
            allTimeMintedNeso: 0,
            allTimeMintedCount: 0,
            allTimeMintTruncated: false,
            events: [],
            spendTxs: [],
            mintTxs: [],
          };
        } else if (e.label) {
          next[k] = { ...next[k], label: e.label };
        }
      }
      return next;
    });

    const queue = onlyPendingOrError
      ? entries.filter((e) => {
          const rec = records[e.address.toLowerCase()];
          return !rec || rec.status !== 'done';
        })
      : entries;

    if (queue.length === 0) return;

    cancelRef.current = false;
    setIsRunning(true);
    setCompletedCount(0);
    setTotalToScan(queue.length);

    const now = new Date();
    const fromIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const toIso = now.toISOString();

    for (let i = 0; i < queue.length; i++) {
      if (cancelRef.current) break;
      const entry = queue[i];
      setCurrentScanLabel(entry.label ? `${entry.label} (${shortenAddress(entry.address)})` : shortenAddress(entry.address));
      await scanSingleWallet(entry, fromIso, toIso);
      setCompletedCount(i + 1);
      // Small pacing pause between wallets to stay friendly with MSU OpenAPI rate limits
      if (i + 1 < queue.length && !cancelRef.current) {
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    setIsRunning(false);
    setCurrentScanLabel('');
  };

  const handleRetryOne = async (address: string) => {
    if (isRunning) return;
    const key = address.toLowerCase();
    const rec = records[key];
    setIsRunning(true);
    setTotalToScan(1);
    setCompletedCount(0);
    setCurrentScanLabel(rec?.label || shortenAddress(address));

    const now = new Date();
    const fromIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    await scanSingleWallet({ address, label: rec?.label }, fromIso, now.toISOString());

    setCompletedCount(1);
    setIsRunning(false);
    setCurrentScanLabel('');
  };

  const handleStopScan = () => {
    cancelRef.current = true;
  };

  const handleRemoveWallet = (key: string) => {
    setWalletOrder((prev) => prev.filter((k) => k !== key));
    setRecords((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleClearResults = () => {
    if (isRunning) return;
    setRecords({});
    setWalletOrder([]);
  };

  const handleInsertDemoPair = () => {
    const demoText = [
      '0xC7D259cd57759307D33b2E77f33AC7AE6Fc9dd95, Wallet Demo 1',
      '0x55fdf2C32785314319DeCe80eD52371c4F3c3b91, Wallet Demo 2',
    ].join('\n');
    setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${demoText}` : demoText));
  };

  // Collect all unique layers across scanned wallets for exact boss/layer control
  const availableLayers = useMemo(() => {
    const map = new Map<number, { layerId: number; name: string; count: number }>();
    for (const key of walletOrder) {
      const rec = records[key];
      if (!rec) continue;
      for (const evt of rec.events) {
        const id = evt.layerId;
        const name = evt.layerInfo?.layerName || `Layer #${id}`;
        const existing = map.get(id);
        if (existing) existing.count++;
        else map.set(id, { layerId: id, name, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [records, walletOrder]);

  const weekBounds = useMemo(() => getWeekBounds(weekFilter), [weekFilter]);

  // Compute filtered metrics per wallet (100% instant client-side slicing!)
  const rows = useMemo<ComputedWalletRow[]>(() => {
    const { startMs, endMs } = weekBounds;
    const minCpVal = minTotalCpM.trim() !== '' ? parseFloat(minTotalCpM) * 1_000_000 : null;
    const maxCpVal = maxTotalCpM.trim() !== '' ? parseFloat(maxTotalCpM) * 1_000_000 : null;
    const minBossVal = minBossEntries.trim() !== '' ? parseInt(minBossEntries, 10) : null;
    const maxBossVal = maxBossEntries.trim() !== '' ? parseInt(maxBossEntries, 10) : null;
    const minBalVal = minLiquidNxpc.trim() !== '' ? parseFloat(minLiquidNxpc) : null;
    const maxBalVal = maxLiquidNxpc.trim() !== '' ? parseFloat(maxLiquidNxpc) : null;

    return walletOrder
      .map((key) => records[key])
      .filter((r): r is ScannedWalletRecord => Boolean(r))
      .map((rec) => {
        // Count weekly/boss entries & claimed boss raffle NESO in the selected period
        // (independent of layer dropdown so Farming Minted subtraction stays exact)
        let bossEntries = 0;
        let bossRaffleClaimedNeso = 0;
        for (const evt of rec.events) {
          if (startMs !== null && endMs !== null) {
            const t = new Date(evt.raffledAt || 0).getTime();
            if (t < startMs || t >= endMs) continue;
          }
          if ((evt.layerInfo?.layerType || '').includes('BOSS')) {
            bossEntries++;
            if ((evt.state || '').toUpperCase().includes('CLAIMED')) {
              for (const p of evt.prizes || []) {
                const itemId = p.rewardKey?.itemId || 0;
                const itemName = (p.itemName || '').toLowerCase();
                if (itemId !== 1 && itemName !== 'neso') continue;
                const recVal = parseFloat(p.receivedCount?.value || '0');
                const winVal = parseFloat(p.winCount?.value || '0');
                const amt = recVal > 0 ? recVal : winVal;
                if (amt > 0) bossRaffleClaimedNeso += amt;
              }
            }
          }
        }

        const filteredEvents = rec.events.filter((evt) => {
          if (startMs !== null && endMs !== null) {
            const t = new Date(evt.raffledAt || 0).getTime();
            if (t < startMs || t >= endMs) return false;
          }
          if (layerFilter === 'type:boss') {
            return (evt.layerInfo?.layerType || '').includes('BOSS');
          }
          if (layerFilter === 'type:field') {
            return (evt.layerInfo?.layerType || '').includes('FIELD');
          }
          if (layerFilter === 'type:contents') {
            return (evt.layerInfo?.layerType || '').includes('CONTENTS');
          }
          if (layerFilter.startsWith('layer:')) {
            const targetId = Number(layerFilter.slice(6));
            return evt.layerId === targetId;
          }
          return true;
        });

        const activeChars = new Set<string>();
        let wins = 0;
        let losses = 0;
        for (const evt of filteredEvents) {
          if (evt.characterAssetKey) activeChars.add(evt.characterAssetKey);
          const st = (evt.state || '').toUpperCase();
          const hasWonPrizes = (evt.prizes || []).some(
            (p) => parseFloat(p.winCount?.value || '0') > 0
          );
          if (st.includes('WIN') || st.includes('CLAIM') || hasWonPrizes) {
            wins++;
          } else if (st.includes('LOSE')) {
            losses++;
          }
        }

        const entries = filteredEvents.length;
        const winRate = entries > 0 ? (wins / entries) * 100 : 0;
        const rewardSummary = computeRewardSummary(filteredEvents);
        const nesoWon = rewardSummary.neso;
        const powerCrystalWon = rewardSummary.powerCrystal;
        const totalRewardNesoPc = rewardSummary.totalNesoPc;
        const nesoPerEntry = entries > 0 ? nesoWon / entries : 0;

        let marketplaceSpend = 0;
        let marketplaceFee = 0;
        let enhancementSpend = 0;
        for (const tx of rec.spendTxs) {
          const tMs = tx.timestamp * 1000;
          if (startMs !== null && endMs !== null && (tMs < startMs || tMs >= endMs)) {
            continue;
          }
          if (tx.category === 'MARKETPLACE_BUY') marketplaceSpend += tx.amountNeso;
          else if (tx.category === 'MARKETPLACE_FEE') marketplaceFee += tx.amountNeso;
          else if (tx.category === 'ENHANCEMENT') enhancementSpend += tx.amountNeso;
        }

        const totalSpend =
          marketplaceSpend + enhancementSpend + (includeSellerFee ? marketplaceFee : 0);

        let periodMintedNeso = 0;
        for (const mtx of rec.mintTxs || []) {
          const tMs = mtx.timestamp * 1000;
          if (startMs !== null && endMs !== null && (tMs < startMs || tMs >= endMs)) {
            continue;
          }
          periodMintedNeso += mtx.amountNeso;
        }
        const farmingMintedNeso = Math.max(0, periodMintedNeso - bossRaffleClaimedNeso);

        const selectedSpend =
          spendMetric === 'enhancement'
            ? enhancementSpend
            : spendMetric === 'marketplace'
              ? marketplaceSpend + (includeSellerFee ? marketplaceFee : 0)
              : totalSpend;

        const selectedOutcome = outcomeMetric === 'winRate' ? winRate : nesoPerEntry;

        const excludeReasons: string[] = [];
        if (entries < minEntries) excludeReasons.push(`Tiket < ${minEntries}`);
        if (minCpVal !== null && !Number.isNaN(minCpVal) && rec.totalCp < minCpVal) {
          excludeReasons.push(`CP < ${minTotalCpM}M`);
        }
        if (maxCpVal !== null && !Number.isNaN(maxCpVal) && rec.totalCp > maxCpVal) {
          excludeReasons.push(`CP > ${maxTotalCpM}M`);
        }
        if (minBossVal !== null && !Number.isNaN(minBossVal) && bossEntries < minBossVal) {
          excludeReasons.push(`Boss < ${minBossVal}`);
        }
        if (maxBossVal !== null && !Number.isNaN(maxBossVal) && bossEntries > maxBossVal) {
          excludeReasons.push(`Boss > ${maxBossVal}`);
        }
        if (minBalVal !== null && !Number.isNaN(minBalVal) && rec.liquidNxpc < minBalVal) {
          excludeReasons.push(`Saldo < ${minBalVal} NXPC`);
        }
        if (maxBalVal !== null && !Number.isNaN(maxBalVal) && rec.liquidNxpc > maxBalVal) {
          excludeReasons.push(`Saldo > ${maxBalVal} NXPC`);
        }

        return {
          address: rec.address,
          label: rec.label || shortenAddress(rec.address),
          status: rec.status,
          error: rec.error,
          charCount: rec.charCount,
          activeCharCount: activeChars.size,
          totalCp: rec.totalCp,
          avgCp: rec.avgCp,
          maxCp: rec.maxCp,
          avgLevel: rec.avgLevel,
          nxpcBalance: rec.nxpcBalance,
          nesoBalance: rec.nesoBalance,
          liquidNxpc: rec.liquidNxpc,
          bossEntries,
          entries,
          wins,
          losses,
          winRate,
          rewardSummary,
          nesoWon,
          powerCrystalWon,
          totalRewardNesoPc,
          nesoPerEntry,
          marketplaceSpend,
          marketplaceFee,
          enhancementSpend,
          totalSpend,
          allTimeMintedNeso: rec.allTimeMintedNeso || 0,
          allTimeMintedCount: rec.allTimeMintedCount || 0,
          allTimeMintTruncated: Boolean(rec.allTimeMintTruncated),
          periodMintedNeso,
          bossRaffleClaimedNeso,
          farmingMintedNeso,
          selectedSpend,
          selectedOutcome,
          isEquivalent: excludeReasons.length === 0,
          excludeReasons,
        };
      });
  }, [
    walletOrder,
    records,
    weekBounds,
    layerFilter,
    includeSellerFee,
    spendMetric,
    outcomeMetric,
    minEntries,
    minTotalCpM,
    maxTotalCpM,
    minBossEntries,
    maxBossEntries,
    minLiquidNxpc,
    maxLiquidNxpc,
  ]);

  // Eligible done wallets that pass equivalence criteria for correlation & group comparison
  const eligibleRows = useMemo(
    () => rows.filter((r) => r.status === 'done' && r.isEquivalent),
    [rows]
  );

  const hasActiveEquivalenceFilter = Boolean(
    minTotalCpM.trim() ||
      maxTotalCpM.trim() ||
      minBossEntries.trim() ||
      maxBossEntries.trim() ||
      minLiquidNxpc.trim() ||
      maxLiquidNxpc.trim() ||
      minEntries > 1
  );

  const handleResetEquivalenceFilters = () => {
    setMinTotalCpM('');
    setMaxTotalCpM('');
    setMinBossEntries('');
    setMaxBossEntries('');
    setMinLiquidNxpc('');
    setMaxLiquidNxpc('');
    setMinEntries(1);
  };

  const totalEligibleTickets = useMemo(
    () => eligibleRows.reduce((acc, r) => acc + r.entries, 0),
    [eligibleRows]
  );

  const correlation = useMemo(() => {
    const xs = eligibleRows.map((r) => r.selectedSpend);
    const ys = eligibleRows.map((r) => r.selectedOutcome);
    return analyzeCorrelation(xs, ys, totalEligibleTickets);
  }, [eligibleRows, totalEligibleTickets]);

  // Low Spend vs High Spend split (by median spend)
  const groupComparison = useMemo(() => {
    if (eligibleRows.length < 2) return null;
    const sortedBySpend = [...eligibleRows].sort((a, b) => a.selectedSpend - b.selectedSpend);
    const half = Math.floor(sortedBySpend.length / 2);
    const lowGroup = sortedBySpend.slice(0, half);
    const highGroup = sortedBySpend.slice(sortedBySpend.length - half);

    const agg = (group: ComputedWalletRow[]) => {
      const entries = group.reduce((s, r) => s + r.entries, 0);
      const wins = group.reduce((s, r) => s + r.wins, 0);
      const nesoWon = group.reduce((s, r) => s + r.nesoWon, 0);
      const avgSpend = group.reduce((s, r) => s + r.selectedSpend, 0) / group.length;
      const weightedWinRate = entries > 0 ? (wins / entries) * 100 : 0;
      const weightedNesoPerEntry = entries > 0 ? nesoWon / entries : 0;
      return {
        count: group.length,
        entries,
        wins,
        avgSpend,
        medianSpend: computeMedian(group.map((r) => r.selectedSpend)),
        weightedWinRate,
        weightedNesoPerEntry,
      };
    };

    const low = agg(lowGroup);
    const high = agg(highGroup);
    return {
      low,
      high,
      winRateDiff: high.weightedWinRate - low.weightedWinRate,
      nesoPerEntryDiff: high.weightedNesoPerEntry - low.weightedNesoPerEntry,
    };
  }, [eligibleRows]);

  // Automated 4-Week Consistency & Conclusion Analysis
  const fourWeekAnalysis = useMemo(() => {
    const weekIds: Array<Exclude<CompareWeekFilter, 'all'>> = [
      'this_week',
      'last_week',
      '2_weeks_ago',
      '3_weeks_ago',
    ];

    const minCpVal = minTotalCpM.trim() !== '' ? parseFloat(minTotalCpM) * 1_000_000 : null;
    const maxCpVal = maxTotalCpM.trim() !== '' ? parseFloat(maxTotalCpM) * 1_000_000 : null;
    const minBossVal = minBossEntries.trim() !== '' ? parseInt(minBossEntries, 10) : null;
    const maxBossVal = maxBossEntries.trim() !== '' ? parseInt(maxBossEntries, 10) : null;
    const minBalVal = minLiquidNxpc.trim() !== '' ? parseFloat(minLiquidNxpc) : null;
    const maxBalVal = maxLiquidNxpc.trim() !== '' ? parseFloat(maxLiquidNxpc) : null;

    const doneRecords = walletOrder
      .map((k) => records[k])
      .filter((r): r is ScannedWalletRecord => Boolean(r && r.status === 'done'));

    const weeks = weekIds.map((id) => {
      const b = getWeekBounds(id);
      const startMs = b.startMs!;
      const endMs = b.endMs!;

      const eligiblePoints: Array<{
        spend: number;
        entries: number;
        wins: number;
        nesoWon: number;
        outcome: number;
      }> = [];

      for (const rec of doneRecords) {
        if (minCpVal !== null && !Number.isNaN(minCpVal) && rec.totalCp < minCpVal) continue;
        if (maxCpVal !== null && !Number.isNaN(maxCpVal) && rec.totalCp > maxCpVal) continue;
        if (minBalVal !== null && !Number.isNaN(minBalVal) && rec.liquidNxpc < minBalVal) continue;
        if (maxBalVal !== null && !Number.isNaN(maxBalVal) && rec.liquidNxpc > maxBalVal) continue;

        let bossEntries = 0;
        let entries = 0;
        let wins = 0;
        let nesoWon = 0;

        for (const evt of rec.events) {
          const t = new Date(evt.raffledAt || 0).getTime();
          if (t < startMs || t >= endMs) continue;
          const lt = evt.layerInfo?.layerType || '';
          if (lt.includes('BOSS')) bossEntries++;

          if (layerFilter === 'type:boss' && !lt.includes('BOSS')) continue;
          if (layerFilter === 'type:field' && !lt.includes('FIELD')) continue;
          if (layerFilter === 'type:contents' && !lt.includes('CONTENTS')) continue;
          if (layerFilter.startsWith('layer:') && evt.layerId !== Number(layerFilter.slice(6))) {
            continue;
          }

          entries++;
          const st = (evt.state || '').toUpperCase();
          let wonAny = false;
          if (Array.isArray(evt.prizes)) {
            for (const p of evt.prizes) {
              const val = parseFloat(p.winCount?.value || '0');
              if (val > 0) {
                wonAny = true;
                if (p.rewardKey?.itemId === 1) nesoWon += val;
              }
            }
          }
          if (st.includes('WIN') || st.includes('CLAIM') || wonAny) wins++;
        }

        if (entries < minEntries) continue;
        if (minBossVal !== null && !Number.isNaN(minBossVal) && bossEntries < minBossVal) continue;
        if (maxBossVal !== null && !Number.isNaN(maxBossVal) && bossEntries > maxBossVal) continue;

        let mkt = 0;
        let fee = 0;
        let enh = 0;
        for (const tx of rec.spendTxs) {
          const tMs = tx.timestamp * 1000;
          if (tMs < startMs || tMs >= endMs) continue;
          if (tx.category === 'MARKETPLACE_BUY') mkt += tx.amountNeso;
          else if (tx.category === 'MARKETPLACE_FEE') fee += tx.amountNeso;
          else if (tx.category === 'ENHANCEMENT') enh += tx.amountNeso;
        }

        const spend =
          spendMetric === 'enhancement'
            ? enh
            : spendMetric === 'marketplace'
              ? mkt + (includeSellerFee ? fee : 0)
              : mkt + enh + (includeSellerFee ? fee : 0);

        const winRate = entries > 0 ? (wins / entries) * 100 : 0;
        const nesoPerEntry = entries > 0 ? nesoWon / entries : 0;

        eligiblePoints.push({
          spend,
          entries,
          wins,
          nesoWon,
          outcome: outcomeMetric === 'winRate' ? winRate : nesoPerEntry,
        });
      }

      const n = eligiblePoints.length;
      const totalTickets = eligiblePoints.reduce((s, p) => s + p.entries, 0);
      const corr = analyzeCorrelation(
        eligiblePoints.map((p) => p.spend),
        eligiblePoints.map((p) => p.outcome),
        totalTickets
      );

      let lowWr: number | null = null;
      let highWr: number | null = null;
      let lowNpe: number | null = null;
      let highNpe: number | null = null;
      let lowWins = 0;
      let lowEntries = 0;
      let highWins = 0;
      let highEntries = 0;
      let lowNeso = 0;
      let highNeso = 0;

      if (n >= 2) {
        const sorted = [...eligiblePoints].sort((a, b) => a.spend - b.spend);
        const half = Math.floor(sorted.length / 2);
        const lo = sorted.slice(0, half);
        const hi = sorted.slice(sorted.length - half);
        lowWins = lo.reduce((s, p) => s + p.wins, 0);
        lowEntries = lo.reduce((s, p) => s + p.entries, 0);
        lowNeso = lo.reduce((s, p) => s + p.nesoWon, 0);
        highWins = hi.reduce((s, p) => s + p.wins, 0);
        highEntries = hi.reduce((s, p) => s + p.entries, 0);
        highNeso = hi.reduce((s, p) => s + p.nesoWon, 0);
        lowWr = lowEntries > 0 ? (lowWins / lowEntries) * 100 : 0;
        highWr = highEntries > 0 ? (highWins / highEntries) * 100 : 0;
        lowNpe = lowEntries > 0 ? lowNeso / lowEntries : 0;
        highNpe = highEntries > 0 ? highNeso / highEntries : 0;
      }

      const diffWr = lowWr !== null && highWr !== null ? highWr - lowWr : null;
      const diffNpe = lowNpe !== null && highNpe !== null ? highNpe - lowNpe : null;

      return {
        id,
        label: b.label,
        rangeText: b.rangeText,
        n,
        totalTickets,
        spearman: corr.spearman,
        lowWr,
        highWr,
        diffWr,
        lowNpe,
        highNpe,
        diffNpe,
        lowWins,
        lowEntries,
        highWins,
        highEntries,
        lowNeso,
        highNeso,
      };
    });

    const comparableWeeks = weeks.filter((w) =>
      outcomeMetric === 'winRate' ? w.diffWr !== null : w.diffNpe !== null
    );
    const spearmanWeeks = weeks.filter((w) => w.spearman !== null);

    const highWinWeeks = comparableWeeks.filter((w) =>
      outcomeMetric === 'winRate' ? (w.diffWr || 0) > 0 : (w.diffNpe || 0) > 0
    ).length;
    const lowWinWeeks = comparableWeeks.filter((w) =>
      outcomeMetric === 'winRate' ? (w.diffWr || 0) < 0 : (w.diffNpe || 0) < 0
    ).length;
    const posCorrWeeks = spearmanWeeks.filter((w) => (w.spearman || 0) >= 0.2).length;
    const negCorrWeeks = spearmanWeeks.filter((w) => (w.spearman || 0) <= -0.2).length;

    const avgSpearman =
      spearmanWeeks.length > 0
        ? spearmanWeeks.reduce((s, w) => s + (w.spearman || 0), 0) / spearmanWeeks.length
        : null;

    const sumLowEntries = weeks.reduce((s, w) => s + w.lowEntries, 0);
    const sumLowWins = weeks.reduce((s, w) => s + w.lowWins, 0);
    const sumLowNeso = weeks.reduce((s, w) => s + w.lowNeso, 0);
    const sumHighEntries = weeks.reduce((s, w) => s + w.highEntries, 0);
    const sumHighWins = weeks.reduce((s, w) => s + w.highWins, 0);
    const sumHighNeso = weeks.reduce((s, w) => s + w.highNeso, 0);

    const pooledLowWr = sumLowEntries > 0 ? (sumLowWins / sumLowEntries) * 100 : null;
    const pooledHighWr = sumHighEntries > 0 ? (sumHighWins / sumHighEntries) * 100 : null;
    const pooledDiffWr =
      pooledLowWr !== null && pooledHighWr !== null ? pooledHighWr - pooledLowWr : null;

    const pooledLowNpe = sumLowEntries > 0 ? sumLowNeso / sumLowEntries : null;
    const pooledHighNpe = sumHighEntries > 0 ? sumHighNeso / sumHighEntries : null;
    const pooledDiffNpe =
      pooledLowNpe !== null && pooledHighNpe !== null ? pooledHighNpe - pooledLowNpe : null;

    const avgN =
      comparableWeeks.length > 0
        ? comparableWeeks.reduce((s, w) => s + w.n, 0) / comparableWeeks.length
        : 0;
    const totalTickets4W = weeks.reduce((s, w) => s + w.totalTickets, 0);

    let verdictTitle = 'Data Belum Cukup';
    let verdictTone: 'emerald' | 'rose' | 'amber' | 'slate' = 'slate';
    let verdictDetail =
      'Pindai minimal 2–3 wallet setara yang aktif raffle untuk melihat kesimpulan lintas 4 minggu.';

    if (comparableWeeks.length >= 2) {
      const mCount = comparableWeeks.length;
      const smallSample = avgN < 10;
      const diffText =
        outcomeMetric === 'winRate' && pooledDiffWr !== null
          ? `selisih Win Rate gabungan ${pooledDiffWr >= 0 ? '+' : ''}${pooledDiffWr.toFixed(2)}%`
          : pooledDiffNpe !== null
            ? `selisih NESO/tiket gabungan ${pooledDiffNpe >= 0 ? '+' : ''}${formatNeso(pooledDiffNpe)} NESO`
            : '';
      const rhoText =
        avgSpearman !== null
          ? `rata-rata Spearman ρ = ${avgSpearman >= 0 ? '+' : ''}${avgSpearman.toFixed(3)}`
          : 'Spearman belum tersedia (butuh ≥ 3 wallet/minggu)';

      if (avgSpearman !== null && avgSpearman >= 0.35 && highWinWeeks >= Math.ceil(mCount * 0.75)) {
        verdictTitle = smallSample
          ? 'Indikasi Awal Positif (Sampel Kecil)'
          : 'Terindikasi Pola Positif Konsisten';
        verdictTone = smallSample ? 'amber' : 'emerald';
        verdictDetail = `Grup Spend Tinggi unggul di ${highWinWeeks} dari ${mCount} minggu (${diffText}, ${rhoText}).${
          smallSample
            ? ` Namun rata-rata hanya ${avgN.toFixed(0)} wallet setara/minggu (${totalTickets4W.toLocaleString()} tiket), sehingga masih sangat mungkin dipengaruhi faktor hoki. Tambah hingga 30+ wallet untuk memastikan.`
            : ` Pola searah cukup konsisten di berbagai minggu.`
        }`;
      } else if (
        avgSpearman !== null &&
        avgSpearman <= -0.35 &&
        lowWinWeeks >= Math.ceil(mCount * 0.75)
      ) {
        verdictTitle = smallSample
          ? 'Indikasi Awal Negatif (Sampel Kecil)'
          : 'Terindikasi Pola Negatif Konsisten';
        verdictTone = smallSample ? 'amber' : 'rose';
        verdictDetail = `Grup Spend Rendah justru unggul di ${lowWinWeeks} dari ${mCount} minggu (${diffText}, ${rhoText}).${
          smallSample
            ? ` Karena rata-rata baru ${avgN.toFixed(0)} wallet setara/minggu, hasil ini masih sangat rentan variance.`
            : ` Tidak terlihat keuntungan dari spend lebih tinggi.`
        }`;
      } else if (
        (avgSpearman !== null && Math.abs(avgSpearman) < 0.2) ||
        Math.abs(highWinWeeks - lowWinWeeks) <= 1
      ) {
        verdictTitle = 'Cenderung Acak / Tidak Ada Pola Konsisten';
        verdictTone = 'slate';
        verdictDetail = `Hasil terbagi antar minggu (Spend Tinggi unggul ${highWinWeeks}/${mCount} minggu, Spend Rendah unggul ${lowWinWeeks}/${mCount} minggu; ${diffText}; ${rhoText}). Belum ada bukti bahwa NESO Spend memengaruhi peluang raffle secara konsisten.`;
      } else {
        verdictTitle = smallSample
          ? 'Sinyal Lemah (Sampel Kecil)'
          : 'Sinyal Lemah / Belum Konsisten';
        verdictTone = 'amber';
        verdictDetail = `Spend Tinggi unggul di ${highWinWeeks} dari ${mCount} minggu (${diffText}, ${rhoText}), namun korelasi positif/negatif belum cukup kuat dan konsisten di seluruh 4 minggu.`;
      }
    }

    return {
      weeks,
      comparableCount: comparableWeeks.length,
      highWinWeeks,
      lowWinWeeks,
      posCorrWeeks,
      negCorrWeeks,
      avgSpearman,
      pooledLowWr,
      pooledHighWr,
      pooledDiffWr,
      pooledLowNpe,
      pooledHighNpe,
      pooledDiffNpe,
      totalTickets4W,
      verdictTitle,
      verdictTone,
      verdictDetail,
    };
  }, [
    walletOrder,
    records,
    layerFilter,
    spendMetric,
    outcomeMetric,
    includeSellerFee,
    minEntries,
    minTotalCpM,
    maxTotalCpM,
    minBossEntries,
    maxBossEntries,
    minLiquidNxpc,
    maxLiquidNxpc,
  ]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let va: number | string = a[sortField];
      let vb: number | string = b[sortField];
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return copy;
  }, [rows, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    if (sortedRows.length === 0) return;
    const headers = [
      'Label',
      'Wallet Address',
      'Periode',
      'Filter Layer',
      'Lolos Filter Setara',
      'Total Karakter',
      'Karakter Aktif Raffle',
      'Total Combat Power',
      'Rata-rata CP',
      'Max CP (Main)',
      'Rata-rata Level',
      'Saldo NXPC',
      'Saldo NESO',
      'Total Saldo Likuid (NXPC Eq)',
      'Entry Boss (Periode)',
      'Tiket Raffle (Filter Aktif)',
      'Menang (Win)',
      'Win Rate (%)',
      'Total Reward (NESO+PC)',
      'Reward NESO',
      'Reward Power Crystal',
      'NESO per Entry',
      'Reward Nodestone',
      'Reward Florin',
      'Reward Coin',
      'Total NESO Spend',
      'Spend Marketplace (Beli)',
      'Spend Enhancement',
      'Fee Penjualan Marketplace (5%)',
      'Total NESO Minted (All-Time)',
      'NESO Minted (Periode)',
      'Raffle Boss NESO Claimed (Periode)',
      'NESO Minted Farming (Non-Raffle Boss)',
    ];
    const dataRows = sortedRows.map((r) =>
      [
        `"${r.label.replace(/"/g, '""')}"`,
        `"${r.address}"`,
        `"${weekBounds.label} (${weekBounds.rangeText})"`,
        `"${layerFilter}"`,
        r.isEquivalent ? 'YA' : 'TIDAK',
        r.charCount,
        r.activeCharCount,
        Math.round(r.totalCp),
        Math.round(r.avgCp),
        Math.round(r.maxCp),
        Number(r.avgLevel.toFixed(1)),
        Number(r.nxpcBalance.toFixed(4)),
        Math.round(r.nesoBalance),
        Number(r.liquidNxpc.toFixed(4)),
        r.bossEntries,
        r.entries,
        r.wins,
        Number(r.winRate.toFixed(2)),
        Math.round(r.totalRewardNesoPc),
        Math.round(r.nesoWon),
        Math.round(r.powerCrystalWon),
        Math.round(r.nesoPerEntry),
        r.rewardSummary.nodestoneTotal,
        r.rewardSummary.florinTotal,
        r.rewardSummary.coinTotal,
        Math.round(r.totalSpend),
        Math.round(r.marketplaceSpend),
        Math.round(r.enhancementSpend),
        Math.round(r.marketplaceFee),
        Math.round(r.allTimeMintedNeso),
        Math.round(r.periodMintedNeso),
        Math.round(r.bossRaffleClaimedNeso),
        Math.round(r.farmingMintedNeso),
      ].join(',')
    );
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...dataRows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `msu_wallet_comparison_${weekFilter}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Scatter plot bounds
  const scatterGeometry = useMemo(() => {
    const W = 680;
    const H = 240;
    const padL = 56;
    const padR = 20;
    const padT = 16;
    const padB = 34;
    const maxX = Math.max(1, ...eligibleRows.map((r) => r.selectedSpend));
    const maxY = Math.max(
      outcomeMetric === 'winRate' ? 10 : 1000,
      ...eligibleRows.map((r) => r.selectedOutcome)
    );
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const points = eligibleRows.map((r) => ({
      row: r,
      x: padL + (r.selectedSpend / maxX) * innerW,
      y: padT + innerH - (r.selectedOutcome / maxY) * innerH,
      radius: Math.min(9, Math.max(4, 3 + Math.sqrt(r.entries) * 0.6)),
    }));

    return { W, H, padL, padR, padT, padB, innerW, innerH, maxX, maxY, points };
  }, [eligibleRows, outcomeMetric]);

  const hoveredPoint = hoveredAddr
    ? scatterGeometry.points.find((p) => p.row.address.toLowerCase() === hoveredAddr)
    : null;

  const doneCount = rows.filter((r) => r.status === 'done').length;
  const pendingOrErrCount = parsedInput.entries.filter((e) => {
    const r = records[e.address.toLowerCase()];
    return !r || r.status !== 'done';
  }).length;

  const spendMetricLabel =
    spendMetric === 'enhancement'
      ? 'Enhancement Spend'
      : spendMetric === 'marketplace'
        ? 'Marketplace Spend'
        : 'Total NESO Spend';

  const outcomeMetricLabel =
    outcomeMetric === 'winRate' ? 'Win Rate (%)' : 'Reward NESO / Entry';

  return (
    <div className="space-y-6">
      {/* Input Panel */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Bandingkan Wallet: NESO Spend vs Hasil Raffle
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Tempel daftar alamat wallet (satu per baris, opsional tambahkan label seperti{' '}
              <span className="font-mono text-slate-300">0x..., Akun A</span>) untuk menguji korelasi antara NESO Spend dan performa raffle mingguan.
            </p>
          </div>
          <button
            type="button"
            onClick={handleInsertDemoPair}
            disabled={isRunning}
            className="self-start lg:self-auto rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            + Sisipkan 2 Wallet Contoh
          </button>
        </div>

        <textarea
          rows={4}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          disabled={isRunning}
          placeholder={`0xC7D259cd57759307D33b2E77f33AC7AE6Fc9dd95, Grup Spend Sedang\n0x55fdf2C32785314319DeCe80eD52371c4F3c3b91, Grup Spend Tinggi\n0x...`}
          className="w-full rounded-lg border border-slate-700 bg-slate-950/80 p-3 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-60"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>{parsedInput.entries.length} wallet valid terdeteksi</span>
            {doneCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">{doneCount} selesai dipindai</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={handleStopScan}
                className="flex items-center gap-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Hentikan Scan</span>
              </button>
            ) : (
              <>
                {doneCount > 0 && pendingOrErrCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStartScan(true)}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Scan Sisa ({pendingOrErrCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleStartScan(false)}
                  disabled={parsedInput.entries.length === 0}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>
                    {doneCount > 0
                      ? `Scan Ulang Semua (${parsedInput.entries.length})`
                      : `Mulai Bandingkan (${parsedInput.entries.length})`}
                  </span>
                </button>
                {walletOrder.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearResults}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Reset Hasil</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Sequential Progress Bar */}
        {isRunning && (
          <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs font-mono text-slate-300">
              <span className="flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
                <span>
                  Memindai {currentScanLabel}... ({completedCount + 1 > totalToScan ? totalToScan : completedCount + 1} / {totalToScan})
                </span>
              </span>
              <span className="text-amber-400 tabular-nums">
                {totalToScan > 0 ? Math.round((completedCount / totalToScan) * 100) : 0}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
                style={{
                  width: `${Math.max(4, totalToScan > 0 ? (completedCount / totalToScan) * 100 : 0)}%`,
                }}
              />
            </div>
          </div>
        )}

        {inputWarning && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>{inputWarning}</span>
          </div>
        )}
      </div>

      {/* Period & Metric Controls (instant recalculation from cached 30d data) */}
      {walletOrder.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Separated Weekly Selector */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg text-xs">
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
                  onClick={() => setWeekFilter(opt.id as CompareWeekFilter)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    weekFilter === opt.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span className="text-xs font-mono text-slate-400">
              Periode aktif: <strong className="text-slate-200">{weekBounds.rangeText}</strong> (filter instan tanpa scan ulang)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80 text-xs">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-slate-400" />
              <span className="text-slate-400">Layer:</span>
              <select
                value={layerFilter}
                onChange={(e) => setLayerFilter(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 py-1 px-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none max-w-[220px]"
              >
                <option value="all">Semua Layer</option>
                <option value="type:boss">Semua Boss</option>
                <option value="type:field">Semua Field</option>
                <option value="type:contents">Semua Konten</option>
                {availableLayers.length > 0 && <option disabled>──────────</option>}
                {availableLayers.map((l) => (
                  <option key={l.layerId} value={`layer:${l.layerId}`}>
                    {l.name} ({l.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Sumbu X (Spend):</span>
              <select
                value={spendMetric}
                onChange={(e) => setSpendMetric(e.target.value as SpendMetricKey)}
                className="rounded-lg border border-slate-700 bg-slate-950 py-1 px-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="total">Total Spend (Mkt + Enh)</option>
                <option value="enhancement">Enhancement Saja</option>
                <option value="marketplace">Marketplace (Beli) Saja</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Sumbu Y (Hasil):</span>
              <select
                value={outcomeMetric}
                onChange={(e) => setOutcomeMetric(e.target.value as OutcomeMetricKey)}
                className="rounded-lg border border-slate-700 bg-slate-950 py-1 px-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="winRate">Win Rate (%)</option>
                <option value="nesoPerEntry">Reward NESO / Entry</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Min. Entry:</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={minEntries}
                onChange={(e) => setMinEntries(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded-lg border border-slate-700 bg-slate-950 py-1 px-2 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none ml-auto">
              <input
                type="checkbox"
                checked={includeSellerFee}
                onChange={(e) => setIncludeSellerFee(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-amber-500"
              />
              <span>+ Fee Jual 5%</span>
            </label>

            <button
              type="button"
              onClick={() => setShowEquivalenceFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                hasActiveEquivalenceFilter
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter Kesetaraan</span>
            </button>
          </div>

          {/* Wallet Equivalence ("Kesetaraan") Range Filters */}
          {showEquivalenceFilters && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">
                  Filter Kesetaraan Wallet — hanya wallet yang lolos rentang di bawah yang dihitung dalam{' '}
                  <span className="text-slate-200">korelasi Spearman, grafik, dan grup Low vs High</span>:
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span className="text-emerald-400">
                    {eligibleRows.length} / {doneCount} wallet setara
                  </span>
                  {hasActiveEquivalenceFilter && (
                    <button
                      type="button"
                      onClick={handleResetEquivalenceFilters}
                      className="text-amber-400 hover:text-amber-300 underline"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Total Combat Power (Juta / M)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={minTotalCpM}
                      onChange={(e) => setMinTotalCpM(e.target.value)}
                      placeholder="Min (cth: 10)"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-slate-500">–</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={maxTotalCpM}
                      onChange={(e) => setMaxTotalCpM(e.target.value)}
                      placeholder="Max (cth: 50)"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Entry Boss Raffle (Periode Aktif)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      value={minBossEntries}
                      onChange={(e) => setMinBossEntries(e.target.value)}
                      placeholder="Min (cth: 5)"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-slate-500">–</span>
                    <input
                      type="number"
                      min="0"
                      value={maxBossEntries}
                      onChange={(e) => setMaxBossEntries(e.target.value)}
                      placeholder="Max (cth: 40)"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Saldo Likuid Wallet (NXPC Eq)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={minLiquidNxpc}
                      onChange={(e) => setMinLiquidNxpc(e.target.value)}
                      placeholder="Min NXPC"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-slate-500">–</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={maxLiquidNxpc}
                      onChange={(e) => setMaxLiquidNxpc(e.target.value)}
                      placeholder="Max NXPC"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Statistical Summary Strip & Low vs High Group Split */}
      {doneCount > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Spearman Correlation Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">
                Korelasi Spearman (ρ)
              </span>
              <BarChart3 className="h-4 w-4 text-amber-400 shrink-0" />
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${
                  correlation.spearman === null
                    ? 'text-slate-400'
                    : Math.abs(correlation.spearman) >= 0.4
                      ? correlation.spearman > 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                      : 'text-amber-300'
                }`}
              >
                {correlation.spearman === null
                  ? '—'
                  : `${correlation.spearman >= 0 ? '+' : ''}${correlation.spearman.toFixed(3)}`}
              </span>
              <span className="text-xs font-medium text-slate-300">
                {correlation.strengthLabel}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 space-y-0.5">
              <div>{correlation.directionLabel}</div>
              {correlation.pearson !== null && (
                <div className="font-mono text-slate-500">
                  Pearson r: {correlation.pearson >= 0 ? '+' : ''}
                  {correlation.pearson.toFixed(3)} · n = {correlation.n} wallet
                </div>
              )}
            </div>
          </div>

          {/* Low Spend Half */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">
                Grup Spend Rendah (50% Bawah)
              </span>
              <span className="text-[11px] font-mono text-sky-400">
                {groupComparison ? `${groupComparison.low.count} wallet` : '—'}
              </span>
            </div>
            {groupComparison ? (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-white">
                  {groupComparison.low.weightedWinRate.toFixed(2)}% Win Rate
                </div>
                <div className="text-[11px] text-slate-400 font-mono tabular-nums space-y-0.5">
                  <div>
                    {groupComparison.low.wins.toLocaleString()} win /{' '}
                    {groupComparison.low.entries.toLocaleString()} tiket ·{' '}
                    {formatNeso(groupComparison.low.weightedNesoPerEntry)} NESO/tiket
                  </div>
                  <div className="text-slate-500">
                    Rata-rata spend: {formatCompact(groupComparison.low.avgSpend)} NESO
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 py-2">
                Minimal 2 wallet aktif pada periode ini untuk membandingkan grup.
              </div>
            )}
          </div>

          {/* High Spend Half */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">
                Grup Spend Tinggi (50% Atas)
              </span>
              <Scale className="h-4 w-4 text-purple-400 shrink-0" />
            </div>
            {groupComparison ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums text-white">
                    {groupComparison.high.weightedWinRate.toFixed(2)}% Win Rate
                  </span>
                  <span
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      groupComparison.winRateDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    ({groupComparison.winRateDiff >= 0 ? '+' : ''}
                    {groupComparison.winRateDiff.toFixed(2)}%)
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono tabular-nums space-y-0.5">
                  <div>
                    {groupComparison.high.wins.toLocaleString()} win /{' '}
                    {groupComparison.high.entries.toLocaleString()} tiket ·{' '}
                    {formatNeso(groupComparison.high.weightedNesoPerEntry)} NESO/tiket
                  </div>
                  <div className="text-slate-500">
                    Rata-rata spend: {formatCompact(groupComparison.high.avgSpend)} NESO
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 py-2">
                Minimal 2 wallet aktif pada periode ini untuk membandingkan grup.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sample size reminder */}
      {doneCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-3.5 py-2 text-xs text-slate-400">
          <Info className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span>{correlation.confidenceNote}</span>
        </div>
      )}

      {/* Automated 4-Week Consistency & Conclusion Panel */}
      {doneCount >= 2 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Kesimpulan Otomatis (Konsistensi 4 Minggu Terakhir)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Membandingkan {spendMetricLabel} vs {outcomeMetricLabel} secara terpisah di tiap minggu dengan filter kesetaraan &amp; layer yang sedang aktif.
              </p>
            </div>
            <span
              className={`self-start sm:self-auto text-xs font-semibold font-mono ${
                fourWeekAnalysis.verdictTone === 'emerald'
                  ? 'text-emerald-400'
                  : fourWeekAnalysis.verdictTone === 'rose'
                    ? 'text-rose-400'
                    : fourWeekAnalysis.verdictTone === 'amber'
                      ? 'text-amber-300'
                      : 'text-slate-300'
              }`}
            >
              {fourWeekAnalysis.verdictTitle}
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div
              className={`rounded-lg border p-3.5 text-xs leading-relaxed ${
                fourWeekAnalysis.verdictTone === 'emerald'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                  : fourWeekAnalysis.verdictTone === 'rose'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-100'
                    : fourWeekAnalysis.verdictTone === 'amber'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-200'
              }`}
            >
              {fourWeekAnalysis.verdictDetail}
              {layerFilter === 'all' && fourWeekAnalysis.comparableCount >= 2 && (
                <div className="mt-1.5 text-[11px] text-slate-400">
                  Tip akurasi: saat ini filter masih di <strong className="text-slate-200">Semua Layer</strong>. Pilih 1 boss/layer spesifik di atas agar perbedaan difficulty boss tidak memengaruhi kesimpulan.
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-medium">
                    <th className="py-2.5 px-3 whitespace-nowrap">Periode Minggu</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Wallet Setara</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Total Tiket</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">
                      {outcomeMetric === 'winRate' ? 'Low Spend WR' : 'Low NESO/Tiket'}
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">
                      {outcomeMetric === 'winRate' ? 'High Spend WR' : 'High NESO/Tiket'}
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Selisih (H − L)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Spearman (ρ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-slate-300 font-mono tabular-nums">
                  {fourWeekAnalysis.weeks.map((w) => {
                    const isSelected = weekFilter === w.id;
                    const diffVal = outcomeMetric === 'winRate' ? w.diffWr : w.diffNpe;
                    return (
                      <tr
                        key={w.id}
                        onClick={() => setWeekFilter(w.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-amber-500/10' : 'hover:bg-slate-800/40'
                        }`}
                        title="Klik untuk melihat detail tabel & grafik minggu ini"
                      >
                        <td className="py-2 px-3 whitespace-nowrap font-sans">
                          <span className={isSelected ? 'font-semibold text-amber-300' : 'text-slate-200'}>
                            {w.label}
                          </span>
                          <span className="ml-2 text-[11px] font-mono text-slate-500">
                            {w.rangeText}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300">{w.n}</td>
                        <td className="py-2 px-3 text-right text-slate-300">
                          {w.totalTickets.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right text-sky-300">
                          {outcomeMetric === 'winRate'
                            ? w.lowWr !== null
                              ? `${w.lowWr.toFixed(2)}%`
                              : '—'
                            : w.lowNpe !== null
                              ? formatNeso(w.lowNpe)
                              : '—'}
                        </td>
                        <td className="py-2 px-3 text-right text-purple-300">
                          {outcomeMetric === 'winRate'
                            ? w.highWr !== null
                              ? `${w.highWr.toFixed(2)}%`
                              : '—'
                            : w.highNpe !== null
                              ? formatNeso(w.highNpe)
                              : '—'}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            diffVal === null
                              ? 'text-slate-500'
                              : diffVal > 0
                                ? 'text-emerald-400'
                                : diffVal < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                          }`}
                        >
                          {diffVal === null
                            ? '—'
                            : outcomeMetric === 'winRate'
                              ? `${diffVal >= 0 ? '+' : ''}${diffVal.toFixed(2)}%`
                              : `${diffVal >= 0 ? '+' : ''}${formatNeso(diffVal)}`}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            w.spearman === null
                              ? 'text-slate-500'
                              : Math.abs(w.spearman) >= 0.4
                                ? w.spearman > 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {w.spearman === null
                            ? '—'
                            : `${w.spearman >= 0 ? '+' : ''}${w.spearman.toFixed(3)}`}
                        </td>
                      </tr>
                    );
                  })}
                  {/* Pooled 4-Week Summary Row */}
                  <tr className="bg-slate-950/70 font-semibold border-t border-slate-700">
                    <td className="py-2.5 px-3 font-sans text-white">
                      Gabungan / Rata-rata 4 Minggu
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-400">
                      {fourWeekAnalysis.highWinWeeks}/{fourWeekAnalysis.comparableCount} H&gt;L
                    </td>
                    <td className="py-2.5 px-3 text-right text-white">
                      {fourWeekAnalysis.totalTickets4W.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-300">
                      {outcomeMetric === 'winRate'
                        ? fourWeekAnalysis.pooledLowWr !== null
                          ? `${fourWeekAnalysis.pooledLowWr.toFixed(2)}%`
                          : '—'
                        : fourWeekAnalysis.pooledLowNpe !== null
                          ? formatNeso(fourWeekAnalysis.pooledLowNpe)
                          : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-purple-300">
                      {outcomeMetric === 'winRate'
                        ? fourWeekAnalysis.pooledHighWr !== null
                          ? `${fourWeekAnalysis.pooledHighWr.toFixed(2)}%`
                          : '—'
                        : fourWeekAnalysis.pooledHighNpe !== null
                          ? formatNeso(fourWeekAnalysis.pooledHighNpe)
                          : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right ${
                        (outcomeMetric === 'winRate'
                          ? fourWeekAnalysis.pooledDiffWr
                          : fourWeekAnalysis.pooledDiffNpe) === null
                          ? 'text-slate-500'
                          : (outcomeMetric === 'winRate'
                                ? fourWeekAnalysis.pooledDiffWr!
                                : fourWeekAnalysis.pooledDiffNpe!) >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {outcomeMetric === 'winRate'
                        ? fourWeekAnalysis.pooledDiffWr !== null
                          ? `${fourWeekAnalysis.pooledDiffWr >= 0 ? '+' : ''}${fourWeekAnalysis.pooledDiffWr.toFixed(2)}%`
                          : '—'
                        : fourWeekAnalysis.pooledDiffNpe !== null
                          ? `${fourWeekAnalysis.pooledDiffNpe >= 0 ? '+' : ''}${formatNeso(fourWeekAnalysis.pooledDiffNpe)}`
                          : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-300">
                      {fourWeekAnalysis.avgSpearman !== null
                        ? `${fourWeekAnalysis.avgSpearman >= 0 ? '+' : ''}${fourWeekAnalysis.avgSpearman.toFixed(3)}`
                        : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Scatter Plot (X = Spend, Y = Outcome, Bubble Size = Ticket Count) */}
      {eligibleRows.length >= 2 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Sebaran {spendMetricLabel} vs {outcomeMetricLabel}
              </h3>
              <p className="text-[11px] text-slate-400">
                Ukuran titik menunjukkan jumlah tiket raffle. Arahkan kursor ke titik untuk melihat detail wallet.
              </p>
            </div>
            {hoveredPoint && (
              <div className="text-xs font-mono tabular-nums text-slate-200 bg-slate-950/90 border border-slate-700 rounded-lg px-3 py-1.5">
                <span className="text-amber-300 font-semibold">{hoveredPoint.row.label}</span>
                {' · '}Spend: {formatCompact(hoveredPoint.row.selectedSpend)} NESO
                {' · '}
                {outcomeMetric === 'winRate'
                  ? `Win Rate: ${hoveredPoint.row.winRate.toFixed(1)}%`
                  : `${formatNeso(hoveredPoint.row.nesoPerEntry)} NESO/entry`}
                {' · '}({hoveredPoint.row.entries} tiket)
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${scatterGeometry.W} ${scatterGeometry.H}`}
              className="w-full min-w-[500px] h-auto select-none"
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = scatterGeometry.padT + scatterGeometry.innerH * (1 - t);
                const val = scatterGeometry.maxY * t;
                return (
                  <g key={t}>
                    <line
                      x1={scatterGeometry.padL}
                      x2={scatterGeometry.W - scatterGeometry.padR}
                      y1={y}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={scatterGeometry.padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {outcomeMetric === 'winRate' ? `${val.toFixed(0)}%` : formatCompact(val)}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const x = scatterGeometry.padL + scatterGeometry.innerW * t;
                const val = scatterGeometry.maxX * t;
                return (
                  <g key={t}>
                    <line
                      x1={x}
                      x2={x}
                      y1={scatterGeometry.padT}
                      y2={scatterGeometry.padT + scatterGeometry.innerH}
                      stroke="#1e293b"
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={x}
                      y={scatterGeometry.H - 12}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {formatCompact(val)}
                    </text>
                  </g>
                );
              })}

              {/* Data Points */}
              {scatterGeometry.points.map((pt) => {
                const key = pt.row.address.toLowerCase();
                const isHover = hoveredAddr === key;
                return (
                  <circle
                    key={key}
                    cx={pt.x}
                    cy={pt.y}
                    r={isHover ? pt.radius + 2 : pt.radius}
                    fill={isHover ? '#fbbf24' : '#38bdf8'}
                    fillOpacity={isHover ? 0.95 : 0.72}
                    stroke={isHover ? '#ffffff' : '#0b0f19'}
                    strokeWidth={isHover ? 2 : 1.5}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredAddr(key)}
                    onMouseLeave={() => setHoveredAddr(null)}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Comparison Data Table */}
      {walletOrder.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Tabel Perbandingan Wallet ({sortedRows.length})
            </h3>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={doneCount === 0}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-medium">
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button onClick={() => toggleSort('label')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Wallet / Label</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('activeCharCount')} className="inline-flex items-center gap-1 hover:text-white" title="Karakter aktif raffle / Total karakter">
                      <span>Char Aktif</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('totalCp')} className="inline-flex items-center gap-1 hover:text-white" title="Total & rata-rata Combat Power seluruh karakter">
                      <span>Total CP</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('liquidNxpc')} className="inline-flex items-center gap-1 hover:text-white" title="Saldo NXPC + NESO (on-chain & off-chain) saat ini">
                      <span>Saldo (NXPC)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('bossEntries')} className="inline-flex items-center gap-1 hover:text-white" title="Jumlah entry raffle kategori Boss pada periode aktif">
                      <span>Boss</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('totalSpend')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Total Spend</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('marketplaceSpend')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Marketplace</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('enhancementSpend')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Enhancement</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('entries')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Tiket</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('winRate')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Win Rate</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button
                      onClick={() => toggleSort('totalRewardNesoPc')}
                      className="inline-flex items-center gap-1 hover:text-white"
                      title="Total Reward gabungan NESO + Power Crystal"
                    >
                      <span>Total (NESO+PC)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('nesoWon')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>Reward NESO</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button
                      onClick={() => toggleSort('powerCrystalWon')}
                      className="inline-flex items-center gap-1 hover:text-white"
                      title="Total Reward Power Crystal (itemId #1000)"
                    >
                      <span>Power Crystal</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button onClick={() => toggleSort('nesoPerEntry')} className="inline-flex items-center gap-1 hover:text-white">
                      <span>NESO/Tiket</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button
                      onClick={() => toggleSort('allTimeMintedNeso')}
                      className="inline-flex items-center gap-1 hover:text-white"
                      title="Total NESO Minted on-chain seluruh waktu dari kontrak distributor game (0xb7bfc7ae)"
                    >
                      <span>Minted (All)</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">
                    <button
                      onClick={() => toggleSort('farmingMintedNeso')}
                      className="inline-flex items-center gap-1 hover:text-white"
                      title="NESO Minted periode aktif dikurangi Raffle Boss NESO yang di-claim (non-Raffle Boss)"
                    >
                      <span>Mint Farming</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Item Reward</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-300">
                {sortedRows.map((row) => {
                  const key = row.address.toLowerCase();
                  return (
                    <tr
                      key={key}
                      onMouseEnter={() => setHoveredAddr(key)}
                      onMouseLeave={() => setHoveredAddr(null)}
                      className={`transition-colors h-12 ${
                        row.status === 'done' && !row.isEquivalent
                          ? 'opacity-45 hover:opacity-80'
                          : ''
                      } ${
                        hoveredAddr === key ? 'bg-slate-800/60' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {row.status === 'done' && (
                            <span
                              title={
                                row.isEquivalent
                                  ? 'Lolos filter kesetaraan (masuk hitungan korelasi)'
                                  : `Di luar filter kesetaraan: ${row.excludeReasons.join(', ')}`
                              }
                            >
                              <CheckCircle2
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  row.isEquivalent ? 'text-emerald-400' : 'text-slate-600'
                                }`}
                              />
                            </span>
                          )}
                          {row.status === 'scanning' && (
                            <RefreshCw className="h-3.5 w-3.5 text-amber-400 animate-spin shrink-0" />
                          )}
                          {row.status === 'pending' && (
                            <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                          )}
                          {row.status === 'error' && (
                            <span title={row.error}>
                              <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-white">{row.label}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyAddress(row.address);
                                }}
                                title={`Salin alamat wallet: ${row.address}`}
                                className="inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-amber-300 transition-colors"
                              >
                                {copiedAddress === key ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                            {row.label !== shortenAddress(row.address) && (
                              <div className="text-[10px] font-mono text-slate-500">
                                {shortenAddress(row.address)}
                              </div>
                            )}
                            {row.status === 'done' && !row.isEquivalent && (
                              <div className="text-[10px] text-amber-400/90">
                                {row.excludeReasons.join(' · ')}
                              </div>
                            )}
                            {row.status === 'error' && row.error && (
                              <div className="text-[10px] text-rose-400 max-w-[200px] truncate">
                                {row.error}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap"
                        title={`Avg Lv.${row.avgLevel.toFixed(0)}`}
                      >
                        {row.status === 'done' ? (
                          <div>
                            <span className="text-white">{row.activeCharCount}</span>
                            <span className="text-slate-500">/{row.charCount}</span>
                            <div className="text-[10px] text-slate-500">
                              Lv.{row.avgLevel.toFixed(0)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap"
                        title={`Max CP: ${formatCompact(row.maxCp)} · Avg CP: ${formatCompact(row.avgCp)}`}
                      >
                        {row.status === 'done' ? (
                          <div>
                            <div>{formatCompact(row.totalCp)}</div>
                            <div className="text-[10px] text-slate-500">
                              avg {formatCompact(row.avgCp)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap"
                        title={`${row.nxpcBalance.toFixed(2)} NXPC + ${formatNeso(row.nesoBalance)} NESO`}
                      >
                        {row.status === 'done' ? (
                          <div>
                            <div>{row.liquidNxpc.toFixed(1)}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatCompact(row.nesoBalance)} N
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                        {row.status === 'done' ? row.bossEntries.toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                        {row.status === 'done' ? formatNeso(row.totalSpend) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                        {row.status === 'done' ? formatCompact(row.marketplaceSpend) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-purple-300 whitespace-nowrap">
                        {row.status === 'done' ? formatCompact(row.enhancementSpend) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {row.status === 'done' ? row.entries.toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {row.status === 'done' ? (
                          <span className={row.entries >= minEntries ? 'text-emerald-400' : 'text-slate-500'}>
                            {row.winRate.toFixed(1)}%{' '}
                            <span className="text-[10px] font-normal text-slate-500">
                              ({row.wins})
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap"
                        title={`Total: ${formatNeso(row.totalRewardNesoPc)} (NESO: ${formatNeso(row.nesoWon)} + PC: ${formatNeso(row.powerCrystalWon)})`}
                      >
                        {row.status === 'done' ? formatNeso(row.totalRewardNesoPc) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-200 whitespace-nowrap">
                        {row.status === 'done' ? formatNeso(row.nesoWon) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-cyan-300 whitespace-nowrap">
                        {row.status === 'done' ? formatNeso(row.powerCrystalWon) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {row.status === 'done' ? formatNeso(row.nesoPerEntry) : '—'}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-300 whitespace-nowrap"
                        title={`All-Time NESO Minted: ${formatNeso(row.allTimeMintedNeso)} NESO (${row.allTimeMintedCount} tx)${
                          row.allTimeMintTruncated ? ' — dibatasi 15.000 transfer terbaru' : ''
                        }`}
                      >
                        {row.status === 'done' ? (
                          <div>
                            <div>
                              {formatCompact(row.allTimeMintedNeso)}
                              {row.allTimeMintTruncated ? '+' : ''}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {row.allTimeMintedCount} tx
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-lime-300 whitespace-nowrap"
                        title={`Minted periode: ${formatNeso(row.periodMintedNeso)} NESO − Raffle Boss claimed: ${formatNeso(row.bossRaffleClaimedNeso)} NESO = ${formatNeso(row.farmingMintedNeso)} NESO`}
                      >
                        {row.status === 'done' ? (
                          <div>
                            <div>{formatCompact(row.farmingMintedNeso)}</div>
                            <div className="text-[10px] text-slate-500">
                              boss -{formatCompact(row.bossRaffleClaimedNeso)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap">
                        {row.status === 'done' ? (
                          <span>
                            N:{row.rewardSummary.nodestoneTotal} · F:{row.rewardSummary.florinTotal} · C:
                            {row.rewardSummary.coinTotal}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => handleRetryOne(row.address)}
                            title="Scan ulang wallet ini"
                            className="p-1 text-slate-400 hover:text-amber-300 disabled:opacity-30"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => handleRemoveWallet(key)}
                            title="Hapus dari tabel"
                            className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            Keterangan Item Reward: N = Nodestone · F = Florin · C = Coin (Stigma/AbsoLab Coin).
          </div>
        </div>
      )}
    </div>
  );
};
