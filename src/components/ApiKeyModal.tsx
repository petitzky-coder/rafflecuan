import React, { useState } from 'react';
import { X, KeyRound, RotateCcw, Check, Shield } from 'lucide-react';
import { getCustomApiKey, setCustomApiKey } from '../services/msuApi';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeyUpdated: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, onKeyUpdated }) => {
  const [apiKey, setApiKey] = useState(getCustomApiKey());
  const [isSaved, setIsSaved] = useState(false);

  if (!isOpen) return null;

  const defaultKeyPrefix = 'gw_linked_343_22c1e6...';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomApiKey(apiKey);
    setIsSaved(true);
    onKeyUpdated();
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 600);
  };

  const handleResetToDefault = () => {
    setApiKey('');
    setCustomApiKey('');
    setIsSaved(true);
    onKeyUpdated();
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f172a] p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Pengaturan MSU API Key</h3>
              <p className="text-xs text-slate-400">Header: x-nxopen-api-key</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              API Key Kustom
            </label>
            <input
              type="text"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={`Biarkan kosong untuk menggunakan default (${defaultKeyPrefix})`}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 px-3 font-mono text-xs text-slate-200 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Secara default, aplikasi menggunakan API key bawaan dari permintaan Anda. Anda dapat menggantinya jika ingin menggunakan key pengembang lain.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 flex items-start gap-2.5 text-xs text-slate-400">
            <Shield className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-300">Status Kunci Saat Ini</div>
              <div>
                {apiKey ? 'Menggunakan Kunci Kustom' : `Menggunakan Kunci Default (${defaultKeyPrefix})`}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleResetToDefault}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Gunakan Default</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-300 hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-1.5 text-xs font-semibold text-slate-950 transition-colors"
              >
                {isSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-slate-950" />
                    <span>Tersimpan</span>
                  </>
                ) : (
                  <span>Simpan</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
