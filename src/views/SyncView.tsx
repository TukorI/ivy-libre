import React, { useRef, useState } from 'react';
import { CloudDownload, CloudUpload, Download, Lock, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import type { IvyWalletData } from '../types';
import { useWallet } from '../store/useWalletStore';
import { decryptVault, encryptVault } from '../utils/crypto';
import { downloadFile } from '../utils/csv';
import { formatShortDate } from '../utils/format';
import {
  computeSyncDiffSummary,
  downloadEncryptedWebDav,
  testWebDavConnection,
  uploadEncryptedWebDav,
  type SyncDiffSummary,
} from '../utils/webdav';

export const SyncView: React.FC = () => {
  const { data, hasUnsyncedChanges, updateSettings, replaceAllData, mergeRemoteData, notify } = useWallet();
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
    saveConnectionConfig();
    setBusy(true);
    const res = await testWebDavConnection(url, username, password);
    setStatusMessage(res.message);
    notify(res.message, res.ok ? 'success' : 'error');
    setBusy(false);
  };

  const handlePushWebDav = async () => {
    if (!url.trim()) {
      notify('Enter a WebDAV / Nextcloud URL first', 'error');
      return;
    }
    if (!passphrase || passphrase.length < 4) {
      notify('Enter an encryption passphrase (min 4 characters)', 'error');
      return;
    }
    saveConnectionConfig();
    setBusy(true);
    try {
      const encrypted = await encryptVault(data, passphrase);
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
      setStatusMessage(`Encrypted snapshot uploaded at ${new Date(nowIso).toLocaleTimeString()}`);
      notify('Encrypted vault pushed to WebDAV', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebDAV upload failed';
      setStatusMessage(msg);
      notify(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePullWebDav = async () => {
    if (!url.trim()) {
      notify('Enter a WebDAV / Nextcloud URL first', 'error');
      return;
    }
    if (!passphrase || passphrase.length < 4) {
      notify('Enter your decryption passphrase', 'error');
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
      setStatusMessage(`Remote vault decrypted (${formatShortDate(updatedAt)}) — review changes below.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebDAV sync failed';
      setStatusMessage(msg);
      notify(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmApplyRemote = () => {
    if (!pendingRemote) return;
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
    if (!passphrase || passphrase.length < 4) {
      notify('Enter an encryption passphrase (min 4 characters) above first', 'error');
      return;
    }
    try {
      const encrypted = await encryptVault(data, passphrase);
      downloadFile(
        encrypted,
        `ivy-libre-vault-${new Date().toISOString().slice(0, 10)}.ivye2ee`,
        'application/json'
      );
      notify('Encrypted .ivye2ee vault downloaded', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Encryption failed', 'error');
    }
  };

  const handleImportEncryptedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!passphrase || passphrase.length < 4) {
      notify('Enter your decryption passphrase above before importing an .ivye2ee file', 'error');
      return;
    }
    try {
      const raw = await file.text();
      const { data: remoteData, updatedAt } = await decryptVault(raw, passphrase);
      const diff = computeSyncDiffSummary(data, remoteData);
      setPendingRemote({ remoteData, diff, updatedAt });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Decryption failed', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
          End-to-End Encrypted Sync
        </h1>
        <p className="text-xs text-[#74747A] mt-0.5">
          Client-side AES-256-GCM encryption (PBKDF2-SHA256) before any byte leaves your device.
          {webdav.lastSyncAt ? ` · Last synced ${new Date(webdav.lastSyncAt).toLocaleString()}` : ''}
          {hasUnsyncedChanges && webdav.url ? ' · Local changes pending push' : ''}
        </p>
      </div>

      {/* Diff Review Banner */}
      {pendingRemote && (
        <section className="surface-card rounded-xl border border-[#5C3DF5]/50 bg-[#5C3DF5]/6 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                Remote Vault Ready ({formatShortDate(pendingRemote.updatedAt)})
              </h2>
              <p className="text-xs text-[#74747A] mt-0.5 font-mono tabular-nums">
                +{pendingRemote.diff.newTransactions} new transactions · +{pendingRemote.diff.newAccounts} accounts · +
                {pendingRemote.diff.newCategories} categories · +{pendingRemote.diff.newSavingGoals} saving pots
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingRemote(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#74747A] hover:bg-[#EBEBF0]/70 dark:hover:bg-[#232327]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyRemote}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56]"
              >
                Confirm {mergeMode === 'merge' ? 'Smart Merge' : 'Replace Local'}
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
              <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">1. Vault Encryption Passphrase</h2>
              <p className="text-xs text-[#74747A]">
                Never stored or transmitted. Only you can decrypt your Nextcloud/WebDAV or .ivye2ee vault.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Vault passphrase (min. 4 chars)"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
              <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setMergeMode('merge')}
                  className={`flex-1 py-1.5 rounded-md transition-colors ${
                    mergeMode === 'merge'
                      ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                      : 'text-[#74747A]'
                  }`}
                >
                  Smart Merge on Pull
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
                  Replace Local
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WebDAV / Nextcloud Sync */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">2. WebDAV / Nextcloud Server</h2>
          <p className="text-xs text-[#74747A] mt-0.5">
            Example Nextcloud URL: <span className="font-mono">https://cloud.example.com/remote.php/dav/files/USERNAME/Finance</span>
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#74747A] mb-1">WebDAV Folder URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://nextcloud.example.com/remote.php/dav/files/user/IvyLibre"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nextcloud / WebDAV user"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1">App Password (session-only)</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="WebDAV app password"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#74747A] mb-1">Remote Vault Filename</label>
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
            Test Connection
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePushWebDav}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-50"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            Encrypt & Push
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePullWebDav}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56] disabled:opacity-50"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            Pull & Preview Diff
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
              3. Encrypted File Sync (.ivye2ee — Syncthing / Folder Sync)
            </h2>
            <p className="text-xs text-[#74747A] mt-0.5">
              Works even if your WebDAV server disallows browser CORS requests. Uses the exact same AES-256-GCM encrypted vault format.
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
            Export Encrypted Vault (.ivye2ee)
          </button>
          <button
            type="button"
            onClick={() => vaultFileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            Inspect & {mergeMode === 'merge' ? 'Merge' : 'Restore'} Vault (.ivye2ee)
          </button>
          <input ref={vaultFileRef} type="file" accept=".ivye2ee,.json" onChange={handleImportEncryptedFile} className="hidden" />
        </div>
      </section>
    </div>
  );
};
