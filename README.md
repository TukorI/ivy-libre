# Ivy Libre (DE / AT / CH) – Kostenloses & Tracking-freies Haushaltsbuch (FOSS)

Ivy Libre ist ein zu 100 % freies, quelloffenes (FOSS) und datenschutzfreundliches Haushaltsbuch für Deutschland, Österreich und die Schweiz. Es läuft vollständig offline in deinem Browser und speichert deine Finanzdaten lokal auf deinem Gerät – ohne Cloud-Zwang, ohne Werbung und ohne Tracking.

👉 **[🚀 Live-App öffnen](https://ivylibre.app/)**

---

## 🌿 100% FOSS & Datenschutz-Garantie
- **Keine Telemetrie / Keine Tracker**: Deine Daten bleiben lokal in IndexedDB & localStorage. Optional lässt sich der lokale Speicher mit **AES-256-GCM** verschlüsseln (kein Klartext im Browser-Speicher).
- **Keine Abos**: Komplett kostenlos und quelloffen (GPL-3.0).
- **DACH-Optimiert**: Vorkonfiguriert für Deutschland, Österreich und die Schweiz (EUR/CHF, Auto-Regeln für REWE, EDEKA, Billa, Spar, Hofer, Migros, Coop, ÖBB, SBB, ING, DKB, Sparkasse, Erste Bank George, PostFinance, UBS uvm.).
- **Optionale Netzwerk-Aufrufe nur auf Klick**: Wechselkurse (EUR-Feed) und Ende-zu-Ende-verschlüsselter WebDAV/Nextcloud-Sync laufen ausschließlich, wenn du sie manuell auslöst.

---

## ✨ Hauptfunktionen & Features
1. **Schnell-Buchung in natürlicher Sprache (Quick-Add)**: Tippe z. B. `14,90 REWE #essen`, `+2800 Gehalt` oder `500 Giro -> Tagesgeld` direkt im Dashboard oder in der Command-Palette (`⌘K`/`Strg+K`) – inklusive Rechenausdrücken und Auto-Kategorisierung.
2. **Echter Offline-OCR- & QR-Belegscanner**: Liest Kassenbons direkt im Browser per lokalem WebAssembly-OCR (`tesseract.js`) und erkennt **EPC-QR / GiroCodes (DE/AT)** sowie **Swiss QR-Rechnungen (CH)** per Kamera oder Foto – ohne externe Cloud-Server.
3. **Interaktive Cashflow-Prognose & Was-wäre-wenn-Simulator**: 30- und 90-Tage-Verlauf inklusive aller Fixkosten, Spartöpfe und interaktivem Anschaffungs-Simulator.
4. **Budgets mit Monats-Rollover & Tagesbudget**: Überträgt ungenutztes Restbudget auf Wunsch in den nächsten Monat und zeigt konfigurierbare Warnschwellen sowie dein verbleibendes Tagesbudget.
5. **WG- & Partner-Split**: Teile gemeinsame Ausgaben direkt beim Buchen (z. B. 50/50 oder Wunschbetrag) und verwalte offene Anteile mit 1-Klick-Ausgleich unter *Darlehen & WG-Split*.
6. **Ausgaben- & Abo-Wächter**: Erkennt mögliche Doppelbuchungen (48h-Fenster), ungewöhnliche Kategorie-Ausreißer und Abo-Preiserhöhungen.
7. **Sicherheit nach Wunsch**: Starker PIN-Schutz (PBKDF2-HMAC-SHA256), echte WebAuthn-Biometrie/Passkeys (Windows Hello, TouchID, FaceID), optionale lokale AES-256-GCM Tresor-Verschlüsselung, Auto-Blur beim Tab-Wechsel und Inaktivitäts-Sperre.
8. **Bank-CSV-Import, PDF-Berichte & DACH-Steuerpaket (.zip)**: Importiert DACH-Bankauszüge (inkl. Erkennung interner Umbuchungen), druckt saubere Finanzberichte und exportiert ein komplettes Steuerpaket (HTML-Bericht + Excel-CSV + alle Belege im Ordner `/belege/`).
9. **Nicht-destruktiver Demo-Sandbox-Modus**: Teste alle Funktionen mit realistischen DACH-Beispieldaten, ohne deine eigenen Konten anzutasten.

---

## 🚀 Lokales Starten & Entwickeln

```bash
# Abhängigkeiten installieren
npm install

# Entwicklungsserver starten (Port 3000)
npm run dev

# Tests ausführen
npm test

# Für Produktion bauen
npm run build
```

---

## 📜 Lizenz
Lizenziert unter **GPL-3.0**. Siehe [LICENSE](./LICENSE).
