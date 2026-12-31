import React, { useState, useEffect } from 'react';
import { Lock, ShieldCheck, Fingerprint, Delete, KeyRound } from 'lucide-react';
import { useWallet } from '../store/useWalletStore';
import { authenticateBiometricCredential, hashPin, verifyPin } from '../utils/pin';

interface LockScreenProps {
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlock }) => {
  const { data, isLocalVaultLocked, unlockEncryptedLocalVault, updateSettings } = useWallet();
  const lang = data.settings.language === 'de' ? 'de' : 'en';
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const hasEnrolledBiometrics = Boolean(data.settings.webauthnCredentialId);
  // If local AES-256-GCM vault is still encrypted on cold reload, the PIN is needed once to derive the decryption key
  const canUseBiometricNow = hasEnrolledBiometrics && !isLocalVaultLocked;

  const tryBiometricUnlock = async () => {
    if (!data.settings.webauthnCredentialId) return;
    setError('');
    setChecking(true);
    try {
      const ok = await authenticateBiometricCredential(data.settings.webauthnCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setError(lang === 'de' ? 'Biometrie abgebrochen. Bitte PIN eingeben.' : 'Biometrics cancelled. Please enter your PIN.');
      }
    } catch {
      setError(
        lang === 'de'
          ? 'Biometrie nicht verfügbar oder abgebrochen. Bitte PIN eingeben.'
          : 'Biometrics unavailable or cancelled. Please enter your PIN.'
      );
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (d: string) => {
    if (checking || pin.length >= 8) return;
    setError('');
    setPin((p) => p + d);
  };

  const handleBackspace = () => {
    if (checking) return;
    setError('');
    setPin((p) => p.slice(0, -1));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!data.settings.pinHash || !data.settings.pinSalt) {
      onUnlock();
      return;
    }
    if (!pin) return;
    setChecking(true);
    setError('');
    try {
      if (isLocalVaultLocked) {
        const decrypted = await unlockEncryptedLocalVault(pin);
        if (decrypted) {
          setPin('');
          onUnlock();
        } else {
          setError(lang === 'de' ? 'Falsche PIN — Tresor konnte nicht entschlüsselt werden.' : 'Incorrect PIN — could not decrypt local vault.');
          setPin('');
        }
        return;
      }

      const ok = await verifyPin(pin, data.settings.pinHash, data.settings.pinSalt, data.settings.pinAlgorithm);
      if (ok) {
        // Transparently upgrade legacy SHA-256 PIN hashes to PBKDF2-SHA256 on first unlock
        if (data.settings.pinAlgorithm !== 'pbkdf2-sha256') {
          const upgraded = await hashPin(pin);
          updateSettings({
            pinHash: upgraded.hash,
            pinSalt: upgraded.salt,
            pinAlgorithm: upgraded.algorithm,
          });
        }
        setPin('');
        onUnlock();
      } else {
        setError(lang === 'de' ? 'Falsche PIN. Bitte erneut versuchen.' : 'Incorrect PIN. Please try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  // Support physical keyboard entry for desktop users
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length >= 4 && !checking) {
        e.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, checking, isLocalVaultLocked]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#FAFAFC] dark:bg-[#09090A] p-6">
      <div className="w-full max-w-sm rounded-2xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-6 text-center shadow-xl">
        <div className="mx-auto w-12 h-12 rounded-xl bg-[#5C3DF5]/12 text-[#5C3DF5] flex items-center justify-center">
          {isLocalVaultLocked ? <KeyRound className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-[#09090A] dark:text-[#FAFAFC]">
          {isLocalVaultLocked
            ? lang === 'de'
              ? 'Verschlüsselter Tresor'
              : 'Encrypted Vault Locked'
            : lang === 'de'
            ? 'Ivy Libre ist gesperrt'
            : 'Ivy Libre is Locked'}
        </h1>
        <p className="mt-1 text-xs text-[#74747A]">
          {isLocalVaultLocked
            ? lang === 'de'
              ? 'Gib deine lokale PIN ein, um den AES-256-GCM Tresor zu entschlüsseln.'
              : 'Enter your local PIN to decrypt your AES-256-GCM vault.'
            : lang === 'de'
            ? 'Gib deine lokale PIN ein oder nutze deinen registrierten Passkey.'
            : 'Enter your local PIN or use your registered passkey.'}
        </p>

        {/* PIN Dots */}
        <div className="mt-5 flex items-center justify-center gap-2.5 h-8">
          {Array.from({ length: Math.max(6, Math.min(8, pin.length)) }, (_, idx) => (
            <span
              key={idx}
              className={`w-3 h-3 rounded-full transition-all ${
                idx < pin.length ? 'bg-[#5C3DF5] scale-110' : 'bg-[#EBEBF0] dark:bg-[#2A2A2E]'
              }`}
            />
          ))}
        </div>

        {error && <p className="mt-2 text-xs font-semibold text-[#F53D3D]">{error}</p>}

        {/* Numeric Keypad */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={checking}
              onClick={() => handleDigit(digit)}
              className="h-12 rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-base font-bold font-mono text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#1C1C1F] active:scale-95 transition-all"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            onClick={tryBiometricUnlock}
            disabled={!canUseBiometricNow || checking}
            title={
              !hasEnrolledBiometrics
                ? lang === 'de'
                  ? 'Passkey zuerst in den Einstellungen registrieren'
                  : 'Register a passkey in Settings first'
                : isLocalVaultLocked
                ? lang === 'de'
                  ? 'Nach Neustart einmal PIN zur Tresor-Entschlüsselung nötig'
                  : 'PIN required once after reload to decrypt local vault'
                : lang === 'de'
                ? 'Mit TouchID / FaceID / Windows Hello entsperren'
                : 'Unlock with TouchID / FaceID / Windows Hello'
            }
            className="h-12 rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-[#5C3DF5] flex items-center justify-center hover:bg-[#5C3DF5]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            <Fingerprint className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={checking}
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-base font-bold font-mono text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#1C1C1F] active:scale-95 transition-all"
          >
            0
          </button>

          <button
            type="button"
            disabled={checking}
            onClick={handleBackspace}
            aria-label="Backspace"
            className="h-12 rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-[#74747A] flex items-center justify-center hover:bg-[#EBEBF0]/70 dark:hover:bg-[#1C1C1F] active:scale-95 transition-all"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={pin.length < 4 || checking}
          className="mt-4 w-full py-2.5 rounded-xl bg-[#5C3DF5] text-white text-sm font-semibold hover:bg-[#4D33CC] disabled:opacity-40 transition-colors"
        >
          {checking
            ? lang === 'de'
              ? 'Prüfe…'
              : 'Verifying…'
            : lang === 'de'
            ? 'Entsperren'
            : 'Unlock'}
        </button>

        {canUseBiometricNow && (
          <button
            type="button"
            onClick={tryBiometricUnlock}
            disabled={checking}
            className="mt-2.5 w-full py-2 rounded-xl border border-[#5C3DF5]/30 bg-[#5C3DF5]/5 text-[#5C3DF5] text-xs font-semibold hover:bg-[#5C3DF5]/10 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Fingerprint className="w-4 h-4" />
            {lang === 'de'
              ? `Mit Biometrie entsperren (${data.settings.webauthnLabel || 'Passkey'})`
              : `Unlock with Biometrics (${data.settings.webauthnLabel || 'Passkey'})`}
          </button>
        )}

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#74747A]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#12B880]" />
          <span>
            {isLocalVaultLocked
              ? lang === 'de'
                ? 'AES-256-GCM Tresor · PBKDF2-SHA256 · 100 % lokal'
                : 'AES-256-GCM Vault · PBKDF2-SHA256 · 100% local'
              : lang === 'de'
              ? 'PBKDF2-SHA256 PIN-Schutz · 100 % lokal'
              : 'PBKDF2-SHA256 PIN protection · 100% local'}
          </span>
        </div>
      </div>
    </div>
  );
};
