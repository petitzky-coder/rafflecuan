import React from 'react';
import { X, Trophy, Ticket, Coins, Swords, ShieldCheck, CheckCircle2, XCircle, Package } from 'lucide-react';
import { Character, CharacterScanResult } from '../types';

interface CharacterDetailModalProps {
  character: Character | null;
  scanResult?: CharacterScanResult;
  onClose: () => void;
  onRefreshCharacter?: () => void;
  isRefreshing?: boolean;
}

export const CharacterDetailModal: React.FC<CharacterDetailModalProps> = ({
  character,
  scanResult,
  onClose,
  onRefreshCharacter,
  isRefreshing = false,
}) => {
  if (!character) return null;

  const stats = scanResult?.stats;
  const histories = scanResult?.raffleHistories || [];
  const activeRaffles = scanResult?.activeRaffles || [];

  const combatPower = character.data.combatPower
    ? parseInt(character.data.combatPower, 10).toLocaleString()
    : '0';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-700 bg-[#0f172a] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 p-5 bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="h-14 w-14 rounded-xl border border-slate-700 bg-slate-950 p-1 flex items-center justify-center overflow-hidden">
              {character.data.imageUrl ? (
                <img
                  src={character.data.imageUrl}
                  alt={character.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain pixelated"
                />
              ) : (
                <ShieldCheck className="h-6 w-6 text-slate-500" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-white">{character.name}</h3>
                <span className="text-xs font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  Lv.{character.data.level || 1}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 font-mono">
                <span>Asset: {character.assetKey}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-300">CP: {combatPower}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshCharacter && (
              <button
                onClick={onRefreshCharacter}
                disabled={isRefreshing}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-50"
                title="Muat ulang data raffle khusus karakter ini dari API"
              >
                <Ticket className={`h-3.5 w-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Memuat...' : 'Sync Karakter'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Stats Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Ticket className="h-3.5 w-3.5 text-amber-400" />
                <span>Total Partisipasi</span>
              </div>
              <div className="text-lg font-bold text-white mt-1 tabular-nums">
                {stats?.totalParticipations.toLocaleString() || '0'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-emerald-400" />
                <span>Kemenangan (Win)</span>
              </div>
              <div className="text-lg font-bold text-emerald-400 mt-1 tabular-nums">
                {stats?.totalWins.toLocaleString() || '0'} ({stats?.winRatePercent || 0}%)
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Swords className="h-3.5 w-3.5 text-purple-400" />
                <span>Raffle Aktif</span>
              </div>
              <div className="text-lg font-bold text-purple-400 mt-1 tabular-nums">
                {activeRaffles.length}
              </div>
            </div>
          </div>

          {/* Total Reward Strip */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-800/80 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Total Reward</span>
              <span className="text-slate-500">NESO · Nodestone · Florin · Coin</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
              <div className="p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  <span>NESO</span>
                </div>
                <div className="text-base font-bold font-mono text-amber-300 mt-1 tabular-nums">
                  {(stats?.rewardSummary?.neso ?? stats?.totalNesoWon ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-400">Nodestone</div>
                <div className="text-base font-bold font-mono text-sky-300 mt-1 tabular-nums">
                  {(stats?.rewardSummary?.nodestoneTotal ?? 0).toLocaleString()}
                </div>
                {stats?.rewardSummary?.nodestones && stats.rewardSummary.nodestones.length > 0 && (
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-400">
                    {stats.rewardSummary.nodestones.map((item) => (
                      <div key={item.itemId} className="flex items-center justify-between gap-1">
                        <span className="truncate">{item.itemName}</span>
                        <span className="font-mono tabular-nums text-slate-300">{item.amount}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-400">Florin</div>
                <div className="text-base font-bold font-mono text-rose-300 mt-1 tabular-nums">
                  {(stats?.rewardSummary?.florinTotal ?? 0).toLocaleString()}
                </div>
                {stats?.rewardSummary?.florins && stats.rewardSummary.florins.length > 0 && (
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-400">
                    {stats.rewardSummary.florins.map((item) => (
                      <div key={item.itemId} className="flex items-center justify-between gap-1">
                        <span className="truncate">{item.itemName}</span>
                        <span className="font-mono tabular-nums text-slate-300">{item.amount}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-400">Coin</div>
                <div className="text-base font-bold font-mono text-purple-300 mt-1 tabular-nums">
                  {(stats?.rewardSummary?.coinTotal ?? 0).toLocaleString()}
                </div>
                {stats?.rewardSummary?.coins && stats.rewardSummary.coins.length > 0 && (
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-400">
                    {stats.rewardSummary.coins.map((item) => (
                      <div key={item.itemId} className="flex items-center justify-between gap-1">
                        <span className="truncate">{item.itemName}</span>
                        <span className="font-mono tabular-nums text-slate-300">{item.amount}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Active Raffles for this Character */}
          {activeRaffles.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
                Raffle Aktif ({activeRaffles.length})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {activeRaffles.map((act, aIdx) => (
                  <div
                    key={aIdx}
                    className="flex items-center justify-between rounded-lg border border-purple-500/20 bg-purple-500/5 p-3"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {act.layerInfo?.layerName || `Layer #${act.layerId}`}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {act.layerInfo?.groupName || 'Upcoming Draw'}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-purple-300 bg-purple-500/20 px-2 py-0.5 rounded">
                      Menunggu Draw
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* History Event Log for this Character */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
              Riwayat Draw ({histories.length} Entri)
            </h4>

            {histories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                Belum ada riwayat raffle tercatat untuk karakter ini dalam 30 hari terakhir.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-medium font-mono">
                      <th className="py-2.5 px-3">Tanggal Draw</th>
                      <th className="py-2.5 px-3">Layer / Boss</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Hadiah / Prizes</th>
                      <th className="py-2.5 px-3 text-right">Clear Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {histories.map((hist, hIdx) => {
                      const isClaimed = hist.state?.includes('CLAIMED');
                      const isWin = hist.state?.includes('WIN') || isClaimed;
                      const wonPrizes = (hist.prizes || []).filter(
                        (p) => parseFloat(p.winCount?.value || '0') > 0
                      );

                      return (
                        <tr key={hIdx} className="hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                            {new Date(hist.raffledAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-medium text-white">
                            {hist.layerInfo?.layerName || `Layer #${hist.layerId}`}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {isClaimed ? (
                              <span className="flex items-center gap-1 text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Klaim Sukses</span>
                              </span>
                            ) : isWin ? (
                              <span className="flex items-center gap-1 text-amber-400">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Menang</span>
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-slate-500">
                                <XCircle className="h-3 w-3" />
                                <span>Miss</span>
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {wonPrizes.length === 0 ? (
                              <span className="text-slate-600">—</span>
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                {wonPrizes.map((p, pIdx) => (
                                  <div key={pIdx} className="flex items-center gap-1 text-[11px]">
                                    {p.rewardKey?.itemId === 1 ? (
                                      <span className="text-amber-300 font-mono font-medium">
                                        {parseFloat(p.winCount?.value || '0').toLocaleString()} NESO
                                      </span>
                                    ) : (
                                      <span className="text-sky-300 flex items-center gap-1">
                                        <Package className="h-3 w-3" />
                                        {p.itemName || `Item #${p.rewardKey?.itemId}`} x{parseFloat(p.winCount?.value || '1')}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-400 text-right whitespace-nowrap">
                            {hist.clearInformations?.[0]?.clearedAt
                              ? new Date(hist.clearInformations[0].clearedAt).toLocaleTimeString('id-ID', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
