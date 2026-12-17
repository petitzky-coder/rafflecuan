import React, { useMemo } from 'react';
import {
  Users,
  Ticket,
  Trophy,
  Coins,
  Hourglass,
  Gem,
  CircleDollarSign,
  BadgeDollarSign,
  Sparkles,
} from 'lucide-react';
import { RaffleHistoryEvent, WalletStats } from '../types';
import { computeRewardSummary } from '../utils/rewards';

interface StatsOverviewProps {
  stats: WalletStats | null;
  totalCharacters: number;
  events?: RaffleHistoryEvent[];
  periodLabel?: string;
}

const RewardCategoryIcon: React.FC<{
  src?: string;
  alt: string;
  fallback: React.ReactNode;
}> = ({ src, alt, fallback }) => {
  const [failed, setFailed] = React.useState(false);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-4 w-4 object-contain pixelated shrink-0"
    />
  );
};

export const StatsOverview: React.FC<StatsOverviewProps> = ({
  stats,
  totalCharacters,
  events = [],
  periodLabel = '30 hari terakhir',
}) => {
  const rewardSummary = useMemo(() => {
    if (stats?.rewardSummary) {
      const pc = stats.rewardSummary.powerCrystal ?? 0;
      return {
        ...stats.rewardSummary,
        powerCrystal: pc,
        totalNesoPc: stats.rewardSummary.totalNesoPc ?? stats.rewardSummary.neso + pc,
      };
    }
    const computed = computeRewardSummary(events);
    if (stats && computed.neso === 0 && stats.totalNesoWon > 0) {
      return {
        ...computed,
        neso: stats.totalNesoWon,
        totalNesoPc: stats.totalNesoWon + computed.powerCrystal,
      };
    }
    return computed;
  }, [stats, events]);

  if (!stats && totalCharacters === 0) {
    return null;
  }

  const kpiItems = [
    {
      label: 'Karakter Terdaftar',
      value: totalCharacters.toLocaleString(),
      subtext: `${stats?.charactersWithHistory || 0} berpartisipasi raffle`,
      icon: Users,
      color: 'text-sky-400',
    },
    {
      label: 'Total Partisipasi',
      value: (stats?.totalParticipations || 0).toLocaleString(),
      subtext: `Tiket raffle (${periodLabel})`,
      icon: Ticket,
      color: 'text-amber-400',
    },
    {
      label: 'Total Kemenangan',
      value: (stats?.totalWins || 0).toLocaleString(),
      subtext: `Win Rate ${stats?.overallWinRate || 0}% (${(stats?.totalLosses || 0).toLocaleString()} miss)`,
      icon: Trophy,
      color: 'text-emerald-400',
    },
    {
      label: 'Raffle Aktif',
      value: (stats?.totalActiveRaffles || 0).toLocaleString(),
      subtext: 'Tiket sebelum jadwal draw',
      icon: Hourglass,
      color: 'text-purple-400',
    },
  ];

  return (
    <div className="space-y-3">
      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={idx}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition-colors hover:border-slate-700/80"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-400 truncate">
                  {item.label}
                </span>
                <Icon className={`h-4 w-4 ${item.color} shrink-0`} />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white tracking-tight">
                {item.value}
              </div>
              <div className="mt-1 text-xs text-slate-500 truncate">
                {item.subtext}
              </div>
            </div>
          );
        })}
      </div>

      {/* Total Reward Summary Strip */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">Total Reward</span>
          <span className="text-xs text-slate-400">
            Total (NESO+PC) · NESO · Power Crystal · Nodestone · Florin · Coin ({periodLabel})
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
          {/* 1. Total NESO + Power Crystal */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Total (NESO + PC)</span>
              <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-300 tracking-tight">
              {rewardSummary.totalNesoPc.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Gabungan NESO + PC
            </div>
          </div>

          {/* 2. NESO */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">NESO</span>
              <RewardCategoryIcon
                src="https://gamedatahub-static.msu.io/msu/platform/currency/neso.png"
                alt="NESO"
                fallback={<Coins className="h-4 w-4 text-amber-300 shrink-0" />}
              />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-300 tracking-tight">
              {rewardSummary.neso.toLocaleString()} NESO
            </div>
            <div className="text-xs text-slate-500">
              Token native reward
            </div>
          </div>

          {/* 3. Power Crystal */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Power Crystal</span>
              <Gem className="h-4 w-4 text-cyan-400 shrink-0" />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-cyan-300 tracking-tight">
              {rewardSummary.powerCrystal.toLocaleString()} PC
            </div>
            <div className="text-xs text-slate-500">
              Ascendant / Event Crystal
            </div>
          </div>

          {/* 2. Nodestone */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Nodestone</span>
              <RewardCategoryIcon
                src={
                  rewardSummary.nodestones[0]?.iconImageUrl ||
                  'https://api-static.msu.io/itemimages/icon/2358005.png'
                }
                alt="Nodestone"
                fallback={<Gem className="h-4 w-4 text-sky-400 shrink-0" />}
              />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-sky-300 tracking-tight">
              {rewardSummary.nodestoneTotal.toLocaleString()}
            </div>
            {rewardSummary.nodestones.length > 0 ? (
              <div className="space-y-0.5 text-xs text-slate-400">
                {rewardSummary.nodestones.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{item.itemName}</span>
                    <span className="font-mono tabular-nums text-slate-300 shrink-0">
                      {item.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Belum ada drop Nodestone</div>
            )}
          </div>

          {/* 3. Florin */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Florin</span>
              <RewardCategoryIcon
                src={
                  rewardSummary.florins[0]?.iconImageUrl ||
                  'https://api-static.msu.io/itemimages/icon/4310403.png'
                }
                alt="Florin"
                fallback={
                  <CircleDollarSign className="h-4 w-4 text-rose-400 shrink-0" />
                }
              />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-rose-300 tracking-tight">
              {rewardSummary.florinTotal.toLocaleString()}
            </div>
            {rewardSummary.florins.length > 0 ? (
              <div className="space-y-0.5 text-xs text-slate-400">
                {rewardSummary.florins.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{item.itemName}</span>
                    <span className="font-mono tabular-nums text-slate-300 shrink-0">
                      {item.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Green · Blue · Red · Gold Florin
              </div>
            )}
          </div>

          {/* 4. Coin */}
          <div className="p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Coin</span>
              <RewardCategoryIcon
                src={
                  rewardSummary.coins[0]?.iconImageUrl ||
                  'https://api-static.msu.io/itemimages/icon/4310199.png'
                }
                alt="Coin"
                fallback={
                  <BadgeDollarSign className="h-4 w-4 text-purple-400 shrink-0" />
                }
              />
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-purple-300 tracking-tight">
              {rewardSummary.coinTotal.toLocaleString()}
            </div>
            {rewardSummary.coins.length > 0 ? (
              <div className="space-y-0.5 text-xs text-slate-400">
                {rewardSummary.coins.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{item.itemName}</span>
                    <span className="font-mono tabular-nums text-slate-300 shrink-0">
                      {item.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Stigma Coin · AbsoLab Coin
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
