import React from 'react';
import { User, Swords, Trophy, Ticket, ExternalLink, Coins } from 'lucide-react';
import { CharacterScanResult, Character } from '../types';

interface CharacterGridProps {
  characters: Character[];
  scanResults: Record<string, CharacterScanResult>;
  onSelectCharacter: (char: Character) => void;
  onFilterHistoryByCharacter: (charName: string) => void;
}

export const CharacterGrid: React.FC<CharacterGridProps> = ({
  characters,
  scanResults,
  onSelectCharacter,
  onFilterHistoryByCharacter,
}) => {
  if (characters.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 p-12 text-center">
        <User className="mx-auto h-10 w-10 text-slate-600 mb-3" />
        <h3 className="text-base font-semibold text-slate-300">Belum Ada Karakter</h3>
        <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
          Masukkan alamat wallet di atas dan klik &ldquo;Gunakan Wallet&rdquo; untuk memuat seluruh karakter dan data rafflenya.
        </p>
      </div>
    );
  }

  // Job code lookup fallback
  const getJobTitle = (char: Character): string => {
    if (char.data.job?.jobName) return char.data.job.jobName;
    if (char.data.job?.className) return char.data.job.className;
    const code = char.data.jobCode;
    if (!code) return 'Explorer';
    if (code === 2112) return 'Aran';
    if (code === 2002) return 'Mercedes';
    if (code === 2005 || code === 2512) return 'Shade';
    if (code === 422 || code === 423) return 'Shadower';
    if (code === 412) return 'Night Lord';
    if (code === 1313) return 'Wind Archer';
    if (code === 1212) return 'Flame Wizard';
    if (code === 1111 || code === 112) return 'Hero';
    if (code === 122) return 'Paladin';
    if (code === 1412) return 'Night Walker';
    if (code === 1512) return 'Thunder Breaker';
    if (code === 16412) return 'Hoyoung';
    if (code === 512) return 'Viper';
    return `Job #${code}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-white">
          Daftar Karakter Wallet ({characters.length})
        </h2>
        <span className="text-xs text-slate-400">
          Klik kartu untuk melihat rincian tiket & riwayat hadiah
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {characters.map((char) => {
          const scan = scanResults[char.assetKey];
          const jobTitle = getJobTitle(char);
          const combatPower = char.data.combatPower
            ? parseInt(char.data.combatPower, 10).toLocaleString()
            : '0';

          return (
            <div
              key={char.assetKey}
              className="group relative flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition-all hover:border-slate-700 hover:bg-slate-900/90 shadow-sm"
            >
              {/* Top: Avatar & Basic Info */}
              <div className="flex items-start gap-3">
                <div className="relative h-16 w-16 shrink-0 rounded-lg border border-slate-800 bg-slate-950/80 p-1 flex items-center justify-center overflow-hidden">
                  {char.data.imageUrl ? (
                    <img
                      src={char.data.imageUrl}
                      alt={char.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain pixelated"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <User className="h-8 w-8 text-slate-600" />
                  )}
                  <span className="absolute bottom-0 right-0 rounded-tl-md bg-slate-900/90 px-1 py-0.2 text-[10px] font-mono text-amber-400 border-t border-l border-slate-800">
                    Lv.{char.data.level || 1}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="text-sm font-bold text-white truncate group-hover:text-amber-400 transition-colors">
                      {char.name}
                    </h3>
                  </div>
                  <div className="text-xs text-slate-400 truncate mt-0.5">
                    {jobTitle}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono mt-1">
                    <Swords className="h-3 w-3 text-slate-400" />
                    <span className="tabular-nums">{combatPower} CP</span>
                  </div>
                </div>
              </div>

              {/* Middle: Raffle Statistics for this Character */}
              <div className="mt-4 pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="bg-slate-950/50 rounded-lg p-2 border border-slate-800/60">
                  <div className="flex items-center gap-1 text-slate-400 text-[11px]">
                    <Ticket className="h-3 w-3 text-amber-400" />
                    <span>Raffle Entry</span>
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5 tabular-nums">
                    {scan ? scan.stats.totalParticipations.toLocaleString() : '—'}
                  </div>
                </div>

                <div className="bg-slate-950/50 rounded-lg p-2 border border-slate-800/60">
                  <div className="flex items-center gap-1 text-slate-400 text-[11px]">
                    <Trophy className="h-3 w-3 text-emerald-400" />
                    <span>Win Rate</span>
                  </div>
                  <div className="text-sm font-semibold text-emerald-400 mt-0.5 tabular-nums">
                    {scan ? `${scan.stats.winRatePercent}%` : '—'}
                  </div>
                </div>

                <div className="col-span-2 bg-slate-950/50 rounded-lg p-2 border border-slate-800/60 space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 text-slate-400 text-[11px]">
                      <Coins className="h-3 w-3 text-amber-400" />
                      <span>Total Reward:</span>
                    </div>
                    <span className="font-semibold text-amber-300 tabular-nums text-xs">
                      {scan ? `${scan.stats.totalNesoWon.toLocaleString()} NESO` : '0 NESO'}
                    </span>
                  </div>
                  {scan && (
                    <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>
                        Node {scan.stats.rewardSummary?.nodestoneTotal ?? 0}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>
                        Florin {scan.stats.rewardSummary?.florinTotal ?? 0}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>
                        Coin {scan.stats.rewardSummary?.coinTotal ?? 0}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="mt-3 pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onFilterHistoryByCharacter(char.name)}
                  className="text-[11px] text-slate-400 hover:text-amber-300 transition-colors flex items-center gap-1"
                >
                  <span>Filter Log</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onSelectCharacter(char)}
                  className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
                >
                  Rincian Karakter
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
