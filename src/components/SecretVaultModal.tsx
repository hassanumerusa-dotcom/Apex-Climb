import React, { useState } from 'react';
import { Coins, LockOpen, Sparkles, X } from 'lucide-react';

interface SecretVaultModalProps {
  currentCoins: number;
  onClaimCoins: (amount: number) => void;
  onClose: () => void;
}

const PRESET_AMOUNTS = [50_000, 250_000, 1_000_000, 5_000_000];

export const SecretVaultModal: React.FC<SecretVaultModalProps> = ({
  currentCoins,
  onClaimCoins,
  onClose,
}) => {
  const [rawAmount, setRawAmount] = useState('1000000');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedToast, setClaimedToast] = useState<number | null>(null);

  const parsedAmount = Math.floor(Number(rawAmount.replace(/[^0-9]/g, '')));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Enter any positive coin amount.');
      return;
    }
    const safeAmount = Math.min(999_999_999, parsedAmount);
    setErrorMsg(null);
    onClaimCoins(safeAmount);
    setClaimedToast(safeAmount);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-gradient-to-b from-slate-900 via-slate-900 to-amber-950/40 p-5 sm:p-6 shadow-2xl shadow-amber-950/60">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/50 bg-amber-500/15 text-amber-300">
              <LockOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-400">
                <Sparkles className="h-3.5 w-3.5" />
                Hidden Vault Discovered
              </div>
              <h2 className="text-xl font-black text-white tracking-tight">
                Ancient Coin Altar
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            aria-label="Exit Secret Vault"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-300 leading-relaxed">
          You unlocked the hidden countryside chamber. Enter any coin amount below to receive it directly into your bank.
        </p>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/25 bg-slate-950/70 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Current Balance
          </span>
          <span className="flex items-center gap-1.5 text-lg font-black tabular-nums text-amber-300">
            <Coins className="h-4 w-4 text-amber-400" />
            {currentCoins.toLocaleString()}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="secret-coin-input"
              className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5"
            >
              Coin Amount
            </label>
            <input
              id="secret-coin-input"
              type="text"
              inputMode="numeric"
              value={rawAmount}
              onChange={(e) => {
                setRawAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 9));
                setErrorMsg(null);
              }}
              placeholder="Enter any amount (e.g. 1000000)"
              className="w-full rounded-xl border border-amber-400/40 bg-slate-950 px-4 py-3 text-lg font-extrabold tabular-nums text-amber-200 placeholder-slate-500 focus:border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PRESET_AMOUNTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setRawAmount(String(preset));
                  setErrorMsg(null);
                }}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-bold text-amber-200 hover:border-amber-400/60 hover:bg-slate-800 transition whitespace-nowrap"
              >
                +{preset.toLocaleString()}
              </button>
            ))}
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-rose-400">{errorMsg}</p>
          )}

          {claimedToast !== null && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
              Granted +{claimedToast.toLocaleString()} coins to your balance!
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 px-4 py-3 text-sm font-black uppercase tracking-wide text-slate-950 shadow-lg shadow-amber-500/25 hover:brightness-105 active:scale-[0.99] transition"
            >
              Claim Coins
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold text-slate-200 hover:bg-slate-700 transition whitespace-nowrap"
            >
              Exit Vault
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
