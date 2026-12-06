# Haushalt

Mobile-first Progressive Web App (PWA) für Android – **Einkaufsliste** sowie **Quittungen, Garantien & Abos** an einem Ort.
Läuft komplett offline, braucht keinen Server, kein Login und sendet keine Daten irgendwohin. Alles bleibt auf dem Gerät (IndexedDB).

| Einkauf | Quittungen & Abos | Detail | Einstellungen |
| --- | --- | --- | --- |
| ![](docs/screenshots/01-einkauf.png) | ![](docs/screenshots/03-belege.png) | ![](docs/screenshots/05-detail.png) | ![](docs/screenshots/07-einstellungen.png) |

## Features

### Einkauf
- Artikel eingeben, **Enter** oder «Hinzufügen». Mengen werden automatisch erkannt:
  `2 Milch`, `Milch 2`, `500g Mehl`, `1,5 l Milch`, `Eier x6`, `6x Eier`, `2 Packungen Spaghetti` …
- Antippen = erledigt (wandert nach unten, durchgestrichen). Nochmals antippen = wieder aktiv.
- Einzelne Artikel per **Wischen** (links/rechts) oder **✕** löschen – mit «Rückgängig».
- Doppelte offene Artikel werden **zusammengeführt** (Gross-/Kleinschreibung egal, Mengen werden addiert).
- «Erledigte löschen» mit «Rückgängig».
- **Oft gekauft**: nur Artikel, die du mit dem Stern ☆ merkst (nichts wird automatisch gespeichert); gemerkte Artikel werden gezählt und sortiert nach Häufigkeit, dann zuletzt verwendet. Ein Tipp fügt ihn hinzu,
  ✓ = schon auf der Liste, ✕ = Eintrag entfernen. Beim Tippen erscheinen passende Vorschläge unter dem Eingabefeld.

### Quittungen & Abos
- Typ **Quittung**, **Garantie** oder **Abo/Vertrag**, Betrag in CHF (Komma oder Punkt, auch `12.-` oder `1'234.50`),
  Kauf-/Startdatum, Ablauf-/Kündigungsdatum, Notizen, beliebig viele **Fotos** (Kamera oder Galerie).
- Fotos werden vor dem Speichern verkleinert (max. 1200 px breit, JPEG 75 %, EXIF-Drehung wird berücksichtigt).
- Suche in Titel und Notizen, Filter (Alle / Abos / Garantien / Quittungen).
- Sortierung: kürzlich abgelaufene Fristen → bevorstehende Fristen → neueste Einträge.
- **Warnbanner**: gelb für Fristen in den nächsten 14 Tagen (inkl. heute), rot für in den letzten 30 Tagen abgelaufene.
  Antippen filtert die Liste. Zusätzlich Badge in der unteren Navigation.
- Detailansicht mit Vollbild-Fotoviewer (Pinch-Zoom, Verschieben, Doppeltippen).
- Die Android-Zurück-Geste schliesst offene Ansichten statt die App zu verlassen.

### Einstellungen (Zahnrad oben rechts)
- **Backup exportieren (ZIP)**: `haushalt-backup-JJJJ-MM-TT.zip` mit `data.json` + `images/<id>.jpg`.
  «Backup herunterladen» oder «Backup teilen» (z.B. direkt in Google Drive speichern).
- **Backup wiederherstellen**: ZIP wählen → wird geprüft → nach Bestätigung werden **alle** Daten ersetzt (eine Transaktion).
- Speicherverbrauch, dauerhafter Speicher (`navigator.storage.persist()`), App-Version, Build-Zeit, Commit.
- «Alle Daten löschen» (mit doppelter Bestätigung).

## Technik

React 19 + Vite + TypeScript · Tailwind CSS v4 · Dexie (IndexedDB) · JSZip · vite-plugin-pwa (Workbox, `generateSW`) ·
lucide-react · react-zoom-pan-pinch. Keine externen Schriften oder Requests zur Laufzeit.

```
src/
  App.tsx                 Header, Tabs, Navigation
  tabs/ShoppingTab.tsx    Einkaufsliste + Oft gekauft
  tabs/EntriesTab.tsx     Übersicht Quittungen & Abos
  components/             Formular, Detail, Fotoviewer, Einstellungen, UI-Bausteine
  lib/db.ts               Dexie-Schema (versioniert)
  lib/quantity.ts         Mengen-Erkennung
  lib/money.ts            CHF parsen/formatieren
  lib/dates.ts            Fristen, 14-Tage-Logik, Sortierung
  lib/backup.ts           ZIP-Export/-Import
  lib/image.ts            Foto-Komprimierung
  lib/pwa.ts              Service-Worker-Registrierung + Update-Checks
scripts/gen-icons.mjs     erzeugt alle Icons aus SVG (npm run icons)
scripts/smoke.mjs         Browser-Smoke-Test mit Screenshots (Playwright)
```

## Lokale Entwicklung

Voraussetzung: Node.js 20+ (getestet mit Node 24).

```bash
npm install
npm run dev          # Entwicklungsserver (http://localhost:5173)
npm test             # Unit-Tests (Vitest)
npm run build        # Produktions-Build nach dist/
npm run preview      # Build lokal ansehen (http://localhost:4173)
npm run icons        # Icons neu erzeugen (nach Änderung am SVG in scripts/gen-icons.mjs)
```

Fürs Testen auf dem Handy im selben WLAN: `npm run build && npm run preview -- --host`.
Hinweis: Service Worker und Kamera funktionieren nur über **HTTPS** oder `localhost` – für den echten Test also GitHub Pages verwenden.

Der Basis-Pfad kommt aus `VITE_BASE` (Standard `/`). Für GitHub Pages wird er automatisch auf `/<repo-name>/` gesetzt.
Lokal simulieren: `VITE_BASE=/haushalt-pwa/ npm run build && VITE_BASE=/haushalt-pwa/ npm run preview`.

Smoke-Test (optional, braucht Playwright-Chromium):

```bash
npx playwright install chromium-headless-shell
VITE_BASE=/haushalt-pwa/ npm run build
VITE_BASE=/haushalt-pwa/ npm run preview -- --port 4317 &
npm run smoke -- http://127.0.0.1:4317/haushalt-pwa/
```

## Deploy über GitHub Pages

1. Auf GitHub ein neues Repository erstellen (z.B. `haushalt-pwa`, öffentlich oder privat mit Pages-Berechtigung).
2. Im Repo: **Settings → Pages → Build and deployment → Source: «GitHub Actions»** wählen.
3. Lokal pushen:
   ```bash
   git remote add origin git@github.com:<benutzer>/haushalt-pwa.git
   git push -u origin main
   ```
4. Der Workflow `.github/workflows/deploy.yml` testet, baut (mit `VITE_BASE=/<repo-name>/`) und veröffentlicht.
   Fortschritt unter **Actions**. Danach ist die App erreichbar unter
   `https://<benutzer>.github.io/haushalt-pwa/`.

Jeder weitere Push auf `main` löst automatisch ein neues Deployment aus.
Eine `404.html` ist nicht nötig: Die App hat nur eine Seite (Tabs ohne Router).

## Installation auf Android

1. Die GitHub-Pages-URL in **Chrome** öffnen.
2. Menü **⋮ → «App installieren»** (oder «Zum Startbildschirm hinzufügen»). Teilweise erscheint auch automatisch ein Hinweis unten.
3. Die App startet danach im Vollbild wie eine normale App und funktioniert **offline**.
4. Tipp: In den Einstellungen «Dauerhaften Speicher anfordern» antippen, damit Android die Daten nicht bei Speichermangel löscht
   (bei installierten Apps gewährt Chrome das meistens automatisch).

## Wie das Auto-Update funktioniert

- Der Service Worker speichert alle Dateien der App (Precache) – daher läuft sie offline.
- Die App sucht **beim Öffnen/Zurückkehren** (visibilitychange), bei wiederhergestellter Internetverbindung und **stündlich**
  nach einer neuen Version (`sw.js` wird ohne Cache abgefragt).
- Gibt es eine neue Version, wird sie sofort aktiviert (`skipWaiting` + `clientsClaim`), alte Caches werden gelöscht
  und die Seite lädt sich einmal neu. Die Daten in IndexedDB bleiben dabei unverändert.
- Version, Build-Zeit und Commit stehen in den Einstellungen – so sieht man, ob das Update angekommen ist.

## ⚠️ Backup-Hinweis

Alle Daten liegen **nur lokal** im Browser-Speicher dieses Geräts. Es gibt keine Cloud-Synchronisation.

- **Browserdaten löschen**, «Speicher leeren» für Chrome oder die App deinstallieren = **Datenverlust**.
- Ein neues Handy übernimmt die Daten nicht automatisch.

Darum: **regelmässig** in den Einstellungen ein ZIP-Backup erstellen und z.B. per «Teilen» in Google Drive ablegen.
Wiederherstellen geht über «Backup wiederherstellen» (ersetzt alle aktuellen Daten).

### Backup-Format

```
haushalt-backup-2026-12-06.zip
├── data.json        { app: "haushalt", schemaVersion, exportedAt, appVersion,
│                      tables: { shoppingItems, frequentItems, entries, photos (Metadaten) } }
└── images/<id>.jpg  Fotos
```

## Datenschutz

Keine Analytics, keine Cookies, keine externen Requests. Fotos und Daten verlassen das Gerät nur, wenn du selbst ein Backup teilst.
