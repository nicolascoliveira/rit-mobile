#!/bin/bash
# ==============================================================================
# RIT SAAS — MODO MANUTENÇÃO INSTANTÂNEO (CADDY ZERO-RELOAD TOGGLE)
# ==============================================================================
# Uso:
#   scripts/maintenance.sh on ["Mensagem opcional, ex: Voltamos às 14h"]
#   scripts/maintenance.sh off
#   scripts/maintenance.sh status
# ==============================================================================

set -euo pipefail

MAINTENANCE_DIR="${MAINTENANCE_DIR:-/opt/rit/caddy-pages}"

usage() {
    cat <<'EOF'
Uso:
  maintenance.sh on ["Mensagem opcional"]   Ativa modo manutenção em produção
  maintenance.sh off                        Desativa modo manutenção em produção
  maintenance.sh status                     Mostra status de manutenção em produção

Variáveis opcionais:
  MAINTENANCE_DIR   Diretório das flags/páginas (padrão: /opt/rit/caddy-pages)
EOF
}

if [ "$#" -lt 1 ]; then
    usage
    exit 1
fi

ACTION="$1"
shift

TARGET="prod"
MESSAGE=""

while [ "$#" -gt 0 ]; do
    case "$1" in
        --prod)
            TARGET="prod"
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            if [ -z "$MESSAGE" ]; then
                MESSAGE="$1"
            else
                MESSAGE="$MESSAGE $1"
            fi
            ;;
    esac
    shift
done

write_status_json() {
    local out_file="$1"
    local env_name="$2"
    local msg="$3"
    local tmp_file="${out_file}.tmp.$$"

    if command -v node >/dev/null 2>&1; then
        MAINT_ENV="$env_name" MAINT_MSG="$msg" node --input-type=module -e '
            const payload = {
                active: true,
                environment: process.env.MAINT_ENV,
                message: process.env.MAINT_MSG || "",
                updatedAt: new Date().toISOString()
            };
            process.stdout.write(JSON.stringify(payload) + "\n");
        ' > "$tmp_file"
    elif command -v python3 >/dev/null 2>&1; then
        MAINT_ENV="$env_name" MAINT_MSG="$msg" python3 -c '
import json, os, datetime
payload = {
    "active": True,
    "environment": os.environ["MAINT_ENV"],
    "message": os.environ.get("MAINT_MSG", ""),
    "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}
print(json.dumps(payload, ensure_ascii=False))
' > "$tmp_file"
    else
        # Fallback puro em Bash com escape seguro de caracteres JSON
        local escaped="$msg"
        escaped="${escaped//\\/\\\\}"
        escaped="${escaped//\"/\\\"}"
        escaped="${escaped//$'\n'/\\n}"
        escaped="${escaped//$'\r'/\\r}"
        escaped="${escaped//$'\t'/\\t}"
        local ts
        ts="$(date -u +'%Y-%m-%dT%H:%M:%SZ')"
        printf '{"active":true,"environment":"%s","message":"%s","updatedAt":"%s"}\n' \
            "$env_name" "$escaped" "$ts" > "$tmp_file"
    fi

    chmod 644 "$tmp_file"
    mv "$tmp_file" "$out_file"
}

show_env_status() {
    local env_name="$1"
    local label="$2"
    local flag_file="$MAINTENANCE_DIR/maintenance-${env_name}.on"
    local json_file="$MAINTENANCE_DIR/maintenance-${env_name}.json"

    if [ -f "$flag_file" ]; then
        echo "[$label] ATIVO (flag: $flag_file)"
        if [ -f "$json_file" ]; then
            echo "  Payload: $(cat "$json_file")"
        fi
    else
        echo "[$label] INATIVO (operação normal)"
    fi
}

case "$ACTION" in
    on)
        mkdir -p "$MAINTENANCE_DIR"
        FLAG_FILE="$MAINTENANCE_DIR/maintenance-${TARGET}.on"
        JSON_FILE="$MAINTENANCE_DIR/maintenance-${TARGET}.json"

        write_status_json "$JSON_FILE" "$TARGET" "$MESSAGE"
        printf 'active\n' > "${FLAG_FILE}.tmp.$$"
        chmod 644 "${FLAG_FILE}.tmp.$$"
        mv "${FLAG_FILE}.tmp.$$" "$FLAG_FILE"

        if [ ! -f "$MAINTENANCE_DIR/maintenance.html" ]; then
            echo "Aviso: $MAINTENANCE_DIR/maintenance.html não encontrado. Copie deploy/vps/error-pages/maintenance.html para $MAINTENANCE_DIR/." >&2
        fi

        echo "Modo manutenção ATIVADO para [$TARGET]."
        [ -n "$MESSAGE" ] && echo "Mensagem: $MESSAGE"
        echo "Endpoints preservados: /api/health, /api/saas/billing/webhook, /__rit_maintenance.json"
        ;;
    off)
        FLAG_FILE="$MAINTENANCE_DIR/maintenance-${TARGET}.on"
        JSON_FILE="$MAINTENANCE_DIR/maintenance-${TARGET}.json"
        rm -f "$FLAG_FILE" "$JSON_FILE"
        echo "Modo manutenção DESATIVADO para [$TARGET]. Tráfego normal restaurado."
        ;;
    status)
        echo "Diretório de manutenção: $MAINTENANCE_DIR"
        show_env_status "prod" "PRODUÇÃO"
        ;;
    -h|--help)
        usage
        ;;
    *)
        echo "ERRO: comando desconhecido '$ACTION'." >&2
        usage
        exit 1
        ;;
esac
