#!/bin/sh
# Cópia diária do banco e dos arquivos. Uso: backup.sh [uma-vez]
set -eu
DESTINO=${DESTINO:-/backups}
MANTER_DIAS=${MANTER_DIAS:-14}

fazer() {
  data=$(date -u +%Y%m%d-%H%M%S)
  # Grava com nome provisório: um arquivo pela metade nunca parece um backup válido.
  pg_dump --format=custom --file="$DESTINO/banco-$data.dump.parcial"
  pg_restore --list "$DESTINO/banco-$data.dump.parcial" >/dev/null
  mv "$DESTINO/banco-$data.dump.parcial" "$DESTINO/banco-$data.dump"
  tar -czf "$DESTINO/arquivos-$data.tar.gz.parcial" -C /dados uploads
  mv "$DESTINO/arquivos-$data.tar.gz.parcial" "$DESTINO/arquivos-$data.tar.gz"
  find "$DESTINO" -type f \( -name 'banco-*' -o -name 'arquivos-*' \) -mtime +"$MANTER_DIAS" -delete
  echo "backup $data concluído"
}

if [ "${1:-}" = "uma-vez" ]; then fazer; exit 0; fi
while true; do
  fazer || echo "FALHA NO BACKUP" >&2
  sleep 86400
done
