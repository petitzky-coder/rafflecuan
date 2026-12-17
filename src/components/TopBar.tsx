import React from 'react';
import { KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { ServerInfoItem } from '../types';

export type AppTab = 'overview' | 'history' | 'active' | 'neso_spend' | 'roi' | 'compare' | 'server';

interface TopBarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  serverInfo: ServerInfoItem[];
  onOpenApiKeyModal: () => void;
  onRefreshAll: () => void;
  isScanning: boolean;
  hasCustomKey: boolean;
}

const NAV_TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'overview', label: 'Ikhtisar' },
  { id: 'history', label: 'Riwayat' },
  { id: 'active', label: 'Aktif' },
  { id: 'neso_spend', label: 'NESO Spend' },
  { id: 'roi', label: 'Balik Modal' },
  { id: 'compare', label: 'Bandingkan' },
  { id: 'server', label: 'Server' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  setActiveTab,
  serverInfo,
  onOpenApiKeyModal,
  onRefreshAll,
  isScanning,
  hasCustomKey,
}) => {
  const ainServer = serverInfo.find((s) => s.worldId === 0 || s.worldName === 'Ain');
  const serverOnline = ainServer?.state === 'REWARD_SERVER_STATE_NORMAL';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800 bg-[#0b0f19]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-slate-950 font-bold shadow-sm">
            <svg
              className="w-5 h-5 fill-current"
              viewBox="0 0 24 24"
            >
              <path d="M12 2L9.5 8.5L2 9.5L7.5 14.5L6 22L12 18L18 22L16.5 14.5L22 9.5L14.5 8.5L12 2Z" />
            </svg>
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            MSU Raffle Tracker
          </span>
        </div>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden md:flex items-center gap-4 text-[13px] font-medium text-slate-300">
          {NAV_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                activeTab === tab.id
                  ? 'text-amber-400 font-semibold border-b-2 border-amber-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Primary Action & Info */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Server Indicator (Real status from API) */}
          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 font-mono">
            <span>Ain World</span>
            <span aria-hidden="true">·</span>
            <span className={serverOnline ? 'text-emerald-400' : 'text-amber-400'}>
              {serverOnline ? 'Server Normal' : 'Standby'}
            </span>
          </div>

          <button
            onClick={onOpenApiKeyModal}
            title="Pengaturan API Key"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {hasCustomKey ? (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>API Key</span>
          </button>

          <button
            onClick={onRefreshAll}
            disabled={isScanning}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-3.5 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 shadow-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Memindai...' : 'Sinkronisasi'}</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Tab Switcher */}
      <nav className="md:hidden flex items-center gap-4 overflow-x-auto border-t border-slate-800/80 px-4 py-2 text-xs font-medium">
        {NAV_TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === tab.id
                ? 'text-amber-400 font-semibold border-b border-amber-400'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </header>
  );
};
