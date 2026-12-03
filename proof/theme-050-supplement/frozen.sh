#!/bin/zsh
# Runs one final proof with the frozen installer: PYTHONPATH, CLOD_CHECKOUT and CLOD name it. LOG starts with the installer's
# path and tree digest (tree_digest.py), checked against installer.json first, and ends with the digest measured again.
# Usage: frozen.sh LOG COMMAND ...
T=/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode
F=$T/webshop-theme-rehearsal/clod
PY=/Users/george/.pyenv/versions/3.12.8/bin/python3.12
want=$($PY -B -c "import json; print(json.load(open('$T/theme-final/installer.json'))['treeSha256'])") || exit 3
log=$1
shift
now=$($PY -B $T/theme-final/tree_digest.py $F)
if [[ $now != $want ]]; then
  echo "the frozen installer $F changed: tree sha256 $now, recorded $want" | tee $log >&2
  exit 3
fi
{ echo "installer: $F (tree sha256 $want)"; echo "command: $*"; echo "started: $(date '+%Y-%m-%d %H:%M:%S')" } > $log
PYTHONPATH=$F CLOD_CHECKOUT=$F CLOD=$F "$@" >> $log 2>&1
code=$?
after=$($PY -B $T/theme-final/tree_digest.py $F)
echo "installer after: $F (tree sha256 $after, $([[ $after == $want ]] && echo unchanged || echo CHANGED)); ended $(date '+%Y-%m-%d %H:%M:%S'), exit $code" >> $log
[[ $after == $want ]] || exit 3
exit $code
