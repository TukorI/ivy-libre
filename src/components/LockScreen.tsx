import React, { useState, useEffect } from 'react';
import { Delete, Lock, ShieldCheck, Fingerprint } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { verifyPin } from '../utils/pin';

interface LockScreenProps {
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlock }) => {
  const { data } = useWallet();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const lang = data.settings.language === 'de' ? 'de' : 'en';

  useEffect(() => {
    if (typeof window !== 'undefined' && window.PublicKeyCredential) {
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().then((available) => {
        setBiometricAvailable(Boolean(available));
      }).catch(() => {
        setBiometricAvailable(false);
      });
    }
  }, []);

  const handleBiometricUnlock = async () => {
    if (!window.PublicKeyCredential) return;
    try {
      setChecking(true);
      setError('');
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          timeout: 60000,
          userVerification: 'required',
        },
      });
      if (assertion) {
        onUnlock();
      }
    } catch {
      setError(lang === 'de' ? 'Biometrie abgebrochen oder nicht eingerichtet.' : 'Biometric unlock cancelled or not configured.');
    } finally {
      setChecking(false);
    }
  };

  const submitPin = async (candidate: string) => {
    if (!data.settings.pinHash || !data.settings.pinSalt) {
      onUnlock();
      return;
    }
    if (candidate.length < 4) {
      setError(lang === 'de' ? 'Mindestens 4 Ziffern eingeben.' : 'Enter at least 4 digits.');
      return;
    }
    setChecking(true);
    const ok = await verifyPin(candidate, data.settings.pinHash, data.settings.pinSalt);
    setChecking(false);
    if (ok) {
      setPin('');
      setError('');
      onUnlock();
    } else {
      setError(lang === 'de' ? 'Falscher PIN.' : 'Incorrect PIN.');
      setPin('');
    }
  };

  const handleDigit = (d: string) => {
    if (pin.length >= 8) return;
    setError('');
    setPin((prev) => prev + d);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#FAFAFC] dark:bg-[#09090A] px-4">
      <div className="w-full max-w-xs rounded-2xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-6 shadow-2xl space-y-5 text-center">
        <div className="mx-auto w-12 h-12 rounded-xl bg-[#5C3DF5]/12 text-[#5C3DF5] flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>

        <div>
          <h1 className="text-base font-bold text-[#09090A] dark:text-[#FAFAFC]">
            {data.settings.name || 'Ivy Libre'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {lang === 'de' ? 'Lokale PIN- oder Biometrie-Sperre' : 'Enter PIN or use Windows Hello / TouchID'}
          </p>
        </div>

        {biometricAvailable && (
          <button
            type="button"
            onClick={handleBiometricUnlock}
            disabled={checking}
            className="w-full py-2.5 px-4 rounded-xl border border-[#12B880]/40 bg-[#12B880]/10 text-[#12B880] text-xs font-bold hover:bg-[#12B880]/20 transition-colors flex items-center justify-center gap-2"
          >
            <Fingerprint className="w-4 h-4" />
            {lang === 'de' ? 'Mit Windows Hello / TouchID entsperren' : 'Unlock with Windows Hello / TouchID'}
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPin(pin);
          }}
          className="space-y-3"
        >
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => {
              setError('');
              setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
            }}
            placeholder="••••"
            autoFocus
            className="w-full text-center tracking-[0.4em] text-xl font-mono font-bold px-3 py-2.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A]"
          />

          {error && <p className="text-xs font-medium text-[#F53D3D]">{error}</p>}

          <div className="grid grid-cols-3 gap-2 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="py-2.5 rounded-lg border border-[#EBEBF0] dark:border-[#242428] text-sm font-mono font-bold hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin((p) => p.slice(0, -1))}
              aria-label="Backspace"
              className="py-2.5 rounded-lg border border-[#EBEBF0] dark:border-[#242428] flex items-center justify-center text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
            >
              <Delete className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="py-2.5 rounded-lg border border-[#EBEBF0] dark:border-[#242428] text-sm font-mono font-bold hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
            >
              0
            </button>
            <button
              type="submit"
              disabled={checking || pin.length < 4}
              className="py-2.5 rounded-lg bg-[#5C3DF5] text-white text-xs font-bold hover:bg-[#4D33CC] disabled:opacity-40 flex items-center justify-center gap-1"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
