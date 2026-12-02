# OpenBoard – Deployment in Coolify mit Supabase & Authentik OIDC

Diese Anleitung richtet **OpenBoard** als Container in **Coolify** ein – inklusive:
- **Authentik OIDC Single Sign-On** (mit echter Supabase-Session & Row-Level-Security)
- **Supabase Postgres** (Boards & geteilte Vorlagen)
- **Supabase Storage** (Bilder & PDFs im privaten Bucket `openboard-assets`)
- **Supabase Realtime** (Live-Kollaboration mit Live-Cursorn und Echtzeit-Sync)

---

## 1. Supabase in Coolify vorbereiten

1. Deploye in Coolify den **Supabase**-Service (One-Click Service in Coolify) und vergib eine HTTPS-Domain, z. B. `https://supabase.deine-domain.de`.
2. Öffne **Supabase Studio → SQL Editor** und führe das komplette Skript aus [001_openboard_schema.sql](../supabase/migrations/001_openboard_schema.sql) aus.
   - Legt die Tabellen `public.boards` und `public.templates` inkl. RLS-Policies an.
   - Legt den privaten Storage-Bucket `openboard-assets` (bis 50 MB pro Bild/PDF) inkl. Policies an.
   - Aktiviert Realtime auf `public.boards`.
3. Prüfe in den **Environment Variables** deines Supabase-Stacks in Coolify:
   ```env
   SITE_URL=https://board.deine-domain.de
   API_EXTERNAL_URL=https://supabase.deine-domain.de
   ADDITIONAL_REDIRECT_URLS=https://board.deine-domain.de,https://board.deine-domain.de/**
   ```
   *(Nach Änderung der Auth-Variablen den Supabase-Auth-Container in Coolify kurz neu starten.)*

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
   - **Scopes:** `openid`, `email`, `profile`
2. **Applications → Applications → Create**:
   - **Name:** `OpenBoard`, **Slug:** `openboard`
   - **Provider:** den eben erstellten Provider wählen
   - **Launch URL:** `https://board.deine-domain.de`
3. Notiere aus dem Provider:
   - **Client ID**
   - **Client Secret**
   - **OpenID Configuration Issuer:** `https://auth.deine-domain.de/application/o/openboard/`

### B. Authentik in Self-Hosted Supabase registrieren

#### Variante 1 (Empfohlen – Supabase Auth ≥ v2.196 / Custom OIDC)
Custom OIDC ist in neueren Self-Hosted Supabase-Releases standardmäßig aktiv (`GOTRUE_CUSTOM_OAUTH_ENABLED=true`). Registriere Authentik einmalig per Skript oder `curl`:

```bash
chmod +x scripts/register-authentik-oidc.sh

SUPABASE_URL="https://supabase.deine-domain.de" \
SUPABASE_SECRET_KEY="<dein-SUPABASE_SERVICE_ROLE_KEY>" \
AUTHENTIK_ISSUER="https://auth.deine-domain.de/application/o/openboard/" \
AUTHENTIK_CLIENT_ID="<deine-client-id>" \
AUTHENTIK_CLIENT_SECRET="<dein-client-secret>" \
./scripts/register-authentik-oidc.sh
```

Setze danach bei OpenBoard in Coolify:
```env
OPENBOARD_OIDC_PROVIDER=custom:authentik
```

#### Variante 2 (Falls dein Coolify-Supabase ein älteres GoTrue-Image nutzt)
In älteren GoTrue-Versionen ohne Custom-OIDC-API funktioniert Authentik direkt über den eingebauten generischen Keycloak-OIDC-Adapter. Ergänze dazu im `auth`-Service deines Supabase-Compose-Stacks in Coolify:

```env
GOTRUE_EXTERNAL_KEYCLOAK_ENABLED=true
GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID=<deine-client-id>
GOTRUE_EXTERNAL_KEYCLOAK_SECRET=<dein-client-secret>
GOTRUE_EXTERNAL_KEYCLOAK_URL=https://auth.deine-domain.de/application/o/openboard
GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=https://supabase.deine-domain.de/auth/v1/callback
```

Und setze bei OpenBoard in Coolify einfach:
```env
OPENBOARD_OIDC_PROVIDER=keycloak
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
