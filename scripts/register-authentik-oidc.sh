#!/usr/bin/env bash
set -euo pipefail

# Registriert oder aktualisiert Authentik als Custom OIDC Provider (`custom:authentik`)
# in einer Self-Hosted Supabase-Instanz (Auth >= v2.196.0) inklusive
# `custom_claims_allowlist` für OpenBoard-Vorlagenrechte (`dsn`, `openboard-admin`, `groups`).
#
# Verwendung:
#   SUPABASE_URL="https://supabase.deine-domain.de" \
#   SUPABASE_SECRET_KEY="dein-service-role-oder-secret-key" \
#   AUTHENTIK_ISSUER="https://auth.deine-domain.de/application/o/openboard/" \
#   AUTHENTIK_CLIENT_ID="..." \
#   AUTHENTIK_CLIENT_SECRET="..." \
#   ./scripts/register-authentik-oidc.sh
#
# Optional:
#   AUTHENTIK_SCOPES='["openid", "profile", "email"]'
#   CUSTOM_CLAIMS_ALLOWLIST='["dsn", "openboard-admin", "groups"]'

: "${SUPABASE_URL:?Bitte SUPABASE_URL setzen (z. B. https://supabase.deine-domain.de)}"
: "${SUPABASE_SECRET_KEY:?Bitte SUPABASE_SECRET_KEY / SERVICE_ROLE_KEY setzen}"
: "${AUTHENTIK_ISSUER:?Bitte AUTHENTIK_ISSUER setzen (z. B. https://auth.deine-domain.de/application/o/openboard/)}"
: "${AUTHENTIK_CLIENT_ID:?Bitte AUTHENTIK_CLIENT_ID setzen}"
: "${AUTHENTIK_CLIENT_SECRET:?Bitte AUTHENTIK_CLIENT_SECRET setzen}"

PROVIDER_ID="${PROVIDER_ID:-custom:authentik}"
PROVIDER_NAME="${PROVIDER_NAME:-Authentik SSO}"
AUTHENTIK_SCOPES="${AUTHENTIK_SCOPES:-[\"openid\", \"profile\", \"email\"]}"
CUSTOM_CLAIMS_ALLOWLIST="${CUSTOM_CLAIMS_ALLOWLIST:-[\"dsn\", \"openboard-admin\", \"groups\"]}"
BASE_URL="${SUPABASE_URL%/}"

CREATE_PAYLOAD="{
  \"provider_type\": \"oidc\",
  \"identifier\": \"${PROVIDER_ID}\",
  \"name\": \"${PROVIDER_NAME}\",
  \"client_id\": \"${AUTHENTIK_CLIENT_ID}\",
  \"client_secret\": \"${AUTHENTIK_CLIENT_SECRET}\",
  \"issuer\": \"${AUTHENTIK_ISSUER}\",
  \"scopes\": ${AUTHENTIK_SCOPES},
  \"custom_claims_allowlist\": ${CUSTOM_CLAIMS_ALLOWLIST}
}"

UPDATE_PAYLOAD="{
  \"name\": \"${PROVIDER_NAME}\",
  \"client_id\": \"${AUTHENTIK_CLIENT_ID}\",
  \"client_secret\": \"${AUTHENTIK_CLIENT_SECRET}\",
  \"issuer\": \"${AUTHENTIK_ISSUER}\",
  \"scopes\": ${AUTHENTIK_SCOPES},
  \"custom_claims_allowlist\": ${CUSTOM_CLAIMS_ALLOWLIST}
}"

echo "Registriere OIDC-Provider '${PROVIDER_ID}' bei ${BASE_URL} ..."

HTTP_CODE=$(curl -sS -o /tmp/openboard_oidc_resp.json -w "%{http_code}" \
  -X POST "${BASE_URL}/auth/v1/admin/custom-providers" \
  -H "apikey: ${SUPABASE_SECRET_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_SECRET_KEY}" \
  -H "Content-Type: application/json" \
  -d "${CREATE_PAYLOAD}")

if [ "${HTTP_CODE}" -ge 200 ] && [ "${HTTP_CODE}" -lt 300 ]; then
  cat /tmp/openboard_oidc_resp.json
  echo ""
  echo "Fertig! Provider '${PROVIDER_ID}' wurde mit custom_claims_allowlist angelegt."
elif grep -q '"conflict"' /tmp/openboard_oidc_resp.json 2>/dev/null || [ "${HTTP_CODE}" = "409" ]; then
  echo "Provider '${PROVIDER_ID}' existiert bereits – aktualisiere Konfiguration (PUT) ..."
  curl -fsS -X PUT "${BASE_URL}/auth/v1/admin/custom-providers/${PROVIDER_ID}" \
    -H "apikey: ${SUPABASE_SECRET_KEY}" \
    -H "Authorization: Bearer ${SUPABASE_SECRET_KEY}" \
    -H "Content-Type: application/json" \
    -d "${UPDATE_PAYLOAD}"
  echo ""
  echo "Fertig! Provider '${PROVIDER_ID}' wurde mit custom_claims_allowlist aktualisiert."
else
  cat /tmp/openboard_oidc_resp.json
  echo ""
  echo "Fehler beim Registrieren (HTTP ${HTTP_CODE})." >&2
  exit 1
fi
