#!/bin/sh
# Restaura o backup mais recente num banco temporário e confere o conteúdo. Não toca no banco em uso.
set -eu
DESTINO=${DESTINO:-/backups}
dump=$(ls -1t "$DESTINO"/banco-*.dump | head -1)
arquivos=$(ls -1t "$DESTINO"/arquivos-*.tar.gz | head -1)
temporario="teste_restauracao_$$"

createdb "$temporario"
trap 'dropdb --force "$temporario"' EXIT
pg_restore --exit-on-error --no-owner --dbname="$temporario" "$dump"

for tabela in Usuario Propriedade Talhao Safra Despesa Apontamento; do
  restaurado=$(psql -tAc "SELECT count(*) FROM \"$tabela\"" "$temporario")
  atual=$(psql -tAc "SELECT count(*) FROM \"$tabela\"")
  echo "$tabela: $restaurado no backup, $atual agora"
done
tar -tzf "$arquivos" >/dev/null
echo "Restauração conferida: $(basename "$dump") e $(basename "$arquivos")"
