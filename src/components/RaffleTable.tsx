import React, { useState, useMemo } from 'react';
import { Search, Download, FileJson, ArrowUpDown, Coins, Package, CheckCircle2, XCircle, Gem } from 'lucide-react';
import { RaffleHistoryEvent } from '../types';

interface RaffleTableProps {
  events: RaffleHistoryEvent[];
  selectedCharacterName?: string;
  onClearCharacterFilter?: () => void;
  onSelectCharacterName?: (name: string) => void;
  availableCharacters: string[];
}

export const RaffleTable: React.FC<RaffleTableProps> = ({
  events,
  selectedCharacterName,
  onClearCharacterFilter,
  onSelectCharacterName,
  availableCharacters,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'win' | 'claimable' | 'claimed' | 'lose'>('all');
  const [layerTypeFilter, setLayerTypeFilter] = useState<'all' | 'boss' | 'field' | 'contents'>('all');
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Filter & Search Logic
  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      // 1. Character Filter
      if (selectedCharacterName && e.characterName !== selectedCharacterName) {
        return false;
      }

      // 2. Status Filter
      const upperState = (e.state || '').toUpperCase();
      const hasWonPrizes = (e.prizes || []).some(
        (p) => parseFloat(p.winCount?.value || '0') > 0
      );
      const isWin =
        upperState.includes('WIN') ||
        upperState.includes('CLAIM') ||
        hasWonPrizes;

      if (statusFilter === 'win') {
        if (!isWin) return false;
      } else if (statusFilter === 'claimable') {
        if (!upperState.includes('CLAIMABLE')) return false;
      } else if (statusFilter === 'claimed') {
        if (!upperState.includes('CLAIMED')) return false;
      } else if (statusFilter === 'lose') {
        if (!upperState.includes('LOSE')) return false;
      }

      // 3. Layer Type Filter
      if (layerTypeFilter !== 'all') {
        const type = e.layerInfo?.layerType || '';
        if (layerTypeFilter === 'boss' && !type.includes('BOSS')) return false;
        if (layerTypeFilter === 'field' && !type.includes('FIELD')) return false;
        if (layerTypeFilter === 'contents' && !type.includes('CONTENTS')) return false;
      }

      // 4. Search Filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const charMatch = e.characterName.toLowerCase().includes(term);
        const layerMatch = (e.layerInfo?.layerName || '').toLowerCase().includes(term);
        const bossMatch = (e.layerInfo?.bossName || '').toLowerCase().includes(term);
        const prizeMatch = (e.prizes || []).some((p) => (p.itemName || '').toLowerCase().includes(term));
        if (!charMatch && !layerMatch && !bossMatch && !prizeMatch) {
          return false;
        }
      }

      return true;
    });
  }, [events, selectedCharacterName, statusFilter, layerTypeFilter, searchTerm]);

  // Sort by date
  const sortedEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => {
      const timeA = new Date(a.raffledAt || 0).getTime();
      const timeB = new Date(b.raffledAt || 0).getTime();
      return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
    });
  }, [filteredEvents, sortOrder]);

  // Pagination
  const totalPages = Math.ceil(sortedEvents.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedEvents = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return sortedEvents.slice(start, start + pageSize);
  }, [sortedEvents, safeCurrentPage, pageSize]);

  // Export to CSV
  const handleExportCSV = () => {
    if (sortedEvents.length === 0) return;
    const headers = [
      'Tanggal Draw (UTC)',
      'Nama Karakter',
      'Layer / Boss',
      'Tipe Layer',
      'Status',
      'Hadiah / Prizes',
      'NESO Dimenangkan',
      'Waktu Clear',
      'Masa Klaim Mulai',
      'Masa Klaim Berakhir',
    ];

    const rows = sortedEvents.map((e) => {
      let nesoAmount = 0;
      const prizeNames: string[] = [];
      for (const p of e.prizes || []) {
        const val = parseFloat(p.winCount?.value || '0');
        if (val > 0) {
          if (p.rewardKey?.itemId === 1) {
            nesoAmount += val;
          } else if (p.rewardKey?.itemId === 1000) {
            prizeNames.push(`Power Crystal x${val}`);
          } else {
            prizeNames.push(`${p.itemName || `Item #${p.rewardKey?.itemId}`} x${val}`);
          }
        }
      }

      const clearedAt = e.clearInformations?.[0]?.clearedAt || '';

      return [
        `"${e.raffledAt || ''}"`,
        `"${e.characterName || ''}"`,
        `"${e.layerInfo?.layerName || `Layer #${e.layerId}`}"`,
        `"${e.layerInfo?.layerType || 'N/A'}"`,
        `"${e.state || ''}"`,
        `"${prizeNames.join('; ')}"`,
        nesoAmount,
        `"${clearedAt}"`,
        `"${e.claimStartAt || ''}"`,
        `"${e.expireAt || ''}"`,
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `msu_raffle_history_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export to JSON
  const handleExportJSON = () => {
    if (sortedEvents.length === 0) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(sortedEvents, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `msu_raffle_history_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const formatDateTime = (isoString?: string) => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="space-y-4">
      {/* Table Header Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari karakter, boss, drop item..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2 pl-9 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {/* Action buttons (CSV & JSON Export) */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleExportCSV}
              disabled={sortedEvents.length === 0}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor CSV</span>
            </button>
            <button
              onClick={handleExportJSON}
              disabled={sortedEvents.length === 0}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>Ekspor JSON</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Segmented Control */}
            <div className="flex items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg">
              <span className="px-2 text-slate-500 hidden sm:inline">Status:</span>
              {[
                { id: 'all', label: 'Semua Status' },
                { id: 'win', label: 'Semua Menang' },
                { id: 'claimable', label: 'Siap Klaim' },
                { id: 'claimed', label: 'Klaim Sukses' },
                { id: 'lose', label: 'Miss (Kalah)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setStatusFilter(tab.id as any);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Layer Type Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-lg">
              <span className="px-2 text-slate-500 hidden sm:inline">Tipe:</span>
              {[
                { id: 'all', label: 'Semua Tipe' },
                { id: 'boss', label: 'Boss' },
                { id: 'field', label: 'Field' },
                { id: 'contents', label: 'Konten' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setLayerTypeFilter(tab.id as any);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                    layerTypeFilter === tab.id
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Character Selector Filter */}
            {availableCharacters.length > 0 && onSelectCharacterName && (
              <select
                value={selectedCharacterName || ''}
                onChange={(e) => {
                  if (e.target.value) {
                    onSelectCharacterName(e.target.value);
                  } else if (onClearCharacterFilter) {
                    onClearCharacterFilter();
                  }
                  setCurrentPage(1);
                }}
                className="rounded-lg border border-slate-800 bg-slate-950/80 py-1.5 px-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">Semua Karakter ({availableCharacters.length})</option>
                {availableCharacters.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Active Character Filter Indicator */}
          {selectedCharacterName && onClearCharacterFilter && (
            <div className="flex items-center gap-2 text-amber-300 font-mono">
              <span>Filter: {selectedCharacterName}</span>
              <button
                onClick={onClearCharacterFilter}
                className="underline text-slate-400 hover:text-white"
              >
                Reset
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main High-Density Data Grid */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60 shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-medium">
              <th className="py-3 px-4 whitespace-nowrap">
                <button
                  onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
                  className="flex items-center gap-1 hover:text-white transition-colors"
                >
                  <span>Waktu Draw</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="py-3 px-4 whitespace-nowrap">Karakter</th>
              <th className="py-3 px-4 whitespace-nowrap">Layer / Boss</th>
              <th className="py-3 px-4 whitespace-nowrap">Status Hasil</th>
              <th className="py-3 px-4 whitespace-nowrap">Hadiah Diperoleh</th>
              <th className="py-3 px-4 whitespace-nowrap">Waktu Clear</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Masa Berlaku</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-300">
            {paginatedEvents.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-500">
                  Tidak ada riwayat raffle yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              paginatedEvents.map((evt, idx) => {
                const isWin = evt.state?.includes('WIN') || evt.state?.includes('CLAIMED');
                const isClaimed = evt.state?.includes('CLAIMED');

                // Extract prizes
                const wonPrizes = (evt.prizes || []).filter(
                  (p) => parseFloat(p.winCount?.value || '0') > 0
                );
                const nesoPrize = wonPrizes.find((p) => p.rewardKey?.itemId === 1);
                const powerCrystalPrize = wonPrizes.find((p) => p.rewardKey?.itemId === 1000);
                const itemPrizes = wonPrizes.filter(
                  (p) => p.rewardKey?.itemId !== 1 && p.rewardKey?.itemId !== 1000
                );

                return (
                  <tr
                    key={idx}
                    className="hover:bg-slate-800/40 transition-colors h-11"
                  >
                    {/* Waktu Draw */}
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-400">
                      {formatDateTime(evt.raffledAt)}
                    </td>

                    {/* Karakter */}
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium text-white">
                      <div className="flex items-center gap-2">
                        {evt.characterImage && (
                          <img
                            src={evt.characterImage}
                            alt=""
                            className="h-6 w-6 object-contain pixelated shrink-0"
                            referrerPolicy="no-referrer"
                            onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                          />
                        )}
                        <span>{evt.characterName}</span>
                      </div>
                    </td>

                    {/* Layer / Boss */}
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="font-medium text-slate-200">
                          {evt.layerInfo?.layerName || `Layer #${evt.layerId}`}
                        </span>
                        {evt.layerInfo?.groupName && (
                          <span className="text-[10px] text-slate-500">
                            {evt.layerInfo.groupName}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Status Hasil */}
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-medium">
                        {evt.state?.includes('CLAIMED') ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            <span className="text-emerald-400">Klaim Sukses</span>
                          </>
                        ) : evt.state?.includes('CLAIMABLE') ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            <span className="text-amber-400 font-semibold">Siap Diklaim</span>
                          </>
                        ) : evt.state?.includes('WIN') || wonPrizes.length > 0 ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            <span className="text-amber-400">Menang</span>
                          </>
                        ) : evt.state?.includes('EXPIRED') ? (
                          <>
                            <XCircle className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            <span className="text-slate-400">Kedaluwarsa</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            <span className="text-slate-500">Miss (Kalah)</span>
                          </>
                        )}
                      </div>
                    </td>

                    {/* Hadiah Diperoleh */}
                    <td className="py-2.5 px-4">
                      {wonPrizes.length === 0 ? (
                        <span className="text-slate-600">—</span>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {nesoPrize && (
                            <div className="flex items-center gap-1 text-amber-300 font-mono font-medium whitespace-nowrap">
                              <Coins className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              <span className="tabular-nums">
                                {parseFloat(nesoPrize.winCount?.value || '0').toLocaleString()} NESO
                              </span>
                            </div>
                          )}
                          {powerCrystalPrize && (
                            <div className="flex items-center gap-1 text-cyan-300 font-mono font-medium whitespace-nowrap">
                              <Gem className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                              <span className="tabular-nums">
                                {parseFloat(powerCrystalPrize.winCount?.value || '0').toLocaleString()} Power Crystal
                              </span>
                            </div>
                          )}
                          {itemPrizes.map((p, pIdx) => (
                            <div
                              key={pIdx}
                              className="flex items-center gap-1.5 text-sky-300 whitespace-nowrap"
                            >
                              {p.iconImageUrl ? (
                                <img
                                  src={p.iconImageUrl}
                                  alt=""
                                  className="h-4 w-4 object-contain pixelated shrink-0"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                                />
                              ) : (
                                <Package className="h-3 w-3 text-sky-400 shrink-0" />
                              )}
                              <span>
                                {p.itemName || `Item #${p.rewardKey?.itemId}`} x{parseFloat(p.winCount?.value || '1')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>

                    {/* Waktu Clear */}
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatDateTime(evt.clearInformations?.[0]?.clearedAt)}
                    </td>

                    {/* Masa Berlaku */}
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 text-right whitespace-nowrap">
                      {evt.expireAt ? (
                        <span title={`Berakhir: ${formatDateTime(evt.expireAt)}`}>
                          s/d {new Date(evt.expireAt).toLocaleDateString('id-ID', { month: 'short', day: 'numeric' })}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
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
            <option value={100}>100 baris</option>
          </select>
          <span>dari {sortedEvents.length.toLocaleString()} total riwayat</span>
        </div>

        <div className="flex items-center gap-1 font-mono">
          <button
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
            onClick={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
            disabled={safeCurrentPage >= totalPages}
            className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            Selanjutnya
          </button>
        </div>
      </div>
    </div>
  );
};
