#!/usr/bin/env bash
# deploy.sh: derruba o DDTank (inclusive containers órfãos, em todas as distros WSL) e sobe uma versão nova
# sem acumular imagens nem cache de build.
#
# Uso (dentro da distro Ubuntu-22.04, na raiz do projeto):  ./deploy.sh
#
# O que ele faz:
#   1. Remove containers do projeto ddtank (por label do compose ou pelo nome "ddtank") neste engine
#      e nos engines das outras distros WSL (exceto as internas do Docker Desktop).
#   2. Derruba o stack atual com --remove-orphans e --rmi local (apaga a imagem do projeto).
#   3. Verifica se a porta do .env ainda responde por outro serviço antes de subir.
#   4. Sobe com build novo (--force-recreate) e espera o health check ficar "healthy".
#   5. Remove imagens penduradas (dangling) e cache de build com mais de 24 h.
#
# Não toca em containers de outros projetos, nem em volumes.

set -euo pipefail

PROJECT="ddtank"
CONTAINER="ddtank"
IMAGE_NAME="ddtank-app"
HEALTH_TIMEOUT_SEC=120

cd "$(dirname "$0")"

log() { printf '\n==> %s\n' "$*"; }
warn() { printf 'AVISO: %s\n' "$*" >&2; }

# Porta publicada pelo .env (padrão 3000), lida sem executar o arquivo.
PORT_VALUE="$(grep -E '^PORT=' .env 2>/dev/null | tail -n1 | cut -d= -f2 | tr -d '\r' || true)"
PORT_VALUE="${PORT_VALUE:-3000}"

# Remove os containers do projeto no engine atual.
remove_local_containers() {
  local ids
  ids="$(
    {
      docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}"
      docker ps -aq --filter "name=^${CONTAINER}$"
    } | sort -u | grep . || true
  )"
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    docker rm -f $ids >/dev/null
    echo "containers removidos neste engine: $(echo "$ids" | wc -l)"
  else
    echo "nenhum container do projeto neste engine"
  fi
}

# Remove containers do projeto nos outros engines WSL (ex.: distro "Ubuntu" de onde saiu o órfão).
remove_other_distros() {
  command -v wsl.exe >/dev/null 2>&1 || return 0
  local distro ids
  while IFS= read -r distro; do
    distro="$(echo "$distro" | tr -d '\r\0' | xargs)"
    [ -n "$distro" ] || continue
    [ "$distro" = "${WSL_DISTRO_NAME:-}" ] && continue
    case "$distro" in docker-desktop*) continue ;; esac
    ids="$(
      wsl.exe -d "$distro" --cd /tmp -- docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}" 2>/dev/null \
        | tr -d '\r' | grep . || true
    )"
    if [ -n "$ids" ]; then
      # shellcheck disable=SC2086
      wsl.exe -d "$distro" --cd /tmp -- docker rm -f $ids >/dev/null 2>&1 || warn "não consegui remover containers em $distro"
      echo "containers removidos na distro $distro: $(echo "$ids" | wc -l)"
    fi
  done < <(wsl.exe -l -q 2>/dev/null | tr -d '\r\0' | grep -v '^\s*$' || true)
}

log "1/5 Removendo containers órfãos do ${PROJECT}"
remove_local_containers
remove_other_distros

log "2/5 Derrubando o stack atual (e a imagem do projeto)"
docker compose down --remove-orphans --rmi local >/dev/null 2>&1 || true

log "3/5 Verificando a porta ${PORT_VALUE}"
if curl -s -m 2 "http://127.0.0.1:${PORT_VALUE}/api/health" | grep -q '"status":"ok"'; then
  warn "a porta ${PORT_VALUE} ainda responde ao health do ddtank. Pode existir outra instância (outro engine ou processo)."
  warn "Confira com: docker ps -a em cada distro. O deploy segue, mas pode falhar ao publicar a porta."
else
  echo "porta ${PORT_VALUE} livre"
fi

log "4/5 Build e subida (sem reaproveitar container antigo)"
docker compose up --build -d --force-recreate --remove-orphans

log "    aguardando health check (até ${HEALTH_TIMEOUT_SEC}s)"
status="starting"
for _ in $(seq 1 "$HEALTH_TIMEOUT_SEC"); do
  status="$(docker inspect --format '{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || echo missing)"
  [ "$status" = "healthy" ] && break
  [ "$status" = "unhealthy" ] && break
  sleep 1
done
if [ "$status" != "healthy" ]; then
  echo "ERRO: container ficou '${status}'. Últimos logs:" >&2
  docker compose logs --tail=60 >&2 || true
  exit 1
fi
echo "container healthy"
curl -s "http://127.0.0.1:${PORT_VALUE}/api/health" && echo

log "5/5 Limpando imagens penduradas e cache de build antigo"
docker image prune -f >/dev/null
docker builder prune -f --filter "until=24h" >/dev/null
docker image ls "${IMAGE_NAME}" --format '  {{.Repository}}:{{.Tag}} {{.ID}} {{.CreatedSince}}'

log "Deploy concluído: http://localhost:${PORT_VALUE}"
