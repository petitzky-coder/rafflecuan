import React, { useState, useEffect } from 'react';
import { Search, RefreshCw, Copy, Check, ArrowRight } from 'lucide-react';

interface WalletBarProps {
  walletAddress: string;
  onApplyWallet: (address: string) => void;
  isScanning: boolean;
  scanProgressText?: string;
  scanProgressPercent?: number;
  totalCharactersFound?: number;
}

export const WalletBar: React.FC<WalletBarProps> = ({
  walletAddress,
  onApplyWallet,
  isScanning,
  scanProgressText,
  scanProgressPercent = 0,
  totalCharactersFound,
}) => {
  const [inputAddress, setInputAddress] = useState(walletAddress);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setInputAddress(walletAddress);
  }, [walletAddress]);

  const sampleWallets = [
    {
      label: 'Wallet Demo 1 (17 Karakter)',
      address: '0xC7D259cd57759307D33b2E77f33AC7AE6Fc9dd95',
    },
    {
      label: 'Wallet Demo 2',
      address: '0x55fdf2C32785314319DeCe80eD52371c4F3c3b91',
    },
  ];

  const handleCopy = () => {
    const target = inputAddress.trim() || walletAddress;
    if (!target) return;
    navigator.clipboard.writeText(target);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputAddress.trim();
    if (!clean) return;
    onApplyWallet(clean);
  };

  const handleSelectPreset = (addr: string) => {
    setInputAddress(addr);
    onApplyWallet(addr);
  };

  return (
    <div className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 shadow-lg backdrop-blur-sm">
      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Top row: Title & Demo Wallets */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-slate-200 text-sm">
              Masukkan Wallet
            </span>
            {totalCharactersFound !== undefined && totalCharactersFound > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-mono font-medium">
                  {totalCharactersFound} Karakter Terdeteksi
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-500 mr-1 hidden sm:inline">Contoh:</span>
            {sampleWallets.map((sample, idx) => (
              <button
                key={sample.address}
                type="button"
                onClick={() => handleSelectPreset(sample.address)}
                className={`text-xs px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  walletAddress.toLowerCase() === sample.address.toLowerCase()
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                    : 'border-slate-800 bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
                title={sample.label}
              >
                Wallet Demo {idx + 1}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar & Submit Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              value={inputAddress}
              onChange={(e) => setInputAddress(e.target.value)}
              placeholder="Masukkan alamat wallet EVM (0x...)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-2.5 pl-10 pr-10 font-mono text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 transition-colors"
            />
            {inputAddress && (
              <button
                type="button"
                onClick={handleCopy}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-200"
                title="Salin Alamat"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isScanning || !inputAddress.trim()}
            className="flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:from-amber-400 hover:to-orange-400 transition-all shadow-md hover:shadow-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {isScanning ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin text-slate-950" />
                <span>Memuat Wallet...</span>
              </>
            ) : (
              <>
                <span>Gunakan Wallet</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        {/* Live Scan Progress Indicator */}
        {isScanning && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>{scanProgressText || 'Memindai data wallet...'}</span>
              <span className="tabular-nums text-amber-400">{scanProgressPercent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300 ease-out"
                style={{ width: `${Math.max(5, scanProgressPercent)}%` }}
              />
            </div>
          </div>
        )}
      </form>
    </div>
  );
};
