#!/usr/bin/env bash
set -euo pipefail

# Registriert Authentik als Custom OIDC Provider (`custom:authentik`)
# in einer Self-Hosted Supabase-Instanz (Auth >= v2.196.0).
#
# Verwendung:
#   SUPABASE_URL="https://supabase.deine-domain.de" \
#   SUPABASE_SECRET_KEY="dein-service-role-oder-secret-key" \
#   AUTHENTIK_ISSUER="https://auth.deine-domain.de/application/o/openboard/" \
#   AUTHENTIK_CLIENT_ID="..." \
#   AUTHENTIK_CLIENT_SECRET="..." \
#   ./scripts/register-authentik-oidc.sh

: "${SUPABASE_URL:?Bitte SUPABASE_URL setzen (z. B. https://supabase.deine-domain.de)}"
: "${SUPABASE_SECRET_KEY:?Bitte SUPABASE_SECRET_KEY / SERVICE_ROLE_KEY setzen}"
: "${AUTHENTIK_ISSUER:?Bitte AUTHENTIK_ISSUER setzen (z. B. https://auth.deine-domain.de/application/o/openboard/)}"
: "${AUTHENTIK_CLIENT_ID:?Bitte AUTHENTIK_CLIENT_ID setzen}"
: "${AUTHENTIK_CLIENT_SECRET:?Bitte AUTHENTIK_CLIENT_SECRET setzen}"

PROVIDER_ID="${PROVIDER_ID:-custom:authentik}"
PROVIDER_NAME="${PROVIDER_NAME:-Authentik SSO}"
BASE_URL="${SUPABASE_URL%/}"

echo "Registriere OIDC-Provider '${PROVIDER_ID}' bei ${BASE_URL} ..."

curl -fsS -X POST "${BASE_URL}/auth/v1/admin/custom-providers" \
  -H "apikey: ${SUPABASE_SECRET_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_SECRET_KEY}" \
  -H "Content-Type: application/json" \
  -d "{
    \"provider_type\": \"oidc\",
    \"identifier\": \"${PROVIDER_ID}\",
    \"name\": \"${PROVIDER_NAME}\",
    \"client_id\": \"${AUTHENTIK_CLIENT_ID}\",
    \"client_secret\": \"${AUTHENTIK_CLIENT_SECRET}\",
    \"issuer\": \"${AUTHENTIK_ISSUER}\",
    \"scopes\": [\"openid\", \"profile\", \"email\"]
  }"

echo ""
echo "Fertig! Provider '${PROVIDER_ID}' ist jetzt in Supabase Auth aktiv."
