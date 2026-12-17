import React, { useState, useEffect } from 'react';
import { Server, Globe, Search, Layers, ShieldAlert, Sparkles } from 'lucide-react';
import { ServerInfoItem, LayerInfo } from '../types';
import { fetchLayerStatic } from '../services/msuApi';

interface ServerLayerExplorerProps {
  serverInfo: ServerInfoItem[];
}

export const ServerLayerExplorer: React.FC<ServerLayerExplorerProps> = ({ serverInfo }) => {
  const [layers, setLayers] = useState<LayerInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'boss' | 'field' | 'contents'>('boss');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let mounted = true;
    async function loadLayers() {
      setIsLoading(true);
      const data = await fetchLayerStatic();
      if (mounted) {
        setLayers(data);
        setIsLoading(false);
      }
    }
    loadLayers();
    return () => {
      mounted = false;
    };
  }, []);

  const filteredLayers = layers.filter((l) => {
    if (filterType === 'boss' && !l.layerType.includes('BOSS')) return false;
    if (filterType === 'field' && !l.layerType.includes('FIELD')) return false;
    if (filterType === 'contents' && !l.layerType.includes('CONTENTS')) return false;

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchName = l.layerName.toLowerCase().includes(term);
      const matchBoss = (l.bossName || '').toLowerCase().includes(term);
      const matchGroup = (l.groupName || '').toLowerCase().includes(term);
      if (!matchName && !matchBoss && !matchGroup) return false;
    }

    return true;
  });

  return (
    <div className="space-y-6">
      {/* Server Status Header */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Server className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white uppercase tracking-wider text-[11px]">
            Status Server & Dunia MapleStory Universe (MSN)
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {serverInfo.map((srv) => (
            <div
              key={srv.worldId}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3"
            >
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400">
                  <Globe className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">World {srv.worldName}</div>
                  <div className="text-[11px] text-slate-500 font-mono">World ID: {srv.worldId}</div>
                </div>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20">
                  {srv.state === 'REWARD_SERVER_STATE_NORMAL' ? 'Normal / Online' : srv.state}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Layer Catalog */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              Katalog Drop Layer & Hadiah ({layers.length} Total Layer)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Referensi layer resmi MSU tempat tiket raffle diperoleh dari Boss, Field hunting, dan Konten khusus.
            </p>
          </div>

          {/* Type Filter Controls */}
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg self-start sm:self-auto">
            {[
              { id: 'boss', label: 'Boss' },
              { id: 'field', label: 'Field' },
              { id: 'contents', label: 'Konten' },
              { id: 'all', label: 'Semua' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilterType(tab.id as any)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterType === tab.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative max-w-sm">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari boss atau nama layer..."
            className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-9 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        {/* Layer Grid */}
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <Sparkles className="h-4 w-4 animate-spin text-amber-400" />
            <span>Memuat data layer resmi...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredLayers.map((layer) => (
              <div
                key={layer.layerId}
                className="rounded-lg border border-slate-800/80 bg-slate-950/70 p-3 hover:border-slate-700 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-slate-100 text-sm">
                    {layer.layerName}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    #{layer.layerId}
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                  {layer.bossName && (
                    <span className="text-amber-400">Boss: {layer.bossName}</span>
                  )}
                  {layer.difficulty && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300">
                        {layer.difficulty.replace('DIFFICULTY_', '')}
                      </span>
                    </>
                  )}
                  {layer.groupName && (
                    <span className="text-slate-400 truncate">{layer.groupName}</span>
                  )}
                </div>

                {layer.minLevel !== undefined && layer.minLevel > 0 && (
                  <div className="mt-1 text-[10px] text-slate-500 font-mono">
                    Min. Level: {layer.minLevel}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
