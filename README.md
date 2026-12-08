# OpenBoard

Ein modernes, performantes unendliches Whiteboard (AFFiNE / Miro Alternative) für freies Arbeiten mit **Markdown-Karten**, **tastaturgesteuerten Mindmaps**, **Bildern**, **PDFs** und **eigenen Vorlagen** – sowohl **komplett lokal (IndexedDB)** als auch **Cloud- & Team-fähig über Coolify + Supabase + Authentik OIDC**.

## Kernfunktionen

- **Infinite Canvas:** Flüssiges Verschieben (Pan) und Zoomen zum Cursor, ein-/ausschaltbares Punktraster mit Snap-to-Grid, Mini-Map, „Einpassen“ (Zoom to Fit), Marquee-Mehrfachauswahl, Gruppieren/Entgruppieren, Kopieren/Einfügen, Duplizieren und Patch-basiertes Undo/Redo.
- **Freie Markdown-Karten:** Frei platzierbar & skalierbar, 8 harmonische Light/Dark-Farben, Überschriften, Listen, Fett/Kursiv und direkt abhakbare Checklisten sowie beschriftbare Verbindungspfeile.
- **Mindmap-Modus auf demselben Board:** `Tab` erstellt Unterknoten (Child), `Enter` Geschwisterknoten (Sibling), automatisches kollisionsfreies Baum-Layout mit geschwungenen Bézier-Kurven, Ein-/Ausklappen von Teilbäumen (`+N` Badge) sowie manuelles Verschieben.
- **Bilder, PDFs (`pdfjs-dist`) & beliebige Dateien:** Einfügen per Drag & Drop, Copy-Paste (`Strg/⌘+V`) oder Datei-Dialog (`U`). Bilder mit optionalem Seitenverhältnis-Lock; PDFs umschaltbar zwischen **Startseiten-Modus** (kompaktes Thumbnail + großer Vollbild-Lesemodus) und **Seitenmodus** (Inline-Scroll); beliebige andere Dateien (z. B. Word, Excel, PowerPoint, ZIP) als kompakte Dateikarten zum 1-Klick-Herunterladen.
- **Vorlagen-System:** Beliebige Auswahl oder das gesamte Board als eigene Vorlage mit Name & Kategorie speichern; inklusive zwei fertiger Standard-Vorlagen (**PDR+ Zyklus** und **Unterrichtsvorbereitung**).
- **Cloud-Sync, Authentik SSO & Live-Kollaboration (Supabase):**
  - Anmeldung via **Authentik OIDC** (über Supabase Auth Custom OIDC `custom:authentik` oder `keycloak`-Adapter).
  - Boards & Vorlagen in **Supabase Postgres** (mit Row-Level-Security), Bilder & PDFs in **Supabase Storage** (`openboard-assets`) plus schnellem IndexedDB-Cache.
  - **Live-Kollaboration** über **Supabase Realtime** mit Echtzeit-Synchronisation aller Board-Patches, Live-Cursorn und 1-Klick-Teilen per Link (`?board=<id>`).
  - Portabler **JSON-Export/Import** als Backup jederzeit verfügbar.
- **Light & Dark Mode:** Aufgeräumtes Studio-Interface mit umschaltbarem Hell-/Dunkelmodus.

## Coolify, Supabase & Authentik Deployment

Eine Schritt-für-Schritt-Anleitung für **Coolify + Self-Hosted Supabase + Authentik OIDC** findest du in [docs/COOLIFY_SETUP.md](docs/COOLIFY_SETUP.md).

Wichtige Dateien für den Betrieb:
- [Dockerfile](Dockerfile) & [docker/nginx.conf](docker/nginx.conf) – produktionsfertiges Container-Image mit Runtime-Env-Injektion (`/env-config.js`) und `/health`-Endpunkt.
- [supabase/migrations/001_openboard_schema.sql](supabase/migrations/001_openboard_schema.sql) – Tabellen, RLS-Policies, privater Storage-Bucket `openboard-assets` und Realtime-Freigabe.
- [scripts/register-authentik-oidc.sh](scripts/register-authentik-oidc.sh) – Hilfsskript zur Registrierung von Authentik als Custom OIDC Provider in Self-Hosted Supabase.
- [.env.example](.env.example) – Übersicht aller Umgebungsvariablen.

## Lokale Entwicklung

```bash
npm install
npm run dev
```

Ohne gesetzte Supabase-Umgebungsvariablen startet OpenBoard automatisch im **lokalen Modus (IndexedDB)**.

Produktions-Build & Lint prüfen:

```bash
npm run build
npm run lint
```
