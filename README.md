# Ivy Libre (DE / AT / CH) – Kostenloses & Tracking-freies Haushaltsbuch (FOSS)

Ivy Libre ist ein zu 100 % freies, quelloffenes (FOSS) und datenschutzfreundliches Haushaltsbuch für Deutschland, Österreich und die Schweiz. Es läuft vollständig offline als PWA direkt in deinem Browser und speichert deine Finanzdaten lokal auf deinem Gerät – ohne Cloud-Zwang, ohne Werbung und ohne Tracking.

👉 **[🚀 Live-App öffnen](https://ivylibre.app/)**

---

## 🌿 100% FOSS & Datenschutz-Garantie
- **Keine Telemetrie / Keine Tracker**: Deine Daten bleiben lokal in IndexedDB & `localStorage`. Optional lässt sich der gesamte lokale Speicher per **AES-256-GCM** verschlüsseln (kein Klartext im Browser-Speicher).
- **Keine Abos**: Komplett kostenlos und quelloffen (GPL-3.0).
- **DACH-Optimiert**: Vorkonfiguriert für Deutschland, Österreich und die Schweiz (EUR/CHF, Auto-Regeln für REWE, EDEKA, Billa, Spar, Hofer, Migros, Coop, ÖBB, SBB, ING, DKB, Sparkasse, Erste Bank George, PostFinance, UBS uvm.).
- **Netzwerk-Aufrufe nur auf expliziten Klick**: Wechselkurse (EUR-Feed) und Ende-zu-Ende-verschlüsselter WebDAV/Nextcloud-Sync laufen ausschließlich, wenn du sie manuell startest.

---

## 🔒 Sicherheit & Verschlüsselung (Audit-geprüft)
- **Ende-zu-Ende-Verschlüsselung (`AES-256-GCM` v2 mit AAD)**: Alle lokalen Tresore, `.ivye2ee`-Backup-Dateien und WebDAV-Sync-Snapshots werden mit zufälligem 16-Byte-Salt, 12-Byte-IV, `PBKDF2-SHA256` (250.000 Iterationen) und kryptografischer Metadaten-Bindung (`additionalData`) verschlüsselt; Legacy-`v1`-Tresore bleiben abwärtskompatibel.
- **Lokaler Tresor ohne Klartext**: Bei aktiver Tresor-Verschlüsselung werden Klartextdaten aus `localStorage` und IndexedDB gelöscht; asynchrone Schreib-Sequenzen und Undo-Guards verhindern Klartext-Lecks und Race Conditions.
- **PIN & Biometrie (WebAuthn)**: PINs werden per `PBKDF2-HMAC-SHA256` (210.000 Iterationen, inkl. automatischem Upgrade älterer Hashes) und Timing-safe-Vergleich geprüft. Biometrisches Entsperren prüft Challenge, Origin, `rpIdHash` und User-Verification-Flags. Inaktivitäts-Sperre und Auto-Blur beim Tab-Wechsel werden sicher in den Tresor-Metadaten gespeichert.
- **Strikte Eingabe- & Datei-Härtung**:
  - **Beleg-Uploads**: Strikte Allowlist auf Rasterbilder (`JPEG`, `PNG`, `WEBP`, `GIF`, `HEIC`, `HEIF`) und `PDF` – kein SVG, HTML oder unsichere Data-URLs.
  - **Berichte & ZIP-Export**: HTML-/PDF-Berichte laufen mit strikter `Content-Security-Policy` (`default-src 'none'`) und vollständigem HTML-Escaping; CSV-Exporte schützen vor Formel-Injection.
  - **Regel- & Sync-Schutz**: Regex-Kategorie-Regeln blockieren ReDoS-anfällige Quantoren; WebDAV-Pfade filtern Traversal-Segmente (`..`) und bereinigen gemergte Beträge sowie Anhänge.
  - **Demo-Sandbox-Isolation**: Im Demo-Modus sind PIN-, Biometrie-, Tresor-Verschlüsselungs-, Backup-, Reset- und Live-Sync-Schreibaktionen gesperrt, sodass echte lokale Daten und Tresor-Metadaten vollständig isoliert bleiben.

---

## ✨ Hauptfunktionen & Features
1. **Schnell-Buchung in natürlicher Sprache (Quick-Add)**: Tippe z. B. `14,90 REWE #essen`, `+2800 Gehalt` oder `500 Giro -> Tagesgeld` direkt im Dashboard oder in der Command-Palette (`⌘K`/`Strg+K`) – inklusive Rechenausdrücken und Auto-Kategorisierung.
2. **Echter Offline-OCR- & QR-Belegscanner**: Liest Kassenbons direkt im Browser per lokalem WebAssembly-OCR (`tesseract.js`) und erkennt **EPC-QR / GiroCodes (DE/AT)** sowie **Swiss QR-Rechnungen (CH)** per Kamera oder Foto – ohne externe Cloud-Server.
3. **Interaktive Cashflow-Prognose & Was-wäre-wenn-Simulator**: 30- und 90-Tage-Verlauf inklusive aller Fixkosten, Spartöpfe und interaktivem Anschaffungs-Simulator.
4. **Budgets mit Monats-Rollover & Tagesbudget**: Überträgt ungenutztes Restbudget auf Wunsch in den nächsten Monat und zeigt konfigurierbare Warnschwellen sowie dein verbleibendes Tagesbudget.
5. **WG- & Partner-Split mit Darlehens-Sync**: Teile gemeinsame Ausgaben direkt beim Buchen (z. B. 50/50 oder Wunschbetrag) und verwalte offene Anteile samt 1-Klick-Ausgleich unter *Darlehen & WG-Split*.
6. **Ausgaben- & Abo-Wächter**: Erkennt mögliche Doppelbuchungen (48h-Fenster), ungewöhnliche Kategorie-Ausreißer, wiederkehrende Abos (inkl. Intervall-Fortschreibung) und Abo-Preiserhöhungen.
7. **Bank-CSV-Import, PDF-Berichte & DACH-Steuerpaket (.zip)**: Importiert DACH-Bankauszüge (inkl. Erkennung interner Umbuchungen & mehrzeiliger Verwendungszwecke), druckt CSP-geschützte Finanzberichte und exportiert ein komplettes Steuerpaket (HTML-Bericht + Excel-CSV + validierte Belege in `/belege/`).
8. **Nicht-destruktiver Demo-Sandbox-Modus**: Teste alle Funktionen mit realistischen DACH-Beispieldaten, ohne deine eigenen Konten oder Sicherheitseinstellungen anzutasten.

---

## 🚀 Lokales Starten & Entwickeln

```bash
# Abhängigkeiten installieren
npm install

# Entwicklungsserver starten (Port 3000)
npm run dev

# Typprüfung (TypeScript)
npm run lint

# Automatisierte Tests ausführen (Vitest)
npm test

# Für Produktion bauen (inkl. PWA-Bundle)
npm run build

# Produktions-Build lokal prüfen
npm run preview
```

---

## 📜 Lizenz
Lizenziert unter **GPL-3.0**. Siehe [LICENSE](./LICENSE).
