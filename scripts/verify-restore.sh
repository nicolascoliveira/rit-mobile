#!/bin/bash
# ==============================================================================
# RIT SAAS — VERIFICAÇÃO AUTOMATIZADA DE RESTORE DE BACKUP
# ==============================================================================
# Execução recomendada semanalmente via Cron (ex: domingos às 04:00):
#   0 4 * * 0 /bin/bash /opt/rit/scripts/verify-restore.sh >> /var/log/rit-verify-restore.log 2>&1
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
DATA_DIR="${DATA_DIR:-$ROOT_DIR/data}"
if [ -n "${BACKUP_DIR:-}" ]; then
    BACKUP_DIR="$BACKUP_DIR"
elif [ -d "$ROOT_DIR/backups/daily_archives" ]; then
    BACKUP_DIR="$ROOT_DIR/backups/daily_archives"
else
    BACKUP_DIR="$DATA_DIR/backups/daily_archives"
fi
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
TMP_DIR=""

cleanup() {
    if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
        rm -rf "$TMP_DIR"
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

read_env_if_unset "BACKUP_ENCRYPTION_KEY"

umask 077
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/rit-restore-check.XXXXXXXXXX")"
chmod 700 "$TMP_DIR"

verify_and_decrypt_etm() {
    local enc_file="$1"
    local out_file="$2"
    local mac_file="${enc_file}.sha256mac"
    if [ -f "$mac_file" ]; then
        local expected actual
        expected="$(tr -d '[:space:]' < "$mac_file")"
        actual="$(openssl dgst -sha256 -mac HMAC -macopt "key:${BACKUP_ENCRYPTION_KEY}" "$enc_file" | awk '{print $NF}')"
        if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
            echo "[$(date +'%T')] ERRO: falha na verificação HMAC-SHA256 de $(basename "$enc_file")" >&2
            return 1
        fi
    fi
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENCRYPTION_KEY -in "$enc_file" -out "$out_file" 2>/dev/null \
        || openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass env:BACKUP_ENCRYPTION_KEY -in "$enc_file" -out "$out_file"
}

echo "[$(date +'%T')] Iniciando verificação de restore em sandbox isolado ($TMP_DIR)..."

# 1/4 — Localizar últimos artefatos de backup
progress "███░░░░░░░" "25" "1/4" "Localizando último conjunto de backups"
if [ ! -d "$BACKUP_DIR" ]; then
    echo "[$(date +'%T')] ERRO: diretório de backups não encontrado: $BACKUP_DIR" >&2
    exit 1
fi

LATEST_SQLITE="$(ls -1t "$BACKUP_DIR"/rit-db-*.sqlite.enc "$BACKUP_DIR"/rit-db-*.sqlite "$BACKUP_DIR"/rit-db-*.sqlite.gz 2>/dev/null | head -n 1 || true)"
LATEST_PG="$(ls -1t "$BACKUP_DIR"/evolution-pg-*.sql.gz.enc "$BACKUP_DIR"/evolution-pg-*.sql.gz 2>/dev/null | head -n 1 || true)"
LATEST_UPLOADS="$(ls -1t "$BACKUP_DIR"/uploads-*.tar.gz 2>/dev/null | head -n 1 || true)"
LATEST_SECRETS="$(ls -1t "$BACKUP_DIR"/secrets-*.tar.gz.enc 2>/dev/null | head -n 1 || true)"

if [ -z "$LATEST_SQLITE" ]; then
    echo "[$(date +'%T')] ERRO: nenhum snapshot rit-db-*.sqlite encontrado em $BACKUP_DIR" >&2
    exit 1
fi
echo "[$(date +'%T')] Último SQLite encontrado: $(basename "$LATEST_SQLITE")"

# 2/4 — Restaurar rit.db no sandbox e executar PRAGMA integrity_check via node:sqlite
progress "█████░░░░░" "50" "2/4" "Validando integridade do SQLite (PRAGMA integrity_check)"
RESTORED_DB="$TMP_DIR/rit.db"
if [[ "$LATEST_SQLITE" == *.enc ]]; then
    if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
        echo "[$(date +'%T')] ERRO: snapshot SQLite criptografado encontrado, mas BACKUP_ENCRYPTION_KEY não está definida." >&2
        exit 1
    fi
    verify_and_decrypt_etm "$LATEST_SQLITE" "$RESTORED_DB"
elif [[ "$LATEST_SQLITE" == *.gz ]]; then
    gzip -dc "$LATEST_SQLITE" > "$RESTORED_DB"
else
    cp "$LATEST_SQLITE" "$RESTORED_DB"
fi

API_CONTAINER="$(docker ps --format '{{.Names}}' 2>/dev/null | grep -v 'evolution' | grep -E '(^|[-_])api([_-][0-9]+|$)' | head -n 1 || true)"

if command -v node >/dev/null 2>&1 && node --input-type=module -e "import 'node:sqlite'" >/dev/null 2>&1; then
    RESTORED_NODE_PATH="$(to_node_path "$RESTORED_DB")"
    CHECK_DB="$RESTORED_NODE_PATH" node --input-type=module -e "
        import { DatabaseSync } from 'node:sqlite';
        const db = new DatabaseSync(process.env.CHECK_DB, { readOnly: true });
        try {
            const row = db.prepare('PRAGMA integrity_check').get();
            const status = row && Object.values(row)[0];
            if (status !== 'ok') {
                console.error('PRAGMA integrity_check falhou:', status);
                process.exit(1);
            }
            const tables = db.prepare(\"SELECT count(*) AS cnt FROM sqlite_master WHERE type='table'\").get();
            console.log('SQLite integrity_check=ok (tabelas=' + (tables?.cnt ?? 0) + ')');
        } finally {
            db.close();
        }
    "
elif [ -n "$API_CONTAINER" ]; then
    CONTAINER_TMP="$(docker exec "$API_CONTAINER" mktemp /tmp/rit-restore-verify.XXXXXX)"
    docker exec "$API_CONTAINER" chmod 600 "$CONTAINER_TMP"
    docker exec -i "$API_CONTAINER" sh -c "cat > '$CONTAINER_TMP'" < "$RESTORED_DB"
    set +e
    docker exec -e "CHECK_DB=$CONTAINER_TMP" "$API_CONTAINER" node --input-type=module -e "
        import { DatabaseSync } from 'node:sqlite';
        const db = new DatabaseSync(process.env.CHECK_DB, { readOnly: true });
        try {
            const row = db.prepare('PRAGMA integrity_check').get();
            const status = row && Object.values(row)[0];
            if (status !== 'ok') {
                console.error('PRAGMA integrity_check falhou:', status);
                process.exit(1);
            }
            const tables = db.prepare(\"SELECT count(*) AS cnt FROM sqlite_master WHERE type='table'\").get();
            console.log('SQLite integrity_check=ok (tabelas=' + (tables?.cnt ?? 0) + ')');
        } finally {
            db.close();
        }
    "
    NODE_RC=$?
    set -e
    docker exec "$API_CONTAINER" rm -f "$CONTAINER_TMP" >/dev/null 2>&1 || true
    if [ "$NODE_RC" -ne 0 ]; then
        exit "$NODE_RC"
    fi
elif command -v sqlite3 >/dev/null 2>&1; then
    INTEGRITY="$(sqlite3 "$RESTORED_DB" "PRAGMA integrity_check;")"
    if [ "$INTEGRITY" != "ok" ]; then
        echo "[$(date +'%T')] ERRO: PRAGMA integrity_check retornou '$INTEGRITY'" >&2
        exit 1
    fi
    echo "[$(date +'%T')] SQLite integrity_check=ok (via sqlite3 CLI)"
else
    echo "[$(date +'%T')] ERRO: nenhum runtime node:sqlite ou sqlite3 disponível para validar o SQLite." >&2
    exit 1
fi

# 3/4 — Validar descompressão do dump PostgreSQL (gzip -t) e mídias (tar -tzf)
progress "████████░░" "75" "3/4" "Validando dump PostgreSQL (gzip -t) e arquivo de mídias"
if [ -n "$LATEST_PG" ]; then
    PG_TO_CHECK="$LATEST_PG"
    if [[ "$LATEST_PG" == *.enc ]]; then
        if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
            echo "[$(date +'%T')] ERRO: dump PostgreSQL criptografado encontrado, mas BACKUP_ENCRYPTION_KEY não está definida." >&2
            exit 1
        fi
        PG_TO_CHECK="$TMP_DIR/evolution-pg.sql.gz"
        verify_and_decrypt_etm "$LATEST_PG" "$PG_TO_CHECK"
    fi
    gzip -t "$PG_TO_CHECK"
    PG_HEAD="$(gzip -dc "$PG_TO_CHECK" | head -n 30 || true)"
    if ! grep -qE "PostgreSQL|SET |CREATE |--" <<<"$PG_HEAD"; then
        echo "[$(date +'%T')] ERRO: dump PostgreSQL $(basename "$LATEST_PG") não parece conter SQL válido" >&2
        exit 1
    fi
    echo "[$(date +'%T')] Dump PostgreSQL íntegro: $(basename "$LATEST_PG")"
else
    echo "[$(date +'%T')] Aviso: nenhum evolution-pg-*.sql.gz encontrado; validação Postgres ignorada."
fi

if [ -n "$LATEST_UPLOADS" ]; then
    tar -tzf "$LATEST_UPLOADS" >/dev/null
    echo "[$(date +'%T')] Arquivo uploads íntegro: $(basename "$LATEST_UPLOADS")"
else
    echo "[$(date +'%T')] Aviso: nenhum uploads-*.tar.gz encontrado; validação de mídias ignorada."
fi

# 4/4 — Validar descriptografia do bundle de segredos (se BACKUP_ENCRYPTION_KEY definida)
progress "██████████" "100" "4/4" "Validando descriptografia do bundle de segredos e finalizando"
if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    if [ -z "$LATEST_SECRETS" ]; then
        echo "[$(date +'%T')] ERRO: BACKUP_ENCRYPTION_KEY definida, mas nenhum secrets-*.tar.gz.enc encontrado." >&2
        exit 1
    fi
    DECRYPTED_TAR="$TMP_DIR/secrets.tar.gz"
    SECRETS_OUT="$TMP_DIR/secrets_extracted"
    mkdir -p "$SECRETS_OUT"
    verify_and_decrypt_etm "$LATEST_SECRETS" "$DECRYPTED_TAR"
    tar -tzf "$DECRYPTED_TAR" >/dev/null
    tar -xzf "$DECRYPTED_TAR" -C "$SECRETS_OUT"
    EXTRACTED_FILES="$(find "$SECRETS_OUT" -type f | wc -l | tr -d ' ')"
    if [ "$EXTRACTED_FILES" -eq 0 ]; then
        echo "[$(date +'%T')] ERRO: bundle de segredos descriptografado está vazio." >&2
        exit 1
    fi
    echo "[$(date +'%T')] Bundle de segredos validado com sucesso ($EXTRACTED_FILES arquivo(s), $(basename "$LATEST_SECRETS"))"
else
    echo "[$(date +'%T')] Aviso: BACKUP_ENCRYPTION_KEY não definida; descriptografia de segredos ignorada."
fi

echo "[$(date +'%T')] Verificação de restore concluída com sucesso!"
