# OpenBoard – Deployment in Coolify mit Supabase & Authentik OIDC

Diese Anleitung richtet **OpenBoard** als Container in **Coolify** ein – inklusive:
- **Authentik OIDC Single Sign-On** (mit echter Supabase-Session & Row-Level-Security)
- **Supabase Postgres** (Boards & geteilte Vorlagen)
- **Supabase Storage** (Bilder & PDFs im privaten Bucket `openboard-assets`)
- **Supabase Realtime** (Live-Kollaboration mit Live-Cursorn und Echtzeit-Sync)

---

## 1. Supabase in Coolify vorbereiten

1. Deploye in Coolify den **Supabase**-Service (One-Click Service in Coolify) und vergib eine HTTPS-Domain, z. B. `https://supabase.deine-domain.de`.
2. Öffne **Supabase Studio → SQL Editor** und führe nacheinander diese Skripte aus:
   1. [001_openboard_schema.sql](../supabase/migrations/001_openboard_schema.sql) – Tabellen `public.boards`, `public.templates`, privater Storage-Bucket `openboard-assets` & Realtime.
   2. [002_board_share_links.sql](../supabase/migrations/002_board_share_links.sql) – zeitlich begrenzte Linkfreigaben (festes Ablaufdatum, Widerruf, Lesen/Bearbeiten, Gast- oder Authentik-Links & Freigabe-Übersicht).
   3. [003_guest_edit_uploads.sql](../supabase/migrations/003_guest_edit_uploads.sql) – Gast-Uploads bei bearbeitbaren Freigabelinks.
   4. [004_template_scopes_dsn.sql](../supabase/migrations/004_template_scopes_dsn.sql) – Rollenbasierte Vorlagen-Verwaltung (Global / Studienseminar-DSN / Privat) inkl. RLS.
   5. [005_oidc_custom_claims_allowlist.sql](../supabase/migrations/005_oidc_custom_claims_allowlist.sql) – schaltet die Authentik-Claims (`dsn`, `openboard-admin`, `groups`) in `auth.custom_oauth_providers.custom_claims_allowlist` frei.
   6. [006_allow_any_file_uploads.sql](../supabase/migrations/006_allow_any_file_uploads.sql) – erlaubt neben Bildern & PDFs beliebige Dateitypen (Word, Excel, PowerPoint, ZIP, …) zum Ablegen & Herunterladen.
3. Prüfe in den **Environment Variables** deines Supabase-Stacks in Coolify:
   ```env
   GOTRUE_SITE_URL=https://board.deine-domain.de
   API_EXTERNAL_URL=https://supabase.deine-domain.de/auth/v1
   ADDITIONAL_REDIRECT_URLS=https://board.deine-domain.de,https://board.deine-domain.de/**
   ENABLE_EMAIL_AUTOCONFIRM=true
   ```
   *(Nach Änderung der Auth-Variablen den Supabase-Service in Coolify kurz neu starten. `ENABLE_EMAIL_AUTOCONFIRM=true` verhindert, dass Supabase bei Authentik-SSO-Logins vergeblich eine Bestätigungs-E-Mail versenden will.)*

---

## 2. Authentik OIDC-Provider einrichten

### A. In Authentik (Admin Interface)
1. **Applications → Providers → Create → OAuth2/OpenID Provider**:
   - **Name:** `OpenBoard (Supabase)`
   - **Authorization flow:** z. B. `default-provider-authorization-implicit-consent`
   - **Client type:** `Confidential`
   - **Redirect URIs / Origins (Strict):**
     ```text
     https://supabase.deine-domain.de/auth/v1/callback
     ```
   - **Signing Key:** einen RSA-Key (z. B. `authentik Self-signed Certificate`) auswählen
   - **Scopes:** `openid`, `email`, `profile` *(inkl. optionalem Scope-Mapping für `dsn` & `openboard-admin` – am einfachsten unter Scope-Name `profile` anlegen und **„Include claims in id_token“** aktiv lassen; bei eigenem Scope-Namen diesen ebenfalls unten in `scopes` eintragen)*
2. **Applications → Applications → Create**:
   - **Name:** `OpenBoard`, **Slug:** `openboard`
   - **Provider:** den eben erstellten Provider wählen
   - **Launch URL:** `https://board.deine-domain.de`
3. Notiere aus dem Provider:
   - **Client ID**
   - **Client Secret**
   - **OpenID Configuration Issuer:** `https://auth.deine-domain.de/application/o/openboard/`

### B. Authentik einmalig in Self-Hosted Supabase registrieren (Custom OIDC)

Da Self-Hosted Supabase Studio noch kein eigenes UI-Formular für Custom OIDC besitzt, wird Authentik **einmalig per `curl`-Befehl** über die Supabase Auth Admin-API eingetragen. Custom OIDC mit `custom_claims_allowlist` ist ab **Supabase Auth `v2.192.0`** (empfohlen `v2.196.0`+) verfügbar (`GOTRUE_CUSTOM_OAUTH_ENABLED=true`).

> **Wichtig für `dsn`, `openboard-admin` & `groups`:** Supabase Auth verwirft bei Custom-OIDC-Providern standardmäßig **alle** benutzerdefinierten Claims, sofern sie nicht explizit in `custom_claims_allowlist` eingetragen sind!

*(Falls dein Coolify-Supabase-Stack ein älteres `supabase/gotrue`-Image nutzt, ändere im Supabase-Compose-File unter `supabase-auth` das Image einfach auf `supabase/gotrue:v2.196.0` oder neuer und starte den Stack neu.)*

Führe danach **einmalig** diesen Befehl aus (entweder lokal im Terminal oder im Coolify-Terminal):

```bash
curl -X POST "https://supabase.deine-domain.de/auth/v1/admin/custom-providers" \
  -H "apikey: <dein-SERVICE_ROLE_KEY>" \
  -H "Authorization: Bearer <dein-SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "provider_type": "oidc",
    "identifier": "custom:authentik",
    "name": "Authentik SSO",
    "client_id": "<deine-authentik-client-id>",
    "client_secret": "<dein-authentik-client-secret>",
    "issuer": "https://auth.deine-domain.de/application/o/openboard/",
    "scopes": ["openid", "profile", "email"],
    "custom_claims_allowlist": ["dsn", "openboard-admin", "groups"]
  }'
```

**Falls `custom:authentik` bereits existiert**, reicht ein kurzes `PUT`-Update (alternativ erledigt Migration `005_oidc_custom_claims_allowlist.sql` das direkt in SQL):

```bash
curl -X PUT "https://supabase.deine-domain.de/auth/v1/admin/custom-providers/custom:authentik" \
  -H "apikey: <dein-SERVICE_ROLE_KEY>" \
  -H "Authorization: Bearer <dein-SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "custom_claims_allowlist": ["dsn", "openboard-admin", "groups"]
  }'
```

*(Nach dem Freischalten einmal in OpenBoard **Abmelden** und neu über Authentik anmelden, damit Supabase Auth die Claims ins Nutzerprofil übernimmt.)*

Alternativ liegt genau dieser Befehl (inkl. automatischem Update-Fallback) fertig als Skript in [scripts/register-authentik-oidc.sh](../scripts/register-authentik-oidc.sh).

Setze danach bei OpenBoard in Coolify:
```env
OPENBOARD_OIDC_PROVIDER=custom:authentik
```

---

## 3. OpenBoard in Coolify deployen

1. In Coolify: **+ New Resource → Public / Private Repository (GitHub)** → `snakar/OpenBoard` (Branch `main`).
2. **Build Pack:** `Dockerfile` (wird automatisch erkannt).
3. **Ports Exposes:** `80`
4. **Domain:** z. B. `https://board.deine-domain.de`
5. **Healthcheck:** Path `/health` (Port `80`).
6. **Environment Variables** in Coolify setzen *(werden beim Container-Start direkt in `/env-config.js` injiziert – kein Rebuild bei Änderungen nötig!)*:

| Variable | Wert |
| :--- | :--- |
| `OPENBOARD_SUPABASE_URL` | `https://supabase.deine-domain.de` |
| `OPENBOARD_SUPABASE_ANON_KEY` | `<dein-ANON_KEY-aus-Coolify-Supabase>` |
| `OPENBOARD_OIDC_PROVIDER` | `custom:authentik` *(oder `keycloak` bei Variante 2)* |
| `OPENBOARD_OIDC_LABEL` | `Authentik SSO` |
| `OPENBOARD_STORAGE_BUCKET` | `openboard-assets` |
| `OPENBOARD_ALLOW_LOCAL_FALLBACK` | `false` *(oder `true` für zusätzlichen Offline-Modus)* |

7. **Deploy** klicken – fertig! Nach dem Öffnen von `https://board.deine-domain.de` erscheint der **Authentik SSO**-Login, alle Boards/Vorlagen/Bilder/PDFs landen in Supabase, und über **„Teilen“** oben rechts können mehrere Authentik-Nutzer gleichzeitig live mit Echtzeit-Cursorn auf demselben Board arbeiten.
