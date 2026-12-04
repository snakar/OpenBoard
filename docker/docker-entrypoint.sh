#!/bin/sh
set -eu

# Escape values safely for JavaScript double-quoted strings
js_escape() {
  printf '%s' "${1:-}" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\r//g' | tr '\n' ' '
}

SUPABASE_URL="${OPENBOARD_SUPABASE_URL:-${VITE_SUPABASE_URL:-}}"
SUPABASE_ANON_KEY="${OPENBOARD_SUPABASE_ANON_KEY:-${VITE_SUPABASE_ANON_KEY:-}}"
OIDC_PROVIDER="${OPENBOARD_OIDC_PROVIDER:-${VITE_OIDC_PROVIDER:-custom:authentik}}"
OIDC_LABEL="${OPENBOARD_OIDC_LABEL:-${VITE_OIDC_LABEL:-Authentik SSO}}"
OIDC_SCOPES="${OPENBOARD_OIDC_SCOPES:-${VITE_OIDC_SCOPES:-openid email profile}}"
STORAGE_BUCKET="${OPENBOARD_STORAGE_BUCKET:-${VITE_STORAGE_BUCKET:-openboard-assets}}"
ALLOW_LOCAL_FALLBACK="${OPENBOARD_ALLOW_LOCAL_FALLBACK:-${VITE_ALLOW_LOCAL_FALLBACK:-}}"

cat <<EOF > /usr/share/nginx/html/env-config.js
window.__OPENBOARD_ENV__ = {
  OPENBOARD_SUPABASE_URL: "$(js_escape "$SUPABASE_URL")",
  OPENBOARD_SUPABASE_ANON_KEY: "$(js_escape "$SUPABASE_ANON_KEY")",
  OPENBOARD_OIDC_PROVIDER: "$(js_escape "$OIDC_PROVIDER")",
  OPENBOARD_OIDC_LABEL: "$(js_escape "$OIDC_LABEL")",
  OPENBOARD_OIDC_SCOPES: "$(js_escape "$OIDC_SCOPES")",
  OPENBOARD_STORAGE_BUCKET: "$(js_escape "$STORAGE_BUCKET")",
  OPENBOARD_ALLOW_LOCAL_FALLBACK: "$(js_escape "$ALLOW_LOCAL_FALLBACK")"
};
EOF

exec nginx -g 'daemon off;'
