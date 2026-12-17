import React from 'react';
import { Hourglass, Ticket, Shield, CheckCircle2 } from 'lucide-react';
import { CharacterScanResult } from '../types';

interface ActiveRafflesViewProps {
  characters: CharacterScanResult[];
}

export const ActiveRafflesView: React.FC<ActiveRafflesViewProps> = ({ characters }) => {
  const charactersWithActive = characters.filter((c) => (c.activeRaffles || []).length > 0);

  const totalActive = characters.reduce((acc, c) => acc + (c.activeRaffles?.length || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            Raffle Aktif & Partisipasi Sebelum Pengundian
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Menampilkan tiket dan partisipasi layer yang sedang aktif sebelum draw dilakukan oleh server MSU.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <span>Total Tiket Aktif:</span>
          <span className="font-bold text-amber-400 tabular-nums">{totalActive}</span>
        </div>
      </div>

      {charactersWithActive.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-12 text-center bg-slate-900/30">
          <Hourglass className="mx-auto h-10 w-10 text-slate-600 mb-3" />
          <h3 className="text-sm font-semibold text-slate-300">
            Tidak Ada Raffle Aktif Saat Ini
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Semua raffle sebelumnya telah diundi dan masuk ke Riwayat Raffle. Tiket baru akan muncul di sini setelah karakter menyelesaikan boss atau field raffle stage sebelum jam draw.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {charactersWithActive.map((char) => (
            <div
              key={char.characterAssetKey}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-slate-950 p-0.5 border border-slate-800 flex items-center justify-center">
                    {char.characterData?.imageUrl ? (
                      <img
                        src={char.characterData.imageUrl}
                        alt=""
                        className="h-full w-full object-contain pixelated"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Shield className="h-4 w-4 text-slate-500" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">{char.characterName}</h4>
                    <span className="text-[11px] text-slate-400">Lv.{char.characterData?.level || 1}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs font-mono text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                  <Ticket className="h-3 w-3" />
                  <span className="tabular-nums">{char.activeRaffles.length} Tiket</span>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                {char.activeRaffles.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between bg-slate-950/60 rounded-lg p-2.5 border border-slate-800/50 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-200">
                        {item.layerInfo?.layerName || `Layer #${item.layerId}`}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {item.layerInfo?.groupName || item.layerInfo?.layerType || 'Raffle Stage'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Terdaftar</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
