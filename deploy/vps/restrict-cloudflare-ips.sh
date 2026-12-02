#!/bin/bash
# ==============================================================================
# RIT SAAS — RESTRIÇÃO DE PORTAS 80/443 APENAS PARA IPS OFICIAIS DA CLOUDFLARE
# ==============================================================================
# Objetivo: impedir bypass direto ao IP da VPS (147.15.11.177:80/443), mantendo
#           SSH (22/tcp), loopback (lo) e conexões estabelecidas 100% intactos.
# Uso:
#   sudo bash deploy/vps/restrict-cloudflare-ips.sh --dry-run   # Apenas audita
#   sudo bash deploy/vps/restrict-cloudflare-ips.sh --apply     # Aplica e salva
#   sudo bash deploy/vps/restrict-cloudflare-ips.sh --status    # Mostra regras
# ==============================================================================

set -euo pipefail

CHAIN_NAME="RIT-CLOUDFLARE"
CF_IPV4_URL="https://www.cloudflare.com/ips-v4"
CF_IPV6_URL="https://www.cloudflare.com/ips-v6"
MODE="${1:---dry-run}"

usage() {
    cat <<'EOF'
Uso:
  restrict-cloudflare-ips.sh --dry-run   Mostra as regras que seriam aplicadas (padrão)
  restrict-cloudflare-ips.sh --apply     Aplica as regras iptables/ip6tables e persiste
  restrict-cloudflare-ips.sh --status    Exibe o estado atual da chain RIT-CLOUDFLARE
EOF
}

if [[ "$MODE" != "--dry-run" && "$MODE" != "--apply" && "$MODE" != "--status" ]]; then
    usage
    exit 1
fi

if [[ "$MODE" == "--status" ]]; then
    echo "=== IPv4 ($CHAIN_NAME) ==="
    iptables -L "$CHAIN_NAME" -n -v 2>/dev/null || echo "Chain $CHAIN_NAME não configurada em iptables."
    echo "=== IPv6 ($CHAIN_NAME) ==="
    ip6tables -L "$CHAIN_NAME" -n -v 2>/dev/null || echo "Chain $CHAIN_NAME não configurada em ip6tables."
    exit 0
fi

if [[ "$MODE" == "--apply" ]]; then
    if [[ "$(id -u)" -ne 0 ]]; then
        echo "ERRO: execute com sudo/root para aplicar regras no firewall." >&2
        exit 1
    fi
    for cmd in curl iptables ip6tables; do
        if ! command -v "$cmd" >/dev/null 2>&1; then
            echo "ERRO: comando obrigatório não encontrado: $cmd" >&2
            exit 1
        fi
    done
else
    if ! command -v curl >/dev/null 2>&1; then
        echo "ERRO: comando obrigatório não encontrado: curl" >&2
        exit 1
    fi
fi

echo "[1/4] Baixando faixas oficiais da Cloudflare (IPv4 e IPv6)..."
CF_V4_LIST="$(curl -fsSL --max-time 15 "$CF_IPV4_URL")"
CF_V6_LIST="$(curl -fsSL --max-time 15 "$CF_IPV6_URL")"

# Validação estrita contra páginas HTML de erro ou respostas vazias
mapfile -t V4_CIDRS < <(printf '%s\n' "$CF_V4_LIST" | grep -E '^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$')
mapfile -t V6_CIDRS < <(printf '%s\n' "$CF_V6_LIST" | grep -E '^[0-9a-fA-F:]+/[0-9]{1,3}$')

if [ "${#V4_CIDRS[@]}" -lt 10 ] || [ "${#V6_CIDRS[@]}" -lt 5 ]; then
    echo "ERRO: lista de CIDRs da Cloudflare inválida ou incompleta (v4=${#V4_CIDRS[@]}, v6=${#V6_CIDRS[@]}). Abortando sem alterar o firewall." >&2
    exit 1
fi
echo "      Obtidos ${#V4_CIDRS[@]} blocos IPv4 e ${#V6_CIDRS[@]} blocos IPv6."

run_fw() {
    if [[ "$MODE" == "--dry-run" ]]; then
        printf '[dry-run] %s\n' "$*"
    else
        "$@"
    fi
}

apply_family() {
    local bin="$1"
    shift
    local cidrs=("$@")

    echo "[2/4] Garantindo proteção anti-lockout (lo, RELATED/ESTABLISHED e SSH 22/tcp) em $bin..."
    if [[ "$MODE" == "--apply" ]]; then
        $bin -C INPUT -i lo -j ACCEPT 2>/dev/null || $bin -I INPUT 1 -i lo -j ACCEPT
        $bin -C INPUT -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT 2>/dev/null || $bin -I INPUT 2 -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
        $bin -C INPUT -p tcp --dport 22 -j ACCEPT 2>/dev/null || $bin -I INPUT 3 -p tcp --dport 22 -j ACCEPT
    else
        run_fw "$bin" -I INPUT 1 -i lo -j ACCEPT
        run_fw "$bin" -I INPUT 2 -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
        run_fw "$bin" -I INPUT 3 -p tcp --dport 22 -j ACCEPT
    fi

    echo "[3/4] Configurando chain isolada $CHAIN_NAME em $bin..."
    if [[ "$MODE" == "--apply" ]]; then
        $bin -N "$CHAIN_NAME" 2>/dev/null || true
        $bin -F "$CHAIN_NAME"
    else
        run_fw "$bin" -N "$CHAIN_NAME"
        run_fw "$bin" -F "$CHAIN_NAME"
    fi

    # Permite conexões já estabelecidas e loopback antes do filtro
    run_fw "$bin" -A "$CHAIN_NAME" -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT

    for cidr in "${cidrs[@]}"; do
        run_fw "$bin" -A "$CHAIN_NAME" -s "$cidr" -j ACCEPT
    done

    # Descarta qualquer conexão direta às portas web fora das faixas da Cloudflare
    run_fw "$bin" -A "$CHAIN_NAME" -j DROP

    # Conecta INPUT (serviços locais) e DOCKER-USER (containers Docker, ex: rit-caddy)
    # Somente portas 80/tcp, 443/tcp e 443/udp são direcionadas à chain RIT-CLOUDFLARE.
    # IMPORTANTE: inserir (-I) ANTES da regra padrão "-A DOCKER-USER -j RETURN" do Docker
    # (caso contrário -A fica após o RETURN e nunca é avaliada).
    if [[ "$MODE" == "--apply" ]]; then
        $bin -D INPUT ! -i lo -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME" 2>/dev/null || true
        $bin -D INPUT ! -i lo -p udp --dport 443 -j "$CHAIN_NAME" 2>/dev/null || true
        $bin -I INPUT 4 ! -i lo -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME"
        $bin -I INPUT 5 ! -i lo -p udp --dport 443 -j "$CHAIN_NAME"

        if $bin -L DOCKER-USER -n >/dev/null 2>&1; then
            # Remove saltos antigos (inclusive eventuais -A após RETURN) para garantir ordem determinística
            $bin -D DOCKER-USER -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME" 2>/dev/null || true
            $bin -D DOCKER-USER -p udp --dport 443 -j "$CHAIN_NAME" 2>/dev/null || true
            # Preserva tráfego interno entre bridges Docker antes do filtro externo (posições 1..3)
            $bin -C DOCKER-USER -i docker0 -j RETURN 2>/dev/null || $bin -I DOCKER-USER 1 -i docker0 -j RETURN
            $bin -C DOCKER-USER -i br-+ -j RETURN 2>/dev/null || $bin -I DOCKER-USER 2 -i br-+ -j RETURN
            $bin -C DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN 2>/dev/null || \
                $bin -I DOCKER-USER 3 -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
            # Insere filtro Cloudflare nas posições 4..5, ANTES do "-A DOCKER-USER -j RETURN" final do Docker
            $bin -I DOCKER-USER 4 -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME"
            $bin -I DOCKER-USER 5 -p udp --dport 443 -j "$CHAIN_NAME"
        fi
    else
        run_fw "$bin" -I INPUT 4 ! -i lo -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME"
        run_fw "$bin" -I INPUT 5 ! -i lo -p udp --dport 443 -j "$CHAIN_NAME"
        run_fw "$bin" -I DOCKER-USER 1 -i docker0 -j RETURN
        run_fw "$bin" -I DOCKER-USER 2 -i br-+ -j RETURN
        run_fw "$bin" -I DOCKER-USER 3 -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
        run_fw "$bin" -I DOCKER-USER 4 -p tcp -m multiport --dports 80,443 -j "$CHAIN_NAME"
        run_fw "$bin" -I DOCKER-USER 5 -p udp --dport 443 -j "$CHAIN_NAME"
    fi
}

apply_family "iptables" "${V4_CIDRS[@]}"
apply_family "ip6tables" "${V6_CIDRS[@]}"

echo "[4/4] Persistindo regras de firewall..."
if [[ "$MODE" == "--apply" ]]; then
    if command -v netfilter-persistent >/dev/null 2>&1; then
        netfilter-persistent save
    elif command -v iptables-save >/dev/null 2>&1 && [ -d /etc/iptables ]; then
        iptables-save > /etc/iptables/rules.v4
        ip6tables-save > /etc/iptables/rules.v6
    else
        echo "Aviso: netfilter-persistent não encontrado; regras ativas apenas até o próximo reboot." >&2
    fi
    echo "Concluído: portas 80/443 restritas exclusivamente às faixas da Cloudflare (SSH 22/tcp preservado)."
else
    echo "Dry-run concluído. Nenhuma alteração foi feita no firewall. Use --apply para ativar."
fi
