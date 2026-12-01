#!/bin/bash
# ==============================================================================
# RIT SAAS — WATCHDOG DE SAÚDE OCI (CONTAINERS + /api/health + DISCO + ALERTA SMTP)
# ==============================================================================
# Cron recomendado (a cada 5 minutos):
#   */5 * * * * /bin/bash /opt/rit/scripts/health-alert.sh >> /var/log/rit-health.log 2>&1
# ==============================================================================

set -euo pipefail

ALERT_TO="${ADMIN_ALERT_EMAIL:-contato@treinerit.com.br}"
LOCK_FILE="/tmp/rit-health-alert.lock"
COOLDOWN_SECONDS=3600
DISK_THRESHOLD_PCT=80
API_CONTAINER="rit-vps2-api-1"
REQUIRED_CONTAINERS=("rit-vps2-api-1" "rit-vps2-web-1" "rit-vps2-portal-1" "rit-caddy")

ISSUES=()

# 1. Verificar containers obrigatórios (running e healthy quando houver healthcheck)
for cname in "${REQUIRED_CONTAINERS[@]}"; do
    state="$(docker inspect --format '{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cname" 2>/dev/null || echo 'missing|none')"
    running="${state%%|*}"
    health="${state##*|}"
    if [ "$running" != "true" ]; then
        ISSUES+=("Container $cname fora do ar (state=$state)")
    elif [ "$health" != "none" ] && [ "$health" != "healthy" ]; then
        ISSUES+=("Container $cname não saudável (health=$health)")
    fi
done

# 2. Verificar /api/health interno via rit-vps2-api-1
if ! docker exec "$API_CONTAINER" wget -qO- --timeout=5 http://127.0.0.1:3000/api/health 2>/dev/null | grep -q '"ok":true'; then
    ISSUES+=("Falha no endpoint interno http://127.0.0.1:3000/api/health em $API_CONTAINER")
fi

# 3. Verificar uso de disco em /
DISK_PCT="$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')"
if [ -n "$DISK_PCT" ] && [ "$DISK_PCT" -gt "$DISK_THRESHOLD_PCT" ]; then
    ISSUES+=("Uso de disco em / elevado: ${DISK_PCT}% (limite ${DISK_THRESHOLD_PCT}%)")
fi

if [ "${#ISSUES[@]}" -eq 0 ]; then
    echo "[$(date -Is)] OK: containers saudáveis, /api/health ok, disco / = ${DISK_PCT}%"
    exit 0
fi

SUMMARY="$(printf '%s; ' "${ISSUES[@]}")"
echo "[$(date -Is)] ALERTA DETECTADO: $SUMMARY"

# Cooldown de 60 minutos
NOW_EPOCH="$(date +%s)"
if [ -f "$LOCK_FILE" ]; then
    LOCK_EPOCH="$(stat -c %Y "$LOCK_FILE" 2>/dev/null || echo 0)"
    AGE="$((NOW_EPOCH - LOCK_EPOCH))"
    if [ "$AGE" -lt "$COOLDOWN_SECONDS" ]; then
        echo "[$(date -Is)] Cooldown ativo (${AGE}s < ${COOLDOWN_SECONDS}s); e-mail não reenviado."
        exit 1
    fi
fi

touch "$LOCK_FILE"

HOST_LABEL="$(hostname 2>/dev/null || echo 'rit-vps2')"
ALERT_SUBJECT="[RIT PROD ALERTA] Falha de saúde detectada em ${HOST_LABEL}"
ALERT_BODY="$(printf 'Alerta automático do watchdog OCI (%s) em %s:\n\n%s\n\nDisco /: %s%%\n' "$HOST_LABEL" "$(date -Is)" "$(printf -- '- %s\n' "${ISSUES[@]}")" "${DISK_PCT:-?}")"

TARGET_CONTAINER=""
if [ "$(docker inspect --format '{{.State.Running}}' "$API_CONTAINER" 2>/dev/null || echo false)" = "true" ]; then
    TARGET_CONTAINER="$API_CONTAINER"
fi

if [ -z "$TARGET_CONTAINER" ]; then
    echo "[$(date -Is)] ERRO: container $API_CONTAINER indisponível para envio de e-mail (alerta externo coberto pelo Cloudflare Passive Origin Monitoring)." >&2
    exit 1
fi

docker exec \
    -e "ALERT_TO=$ALERT_TO" \
    -e "ALERT_SUBJECT=$ALERT_SUBJECT" \
    -e "ALERT_BODY=$ALERT_BODY" \
    "$TARGET_CONTAINER" \
    node --input-type=module -e "
        import { sendTransactionalEmail } from '/app/email.js';
        const res = await sendTransactionalEmail({
            to: process.env.ALERT_TO,
            subject: process.env.ALERT_SUBJECT,
            text: process.env.ALERT_BODY,
            senderName: 'Rit Watchdog OCI'
        });
        if (!res?.ok) {
            console.error('Falha SMTP watchdog:', res);
            process.exit(1);
        }
        console.log('Alerta enviado via', res.provider, 'usando container', process.env.HOSTNAME || 'api');
    "

exit 1
