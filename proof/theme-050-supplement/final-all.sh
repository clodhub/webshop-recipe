#!/bin/zsh
# The final 0.5.0 proofs of theme-2.0, once, on one recipe archive packed once into one store, each run through frozen.sh
# (the frozen installer $R/clod: its path and tree digest at the head of each log, checked before and after):
#   1. check_storage.py: the declared folders of every design the recipe's tests name;
#   2. final-runs-theme.sh TAG (foundations/declared/final-runs.sh with the three looks packed and bound by ClodHub's reviewed
#      digests): the ten-set install proof, then the forms, files, kept-files, mail and icons swaps from its store, each with
#      --bind stripe-payments=f1676c43… and the looks' binds, every update keeping its folders and ending with finish-update;
#   3. the theme swap noir to ivory to night with files on (swap.py), from the same store;
#   4. the accent install (accent_check.py), from the same store;
#   5. every lock in all of them checked for the one recipe archive, stripe-payments' archive and the looks' (check_locks.py);
#   6. every installed assembly's declared folders against check_storage.py's (check_assemblies.py).
# Logs and the swap's and accent's folders go to $X/final/. Usage: final-all.sh [TAG]
set -euo pipefail
T=/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode
X=$T/theme-final
F=$T/foundations
D=$F/declared
R=$T/webshop-theme-rehearsal
S=$T/theme-staging
PY=/Users/george/.pyenv/versions/3.12.8/bin/python3.12
TAG=${1:-theme050d}
STRIPE_ARCHIVE=f1676c43907960d269e6cbed4765bfd2caa50ded19bb675fcc5916cf7e1c6821
LOOKS=(theme-noir=32393eb9ab1a9e1020791ff83d0b5d9e0ec4b4eefa9e879be6367b5f0b8cc9bc theme-ivory=7c598c7c6bd03f6a7136de40ced7963afa1a6a78641a8e2ffd150c8c8f5f020e
       theme-sage=1b22310d8d82c41c46f393ff39797f00385a3e8e6b65b75a5d8ba67e7fb284f7 theme=8d2d4fa5d729fd362b7baa8b906f0d9ddf762b7a43ac2c881b8edf6138a42681)
packages=(); for item in $LOOKS; do packages+=(--package $item); done
W=$F/final-$TAG-install
O=$X/final-$TAG
[[ -e $O ]] && { echo "$O exists"; exit 2 }
mkdir -p $O
export TMPDIR=$T/generic-shop/tmp/

zsh $X/frozen.sh $O/check-storage.log $PY -B $D/check_storage.py --workspace $R --recipe $R/recipes/webshop --json $O/storage-designs.json
echo "check_storage exit $?"

zsh $X/frozen.sh $O/final-runs.log zsh $X/final-runs-theme.sh $TAG $R $R/recipes/webshop
echo "final-runs exit $?"
RECIPE_ARCHIVE=$($PY -c "
import json
recipe = json.load(open('$R/recipes/webshop/recipe.json'))
entries = json.load(open('$W/store/catalogue.json'))['entries']
print(next(e['digest'] for e in entries if e['name'] == recipe['name'] and e['version'] == recipe['version']))") || exit 1
echo "recipe archive $RECIPE_ARCHIVE"

zsh $X/frozen.sh $O/swap.log $PY -B $S/swap.py --store-from $W --work $O/swap --port 3121 --files
echo "swap exit $?"
zsh $X/frozen.sh $O/accent.log $PY -B $T/theme-trial/accent_check.py --store-from $W --work $O/accent --port 3122
echo "accent exit $?"

zsh $X/frozen.sh $O/locks.log $PY -B $D/check_locks.py $RECIPE_ARCHIVE $W $F/proof-{forms,files,kept,mail,icons}-$TAG $O/swap $O/accent \
  --package stripe-payments=$STRIPE_ARCHIVE $packages --json $O/locks.json
echo "locks exit $?"
tail -3 $O/locks.log

zsh $X/frozen.sh $O/assemblies.log $PY -B $X/check_assemblies.py $O/storage-designs.json $W/designs $F/proof-{forms,files,kept,mail,icons}-$TAG \
  $O/swap $O/accent --json $O/assemblies.json
echo "assemblies exit $?"
tail -2 $O/assemblies.log
