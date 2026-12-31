import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudDownload, CloudUpload, Download, Lock, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import type { IvyWalletData } from '../types';
import { useWallet } from '../store/useWalletStore';
import { decryptVault, encryptVault, sanitizeWalletForPortableVault } from '../utils/crypto';
import { downloadFile } from '../utils/csv';
import { formatShortDate } from '../utils/format';
import {
  computeSyncDiffSummary,
  downloadEncryptedWebDav,
  testWebDavConnection,
  uploadEncryptedWebDav,
  type SyncDiffSummary,
} from '../utils/webdav';
import { useT } from '../i18n/translations';

const MIN_CLOUD_PASSPHRASE_LENGTH = 8;

function getPassphraseStrength(pass: string): 'empty' | 'weak' | 'fair' | 'strong' {
  if (!pass) return 'empty';
  let score = 0;
  if (pass.length >= 8) score++;
  if (pass.length >= 14) score++;
  if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score++;
  if (/\d/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;
  if (pass.length < 8 || score <= 2) return 'weak';
  if (score <= 3) return 'fair';
  return 'strong';
}

function isInsecureRemoteHttp(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!/^http:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1';
  } catch {
    return true;
  }
}

export const SyncView: React.FC = () => {
  const {
    data,
    hasUnsyncedChanges,
    isDemoMode,
    exitDemoMode,
    updateSettings,
    replaceAllData,
    mergeRemoteData,
    notify,
  } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';
  const webdav = data.settings.webdav ?? { url: '', username: '', filename: 'ivy-libre-vault.ivye2ee' };

  const [url, setUrl] = useState(webdav.url);
  const [username, setUsername] = useState(webdav.username);
  const [filename, setFilename] = useState(webdav.filename || 'ivy-libre-vault.ivye2ee');
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [mergeMode, setMergeMode] = useState<'merge' | 'replace'>('merge');
  const [pendingRemote, setPendingRemote] = useState<{
    remoteData: IvyWalletData;
    diff: SyncDiffSummary;
    updatedAt: string;
  } | null>(null);
  const vaultFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setUrl(webdav.url);
    setUsername(webdav.username);
    setFilename(webdav.filename || 'ivy-libre-vault.ivye2ee');
  }, [webdav.url, webdav.username, webdav.filename]);

  const strength = getPassphraseStrength(passphrase);
  const insecureHttp = isInsecureRemoteHttp(url);

  const saveConnectionConfig = () => {
    updateSettings({
      webdav: {
        ...webdav,
        url: url.trim(),
        username: username.trim(),
        filename: filename.trim() || 'ivy-libre-vault.ivye2ee',
      },
    });
  };

  const handleTest = async () => {
    if (!isDemoMode) {
      saveConnectionConfig();
    }
    setBusy(true);
    const res = await testWebDavConnection(url, username, password);
    setStatusMessage(res.message);
    notify(res.message, res.ok ? 'success' : 'error');
    setBusy(false);
  };

  const handlePushWebDav = async () => {
    if (isDemoMode) {
      notify(
        isDe
          ? 'In der Demo-Sandbox ist Cloud-Push gesperrt, damit dein echter Tresor nicht überschrieben wird.'
          : 'Cloud push is disabled in Demo Sandbox to protect your real vault.',
        'error'
      );
      return;
    }
    if (!url.trim()) {
      notify(isDe ? 'Bitte zuerst eine WebDAV- / Nextcloud-URL eingeben' : 'Enter a WebDAV / Nextcloud URL first', 'error');
      return;
    }
    if (!passphrase || passphrase.length < MIN_CLOUD_PASSPHRASE_LENGTH) {
      notify(
        isDe
          ? `Bitte ein sicheres Tresor-Passwort (mind. ${MIN_CLOUD_PASSPHRASE_LENGTH} Zeichen) eingeben`
          : `Enter a strong encryption passphrase (min. ${MIN_CLOUD_PASSPHRASE_LENGTH} characters)`,
        'error'
      );
      return;
    }
    saveConnectionConfig();
    setBusy(true);
    try {
      const portable = sanitizeWalletForPortableVault(data);
      const encrypted = await encryptVault(portable, passphrase);
      await uploadEncryptedWebDav({
        baseUrl: url,
        username,
        password,
        filename,
        encryptedPayload: encrypted,
      });
      const nowIso = new Date().toISOString();
      updateSettings({
        webdav: {
          url: url.trim(),
          username: username.trim(),
          filename: filename.trim() || 'ivy-libre-vault.ivye2ee',
          lastSyncAt: nowIso,
        },
      });
      const timeLabel = new Date(nowIso).toLocaleTimeString(isDe ? 'de-DE' : 'en-US');
      setStatusMessage(
        isDe
          ? `Verschlüsselter Stand hochgeladen um ${timeLabel}`
          : `Encrypted snapshot uploaded at ${timeLabel}`
      );
      notify(isDe ? 'Verschlüsselten Tresor auf WebDAV hochgeladen' : 'Encrypted vault pushed to WebDAV', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : isDe ? 'WebDAV-Upload fehlgeschlagen' : 'WebDAV upload failed';
      setStatusMessage(msg);
      notify(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePullWebDav = async () => {
    if (isDemoMode) {
      notify(
        isDe ? 'Bitte erst die Demo-Sandbox beenden, bevor du deinen Tresor abrufst.' : 'Exit Demo Sandbox before pulling your real vault.',
        'error'
      );
      return;
    }
    if (!url.trim()) {
      notify(isDe ? 'Bitte zuerst eine WebDAV- / Nextcloud-URL eingeben' : 'Enter a WebDAV / Nextcloud URL first', 'error');
      return;
    }
    if (!passphrase || passphrase.length < 4) {
      notify(isDe ? 'Bitte dein Entschlüsselungs-Passwort eingeben' : 'Enter your decryption passphrase', 'error');
      return;
    }
    saveConnectionConfig();
    setBusy(true);
    try {
      const encrypted = await downloadEncryptedWebDav({
        baseUrl: url,
        username,
        password,
        filename,
      });
      const { data: remoteData, updatedAt } = await decryptVault(encrypted, passphrase);
      const diff = computeSyncDiffSummary(data, remoteData);
      setPendingRemote({ remoteData, diff, updatedAt });
      setStatusMessage(
        isDe
          ? `Remote-Tresor entschlüsselt (${formatShortDate(updatedAt, lang)}) — Änderungen unten prüfen.`
          : `Remote vault decrypted (${formatShortDate(updatedAt, lang)}) — review changes below.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : isDe ? 'WebDAV-Abruf fehlgeschlagen' : 'WebDAV sync failed';
      setStatusMessage(msg);
      notify(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmApplyRemote = () => {
    if (!pendingRemote || isDemoMode) return;
    if (mergeMode === 'merge') {
      mergeRemoteData(pendingRemote.remoteData);
    } else {
      replaceAllData(pendingRemote.remoteData);
    }
    updateSettings({
      webdav: {
        url: url.trim(),
        username: username.trim(),
        filename: filename.trim() || 'ivy-libre-vault.ivye2ee',
        lastSyncAt: new Date().toISOString(),
      },
    });
    setPendingRemote(null);
  };

  const handleExportEncryptedFile = async () => {
    if (isDemoMode) {
      notify(
        isDe ? 'Demo-Daten können nicht als persönlicher E2EE-Tresor exportiert werden.' : 'Exit Demo Sandbox before exporting your encrypted vault.',
        'error'
      );
      return;
    }
    if (!passphrase || passphrase.length < MIN_CLOUD_PASSPHRASE_LENGTH) {
      notify(
        isDe
          ? `Bitte oben zuerst ein sicheres Tresor-Passwort (mind. ${MIN_CLOUD_PASSPHRASE_LENGTH} Zeichen) eingeben`
          : `Enter a strong encryption passphrase (min. ${MIN_CLOUD_PASSPHRASE_LENGTH} characters) above first`,
        'error'
      );
      return;
    }
    try {
      const portable = sanitizeWalletForPortableVault(data);
      const encrypted = await encryptVault(portable, passphrase);
      downloadFile(
        encrypted,
        `ivy-libre-vault-${new Date().toISOString().slice(0, 10)}.ivye2ee`,
        'application/json'
      );
      notify(isDe ? 'Verschlüsselten Tresor (.ivye2ee) heruntergeladen' : 'Encrypted .ivye2ee vault downloaded', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : isDe ? 'Verschlüsselung fehlgeschlagen' : 'Encryption failed', 'error');
    }
  };

  const handleImportEncryptedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isDemoMode) {
      notify(
        isDe ? 'Bitte erst die Demo-Sandbox beenden, um einen Tresor zu importieren.' : 'Exit Demo Sandbox before importing an encrypted vault.',
        'error'
      );
      return;
    }
    if (!passphrase || passphrase.length < 4) {
      notify(
        isDe
          ? 'Bitte oben zuerst dein Entschlüsselungs-Passwort eingeben'
          : 'Enter your decryption passphrase above before importing an .ivye2ee file',
        'error'
      );
      return;
    }
    try {
      const raw = await file.text();
      const { data: remoteData, updatedAt } = await decryptVault(raw, passphrase);
      const diff = computeSyncDiffSummary(data, remoteData);
      setPendingRemote({ remoteData, diff, updatedAt });
    } catch (err) {
      notify(err instanceof Error ? err.message : isDe ? 'Entschlüsselung fehlgeschlagen' : 'Decryption failed', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
          {isDe ? 'Ende-zu-Ende-verschlüsselter Sync' : 'End-to-End Encrypted Sync'}
        </h1>
        <p className="text-xs text-[#74747A] mt-0.5">
          {isDe
            ? 'Client-seitige AES-256-GCM Verschlüsselung (PBKDF2-SHA256), bevor ein Byte dein Gerät verlässt.'
            : 'Client-side AES-256-GCM encryption (PBKDF2-SHA256) before any byte leaves your device.'}
          {webdav.lastSyncAt
            ? ` · ${isDe ? 'Zuletzt synchronisiert' : 'Last synced'} ${new Date(webdav.lastSyncAt).toLocaleString(isDe ? 'de-DE' : 'en-US')}`
            : ''}
          {hasUnsyncedChanges && webdav.url
            ? isDe
              ? ' · Lokale Änderungen noch nicht hochgeladen'
              : ' · Local changes pending push'
            : ''}
        </p>
      </div>

      {isDemoMode && (
        <section className="surface-card rounded-xl border border-[#F57A3D]/40 bg-[#F57A3D]/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[#F57A3D] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Demo-Sandbox aktiv — Sync gesperrt' : 'Demo Sandbox active — Sync paused'}
              </p>
              <p className="text-[#74747A]">
                {isDe
                  ? 'Damit keine Beispieldaten deinen echten E2EE-Tresor überschreiben, beende zuerst die Demo-Sandbox.'
                  : 'Exit the Demo Sandbox first so sample data cannot overwrite your real encrypted vault.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={exitDemoMode}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap self-start sm:self-auto"
          >
            {isDe ? 'Demo beenden' : 'Exit Demo'}
          </button>
        </section>
      )}

      {/* Diff Review Banner */}
      {pendingRemote && (
        <section className="surface-card rounded-xl border border-[#5C3DF5]/50 bg-[#5C3DF5]/6 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe
                  ? `Remote-Tresor bereit (${formatShortDate(pendingRemote.updatedAt, lang)})`
                  : `Remote Vault Ready (${formatShortDate(pendingRemote.updatedAt, lang)})`}
              </h2>
              <p className="text-xs text-[#74747A] mt-0.5 font-mono tabular-nums">
                +{pendingRemote.diff.newTransactions} {isDe ? 'neue Buchungen' : 'new transactions'} · +
                {pendingRemote.diff.newAccounts} {isDe ? 'Konten' : 'accounts'} · +
                {pendingRemote.diff.newCategories} {isDe ? 'Kategorien' : 'categories'} · +
                {pendingRemote.diff.newSavingGoals} {isDe ? 'Sparziele' : 'saving pots'} · +
                {pendingRemote.diff.newBudgets} Budgets · +
                {pendingRemote.diff.newLoans} {isDe ? 'Kredite' : 'loans'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingRemote(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327]"
              >
                {isDe ? 'Abbrechen' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyRemote}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56]"
              >
                {mergeMode === 'merge'
                  ? isDe
                    ? 'Smart Merge bestätigen'
                    : 'Confirm Smart Merge'
                  : isDe
                  ? 'Lokal ersetzen bestätigen'
                  : 'Confirm Replace Local'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Encryption Key */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 text-[#5C3DF5] shrink-0 mt-0.5" />
          <div className="flex-1 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? '1. Tresor-Verschlüsselungs-Passwort' : '1. Vault Encryption Passphrase'}
              </h2>
              <p className="text-xs text-[#74747A]">
                {isDe
                  ? 'Wird niemals gespeichert oder übertragen. Nur du kannst deinen Nextcloud-/WebDAV- oder .ivye2ee-Tresor entschlüsseln.'
                  : 'Never stored or transmitted. Only you can decrypt your Nextcloud/WebDAV or .ivye2ee vault.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder={isDe ? 'Tresor-Passwort (mind. 8 Zeichen)' : 'Vault passphrase (min. 8 chars)'}
                  className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
                />
                {strength !== 'empty' && (
                  <p
                    className={`mt-1 text-[11px] font-semibold ${
                      strength === 'strong'
                        ? 'text-[#12B880]'
                        : strength === 'fair'
                        ? 'text-[#F57A3D]'
                        : 'text-[#F53D3D]'
                    }`}
                  >
                    {strength === 'strong'
                      ? isDe
                        ? 'Passwortstärke: Stark'
                        : 'Passphrase strength: Strong'
                      : strength === 'fair'
                      ? isDe
                        ? 'Passwortstärke: Mittel (Sonderzeichen/Länge empfohlen)'
                        : 'Passphrase strength: Fair (longer or symbols recommended)'
                      : isDe
                      ? `Zu schwach (mind. ${MIN_CLOUD_PASSPHRASE_LENGTH} Zeichen für neue Backups)`
                      : `Too weak (min. ${MIN_CLOUD_PASSPHRASE_LENGTH} characters for new snapshots)`}
                  </p>
                )}
              </div>
              <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-1 text-xs font-semibold self-start">
                <button
                  type="button"
                  onClick={() => setMergeMode('merge')}
                  className={`flex-1 py-1.5 rounded-md transition-colors ${
                    mergeMode === 'merge'
                      ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                      : 'text-[#74747A]'
                  }`}
                >
                  {isDe ? 'Smart Merge beim Abruf' : 'Smart Merge on Pull'}
                </button>
                <button
                  type="button"
                  onClick={() => setMergeMode('replace')}
                  className={`flex-1 py-1.5 rounded-md transition-colors ${
                    mergeMode === 'replace'
                      ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                      : 'text-[#74747A]'
                  }`}
                >
                  {isDe ? 'Lokal ersetzen' : 'Replace Local'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WebDAV / Nextcloud Sync */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? '2. WebDAV- / Nextcloud-Server' : '2. WebDAV / Nextcloud Server'}
          </h2>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe ? 'Beispiel Nextcloud-URL:' : 'Example Nextcloud URL:'}{' '}
            <span className="font-mono">https://cloud.example.com/remote.php/dav/files/USERNAME/Finance</span>
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#74747A] mb-1">
              {isDe ? 'WebDAV-Ordner-URL' : 'WebDAV Folder URL'}
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://nextcloud.example.com/remote.php/dav/files/user/IvyLibre"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono"
            />
            {insecureHttp && (
              <p className="mt-1 text-[11px] font-semibold text-[#F57A3D]">
                {isDe
                  ? 'Hinweis: Unverschlüsseltes http:// — dein Tresor bleibt E2EE-verschlüsselt, das WebDAV-App-Passwort wird aber ungeschützt übertragen. Nutze besser https://.'
                  : 'Warning: Unencrypted http:// — vault payload remains E2EE, but your WebDAV app password is sent without TLS. Prefer https://.'}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1">
              {isDe ? 'Benutzername' : 'Username'}
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isDe ? 'Nextcloud- / WebDAV-Benutzer' : 'Nextcloud / WebDAV user'}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1">
              {isDe ? 'App-Passwort (nur diese Sitzung)' : 'App Password (session-only)'}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isDe ? 'WebDAV App-Passwort' : 'WebDAV app password'}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#74747A] mb-1">
              {isDe ? 'Remote-Dateiname des Tresors' : 'Remote Vault Filename'}
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            {isDe ? 'Verbindung testen' : 'Test Connection'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePushWebDav}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-50"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {isDe ? 'Verschlüsseln & Hochladen' : 'Encrypt & Push'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePullWebDav}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56] disabled:opacity-50"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            {isDe ? 'Abrufen & Diff prüfen' : 'Pull & Preview Diff'}
          </button>
        </div>

        {statusMessage && (
          <p className="text-xs text-[#74747A] pt-1">{statusMessage}</p>
        )}
      </section>

      {/* Offline Encrypted Vault File Sync */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#12B880] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {isDe
                ? '3. Verschlüsselter Datei-Sync (.ivye2ee — Syncthing / Ordner-Sync)'
                : '3. Encrypted File Sync (.ivye2ee — Syncthing / Folder Sync)'}
            </h2>
            <p className="text-xs text-[#74747A] mt-0.5">
              {isDe
                ? 'Funktioniert auch, wenn dein WebDAV-Server Browser-CORS blockiert. Nutzt exakt dasselbe AES-256-GCM Tresorformat.'
                : 'Works even if your WebDAV server disallows browser CORS requests. Uses the exact same AES-256-GCM encrypted vault format.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={handleExportEncryptedFile}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Download className="w-4 h-4" />
            {isDe ? 'Verschlüsselten Tresor exportieren (.ivye2ee)' : 'Export Encrypted Vault (.ivye2ee)'}
          </button>
          <button
            type="button"
            onClick={() => vaultFileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            {isDe
              ? `Tresor prüfen & ${mergeMode === 'merge' ? 'zusammenführen' : 'wiederherstellen'} (.ivye2ee)`
              : `Inspect & ${mergeMode === 'merge' ? 'Merge' : 'Restore'} Vault (.ivye2ee)`}
          </button>
          <input ref={vaultFileRef} type="file" accept=".ivye2ee,.json" onChange={handleImportEncryptedFile} className="hidden" />
        </div>
      </section>
    </div>
  );
};
