#!/usr/bin/env bash
# Gera os diagramas do documento a partir das fontes .mmd.
#
# Fundo CLARO de proposito: as imagens vao para paginas brancas. Com o fundo
# escuro do tema do app, as linhas de vinculo e as cardinalidades do DER
# ficavam ilegiveis (texto escuro sobre fundo quase preto).
#
# Uso: bash docs/gerar_diagramas.sh
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/assets/diagrams"
THEME="$DIR/mermaid-theme.json"

# O mermaid-cli roda com o cwd em outro lugar e nao resolve caminho
# relativo para a config — precisa de caminho absoluto (cygpath no Windows).
THEME_ABS="$(cd "$DIR" && pwd)/mermaid-theme.json"
THEME="$(cygpath -w "$THEME_ABS" 2>/dev/null || echo "$THEME_ABS")"

cd "$DIR"
for src in *.mmd; do
  out="${src%.mmd}.png"
  echo "  $src -> $out"
  npx --yes @mermaid-js/mermaid-cli@11 \
    -i "$src" -o "$out" -c "$THEME" -b white -w 1900 -s 2
done

echo "pronto: $DIR"
