#!/bin/bash
# ==============================================================================
# RIT SAAS — SCRIPT DE BACKUP A QUENTE DE PRODUÇÃO (SQLITE WAL + POSTGRES + R2)
# ==============================================================================
# Execução recomendada via Cron diariamente (ex: às 03:00 da manhã):
#   0 3 * * * /bin/bash /opt/rit/scripts/backup-db.sh >> /var/log/rit-backup.log 2>&1
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
DATA_DIR="${DATA_DIR:-$ROOT_DIR/data}"
# Armazena backups fora de DATA_DIR para impedir acesso ou adulteração pelo container da API
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups/daily_archives}"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
LOCAL_RETENTION_DAYS="${BACKUP_LOCAL_RETENTION_DAYS:-14}"
REMOTE_RETENTION_DAYS="${BACKUP_REMOTE_RETENTION_DAYS:-30}"
TIMESTAMP="$(date +'%Y-%m-%d_%H%M%S')"
DATE_TAG="$(date +'%Y-%m-%d')"

STAGE_DIR=""
cleanup() {
    if [ -n "$STAGE_DIR" ] && [ -d "$STAGE_DIR" ]; then
        rm -rf "$STAGE_DIR"
    fi
}
trap cleanup EXIT

progress() {
    local bar="$1"
    local pct="$2"
    local step="$3"
    local desc="$4"
    printf '[%s] %s%% (%s) - %s\n' "$bar" "$pct" "$step" "$desc"
}

to_node_path() {
    local p="$1"
    if command -v cygpath >/dev/null 2>&1 && [[ "$(uname -s)" == MINGW* || "$(uname -s)" == CYGWIN* || "$(uname -s)" == MSYS* ]]; then
        cygpath -w "$p"
    else
        printf '%s' "$p"
    fi
}

read_env_if_unset() {
    local key="$1"
    if [ -n "${!key:-}" ] || [ ! -f "$ENV_FILE" ]; then
        return 0
    fi
    local line val
    line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ENV_FILE" | tail -n 1 || true)"
    if [ -n "$line" ]; then
        val="${line#*=}"
        val="${val%$'\r'}"
        if [[ "$val" =~ ^\"(.*)\"$ ]]; then
            val="${BASH_REMATCH[1]}"
        elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
            val="${BASH_REMATCH[1]}"
        fi
        printf -v "$key" '%s' "$val"
        export "${key?}"
    fi
}

BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-$ROOT_DIR/.backup.env}"
if [ -f /opt/rit/.backup.env ]; then
    set -a
    . /opt/rit/.backup.env
    set +a
elif [ -f "$BACKUP_ENV_FILE" ]; then
    set -a
    . "$BACKUP_ENV_FILE"
    set +a
fi

# BACKUP_ENCRYPTION_KEY nunca deve ser carregada de .env (exposto ao container api); use /opt/rit/.backup.env (chmod 600)
read_env_if_unset "BACKUP_R2_REMOTE"
read_env_if_unset "BACKUP_S3_BUCKET"
read_env_if_unset "BACKUP_LOCAL_RETENTION_DAYS"
read_env_if_unset "BACKUP_REMOTE_RETENTION_DAYS"
LOCAL_RETENTION_DAYS="${BACKUP_LOCAL_RETENTION_DAYS:-$LOCAL_RETENTION_DAYS}"
REMOTE_RETENTION_DAYS="${BACKUP_REMOTE_RETENTION_DAYS:-$REMOTE_RETENTION_DAYS}"

encrypt_file_etm() {
    local src_file="$1"
    local dst_enc="${src_file}.enc"
    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_KEY -in "$src_file" -out "${dst_enc}.tmp"
    mv "${dst_enc}.tmp" "$dst_enc"
    chmod 600 "$dst_enc"
    openssl dgst -sha256 -mac HMAC -macopt "key:${BACKUP_ENCRYPTION_KEY}" "$dst_enc" | awk '{print $NF}' > "${dst_enc}.sha256mac"
    chmod 600 "${dst_enc}.sha256mac"
    rm -f "$src_file"
}

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077

echo "[$(date +'%T')] Iniciando rotina de backup de produção da Rit..."

# 1/5 — Snapshot online atômico do SQLite (rit.db) via node:sqlite backup()
progress "██░░░░░░░░" "20" "1/5" "Snapshot atômico do SQLite (rit.db via node:sqlite)"
SQLITE_DB="$DATA_DIR/rit.db"
SQLITE_DEST="$BACKUP_DIR/rit-db-$TIMESTAMP.sqlite"
API_CONTAINER="$(docker ps --format '{{.Names}}' 2>/dev/null | grep -v 'evolution' | grep -E '(^|[-_])api([_-][0-9]+|$)' | head -n 1 || true)"

if [ -f "$SQLITE_DB" ]; then
    if [ -n "$API_CONTAINER" ] && [ "$DATA_DIR" = "$ROOT_DIR/data" ]; then
        CONTAINER_SNAP="/tmp/rit-db-${TIMESTAMP}-$$.sqlite"
        set +e
        docker exec -e "SNAP_DST=$CONTAINER_SNAP" "$API_CONTAINER" node --input-type=module -e "
            import { DatabaseSync, backup } from 'node:sqlite';
            import { chmodSync } from 'node:fs';
            const dst = process.env.SNAP_DST;
            const db = new DatabaseSync('/data/rit.db');
            try {
                await backup(db, dst);
                chmodSync(dst, 0o600);
            } finally {
                db.close();
            }
        "
        SNAP_RC=$?
        if [ "$SNAP_RC" -eq 0 ]; then
            docker cp "${API_CONTAINER}:${CONTAINER_SNAP}" "${SQLITE_DEST}.tmp"
            SNAP_RC=$?
        fi
        docker exec "$API_CONTAINER" rm -f "$CONTAINER_SNAP" >/dev/null 2>&1 || true
        set -e
        if [ "$SNAP_RC" -ne 0 ]; then
            rm -f "${SQLITE_DEST}.tmp"
            echo "[$(date +'%T')] ERRO: falha ao gerar snapshot online SQLite via container $API_CONTAINER" >&2
            exit 1
        fi
        mv "${SQLITE_DEST}.tmp" "$SQLITE_DEST"
        chmod 600 "$SQLITE_DEST"
    elif command -v node >/dev/null 2>&1 && node --input-type=module -e "import 'node:sqlite'" >/dev/null 2>&1; then
        SRC_NODE_PATH="$(to_node_path "$SQLITE_DB")"
        TMP_NODE_PATH="$(to_node_path "${SQLITE_DEST}.tmp")"
        SRC_DB="$SRC_NODE_PATH" DST_DB="$TMP_NODE_PATH" node --input-type=module -e "
            import { DatabaseSync, backup } from 'node:sqlite';
            const db = new DatabaseSync(process.env.SRC_DB);
            try {
                await backup(db, process.env.DST_DB);
            } finally {
                db.close();
            }
        "
        mv "${SQLITE_DEST}.tmp" "$SQLITE_DEST"
        chmod 600 "$SQLITE_DEST"
    elif command -v sqlite3 >/dev/null 2>&1; then
        sqlite3 "$SQLITE_DB" ".timeout 5000" "PRAGMA wal_checkpoint(PASSIVE);"
        sqlite3 "$SQLITE_DB" ".timeout 5000" ".backup '${SQLITE_DEST}.tmp'"
        mv "${SQLITE_DEST}.tmp" "$SQLITE_DEST"
        chmod 600 "$SQLITE_DEST"
    else
        echo "[$(date +'%T')] ERRO: nem node:sqlite nem sqlite3 disponíveis para backup online de $SQLITE_DB" >&2
        exit 1
    fi
    if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
        encrypt_file_etm "$SQLITE_DEST"
        SQLITE_DEST="${SQLITE_DEST}.enc"
    fi
    echo "[$(date +'%T')] Snapshot SQLite concluído: $SQLITE_DEST"
else
    echo "[$(date +'%T')] Aviso: rit.db não encontrado em $DATA_DIR"
fi

# 2/5 — Dump comprimido (gzip) do PostgreSQL da Evolution API
progress "████░░░░░░" "40" "2/5" "Exportando PostgreSQL da Evolution API (pg_dump + gzip)"
PG_DEST="$BACKUP_DIR/evolution-pg-$TIMESTAMP.sql.gz"
PG_CONTAINER="$(docker ps --format '{{.Names}}' 2>/dev/null | grep "evolution-postgres" | head -n 1 || true)"
if [ -n "$PG_CONTAINER" ]; then
    echo "[$(date +'%T')] Exportando banco PostgreSQL ($PG_CONTAINER)..."
    if docker exec "$PG_CONTAINER" sh -c 'pg_dump -U "${POSTGRES_USER:-evolution}" "${POSTGRES_DB:-evolution}"' | gzip > "${PG_DEST}.tmp"; then
        gzip -t "${PG_DEST}.tmp"
        mv "${PG_DEST}.tmp" "$PG_DEST"
        chmod 600 "$PG_DEST"
        if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
            encrypt_file_etm "$PG_DEST"
            PG_DEST="${PG_DEST}.enc"
        fi
        echo "[$(date +'%T')] Dump PostgreSQL concluído: $PG_DEST"
    else
        rm -f "${PG_DEST}.tmp"
        echo "[$(date +'%T')] ERRO: falha ao exportar banco PostgreSQL da Evolution API" >&2
        exit 1
    fi
else
    echo "[$(date +'%T')] Aviso: container evolution-postgres não encontrado; etapa ignorada."
fi

# 3/5 — Compactação de mídias customizadas (uploads/)
progress "██████░░░░" "60" "3/5" "Compactando mídias customizadas (uploads/)"
UPLOADS_DIR="$DATA_DIR/uploads"
UPLOADS_DEST="$BACKUP_DIR/uploads-$DATE_TAG.tar.gz"
if [ -d "$UPLOADS_DIR" ] && [ -n "$(ls -A "$UPLOADS_DIR" 2>/dev/null || true)" ]; then
    echo "[$(date +'%T')] Compactando fotos e vídeos de exercícios customizados..."
    tar -czf "${UPLOADS_DEST}.tmp" -C "$DATA_DIR" uploads
    mv "${UPLOADS_DEST}.tmp" "$UPLOADS_DEST"
    chmod 600 "$UPLOADS_DEST"
    echo "[$(date +'%T')] Pacote de mídias concluído: $UPLOADS_DEST"
else
    echo "[$(date +'%T')] Aviso: diretório uploads/ ausente ou vazio; etapa ignorada."
fi

# 4/5 — Pacote criptografado (AES-256-CBC + PBKDF2) de secret*, vapid*.json e .env
progress "████████░░" "80" "4/5" "Empacotando chaves e .env criptografados (AES-256-CBC)"
SECRETS_DEST="$BACKUP_DIR/secrets-$TIMESTAMP.tar.gz.enc"
if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    STAGE_DIR="$(mktemp -d)"
    chmod 700 "$STAGE_DIR"
    mkdir -p "$STAGE_DIR/data"
    SECRET_COUNT=0

    shopt -s nullglob
    for f in "$DATA_DIR"/secret* "$DATA_DIR"/vapid*.json; do
        if [ -f "$f" ]; then
            cp -p "$f" "$STAGE_DIR/data/"
            SECRET_COUNT=$((SECRET_COUNT + 1))
        fi
    done
    shopt -u nullglob

    if [ -f "$ENV_FILE" ]; then
        cp -p "$ENV_FILE" "$STAGE_DIR/.env"
        SECRET_COUNT=$((SECRET_COUNT + 1))
    fi

    if [ "$SECRET_COUNT" -gt 0 ]; then
        tar -czf - -C "$STAGE_DIR" . | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_KEY -out "${SECRETS_DEST}.tmp"
        mv "${SECRETS_DEST}.tmp" "$SECRETS_DEST"
        chmod 600 "$SECRETS_DEST"
        openssl dgst -sha256 -mac HMAC -macopt "key:${BACKUP_ENCRYPTION_KEY}" "$SECRETS_DEST" | awk '{print $NF}' > "${SECRETS_DEST}.sha256mac"
        chmod 600 "${SECRETS_DEST}.sha256mac"
        echo "[$(date +'%T')] Pacote de segredos criptografado (Encrypt-then-MAC) concluído: $SECRETS_DEST ($SECRET_COUNT arquivo(s))"
    else
        echo "[$(date +'%T')] Aviso: nenhum secret*, vapid*.json ou .env encontrado para criptografar."
    fi

    rm -rf "$STAGE_DIR"
    STAGE_DIR=""
else
    echo "[$(date +'%T')] Aviso: BACKUP_ENCRYPTION_KEY não definida; pacote criptografado de segredos ignorado."
fi

# 5/5 — Rotação local (14d), upload offsite para Cloudflare R2 (rclone) e rotação remota (30d)
progress "██████████" "100" "5/5" "Rotação local (${LOCAL_RETENTION_DAYS}d) e envio offsite (R2 / ${REMOTE_RETENTION_DAYS}d)"
echo "[$(date +'%T')] Limpando arquivos de backup locais com mais de ${LOCAL_RETENTION_DAYS} dias..."
find "$BACKUP_DIR" -maxdepth 1 -type f \( \
    -name "rit-db-*" -o \
    -name "evolution-pg-*" -o \
    -name "uploads-*" -o \
    -name "secrets-*.tar.gz.enc" -o \
    -name "secret-*.key" -o \
    -name "vapid-*.json" \
\) -mtime +"$LOCAL_RETENTION_DAYS" -delete

if [ -n "${BACKUP_R2_REMOTE:-}" ]; then
    if ! command -v rclone >/dev/null 2>&1; then
        echo "[$(date +'%T')] ERRO: BACKUP_R2_REMOTE configurado ($BACKUP_R2_REMOTE), mas rclone não está instalado." >&2
        exit 1
    fi
    echo "[$(date +'%T')] Enviando backups para Cloudflare R2 ($BACKUP_R2_REMOTE)..."
    rclone copy "$BACKUP_DIR" "$BACKUP_R2_REMOTE" --transfers 4 --checkers 8
    echo "[$(date +'%T')] Aplicando rotação remota de ${REMOTE_RETENTION_DAYS} dias em $BACKUP_R2_REMOTE..."
    rclone delete "$BACKUP_R2_REMOTE" --min-age "${REMOTE_RETENTION_DAYS}d"
elif [ -n "${BACKUP_S3_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
    echo "[$(date +'%T')] Sincronizando com armazenamento S3 legado: $BACKUP_S3_BUCKET..."
    aws s3 sync "$BACKUP_DIR" "s3://$BACKUP_S3_BUCKET/rit-backups/"
else
    echo "[$(date +'%T')] Aviso: BACKUP_R2_REMOTE não configurado; envio offsite ignorado."
fi

echo "[$(date +'%T')] Rotina de backup concluída com sucesso!"
