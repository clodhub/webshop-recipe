#!/bin/zsh
# The final runs, once, on one recipe archive: the ten-set install proof (try_install.py, every unpublished provider packed,
# stripe-payments 0.3.0 from commit 3fe71f1: library.json lists it, so try_install.py packs it from the --components folder
# made here and refuses --pack for it), then the substitution proofs from its store, each with --bind stripe-payments=f1676c43…,
# then every lock checked for the one recipe archive and that stripe-payments archive.
#   final-runs.sh TAG [WORKSPACE] [RECIPE]
# TAG names the work folders ($F/final-TAG-install, $F/proof-{forms,files,kept,mail,icons}-TAG, $F/components-TAG), which must
# not exist. WORKSPACE (default $TMP/webshop-theme-rehearsal) gives clod/, components/ and classes/; RECIPE (default
# WORKSPACE/recipes/webshop) the recipe, whose authoring/try_install.py runs. Ports: INSTALL_PORT (default 3310), PROOF_PORT
# (default 3311) and MONGOD_PORT (default 27310), each checked free first. The scripts are those beside this file ($D): the
# proofs keep node_modules, .next, src/generated and data through each update and end it with clod finish-update.
set -euo pipefail
F=/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/foundations
D=$F/declared
INSTALL_PORT=${INSTALL_PORT:-3310}
PROOF_PORT=${PROOF_PORT:-3311}
MONGOD_PORT=${MONGOD_PORT:-27310}
TAG=$1
WORKSPACE=${2:-/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-theme-rehearsal}
RECIPE=${3:-$WORKSPACE/recipes/webshop}
PY=/Users/george/.pyenv/versions/3.12.8/bin/python3.12
STRIPE_COMMIT=3fe71f1
STRIPE_ARCHIVE=f1676c43907960d269e6cbed4765bfd2caa50ded19bb675fcc5916cf7e1c6821
STRIPE_REPOSITORY=/Users/george/Projects/com/my/components/stripe-payments
# theme-2.0 (a copy of foundations/declared/final-runs.sh with PROVIDERS, LOOKS and the binds changed): the three looks are
# unpublished too, and each is bound to the archive ClodHub reviewed (classes/proof/theme-outline-package-serial-reviews.json).
PROVIDERS=(lucide-icons tabler-icons filesystem-objects s3-objects radix-forms base-forms theme-noir theme-ivory theme-sage)
LOOKS=(theme-noir=32393eb9ab1a9e1020791ff83d0b5d9e0ec4b4eefa9e879be6367b5f0b8cc9bc theme-ivory=7c598c7c6bd03f6a7136de40ced7963afa1a6a78641a8e2ffd150c8c8f5f020e theme-sage=1b22310d8d82c41c46f393ff39797f00385a3e8e6b65b75a5d8ba67e7fb284f7)
binds=(); packages=(); for item in $LOOKS; do binds+=(--bind $item); packages+=(--package $item); done
W=$F/final-$TAG-install
export TMPDIR=$F/tmp/
for folder in $W $F/components-$TAG $F/proof-{forms,files,kept,mail,icons}-$TAG; do
  [[ -e $folder ]] && { echo "$folder exists"; exit 2; }
done
for port in $INSTALL_PORT $PROOF_PORT $MONGOD_PORT; do
  lsof -nP -iTCP:$port -sTCP:LISTEN > /dev/null && { echo "port $port is in use"; exit 2; }
done
cd $WORKSPACE

# Our components and the unpublished providers, stripe-payments from commit 3fe71f1 (its archive must be f1676c43…).
$PY -B $D/components_for_trial.py $F/components-$TAG $PROVIDERS --at stripe-payments=$STRIPE_COMMIT \
  --repository stripe-payments=$STRIPE_REPOSITORY --workspace $WORKSPACE || exit 1

packs=(); for name in $PROVIDERS; do packs+=(--pack $name); done
CLOD_CHECKOUT=$WORKSPACE/clod $PY -B $RECIPE/authoring/try_install.py shop-on-own-machine spanish-on-netlify practice-on-vercel-medium \
  brochure-only gift-cards-only home-visits members-and-mongodb-on-own-machine large-on-vercel no-deposit files-on-netlify-trial \
  --recipe $RECIPE --components $F/components-$TAG $packs --mongod /usr/local/bin/mongod --mongod-port $MONGOD_PORT --port $INSTALL_PORT \
  --keep --work $W > $W.log 2>&1
echo "install exit $?"

RECIPE_ARCHIVE=$($PY -c "
import json, sys
recipe = json.load(open('$RECIPE/recipe.json'))
entries = json.load(open('$W/store/catalogue.json'))['entries']
print(next(e['digest'] for e in entries if e['name'] == recipe['name'] and e['version'] == recipe['version']))") || exit 1
echo "recipe archive $RECIPE_ARCHIVE"

common=(--store $W/store --policy $W/identities/policy.json --owner-key $W/identities/owner.pem --port $PROOF_PORT --workspace $WORKSPACE --recipe $RECIPE
        --bind stripe-payments=$STRIPE_ARCHIVE $binds)
$PY -B $T/theme-final/supplement/prove_substitution.py forms --work $F/proof-forms-$TAG $common > $F/proof-forms-$TAG.log 2>&1; echo "forms exit $?"
$PY -B $T/theme-final/supplement/prove_substitution.py files --work $F/proof-files-$TAG $common > $F/proof-files-$TAG.log 2>&1; echo "files exit $?"
$PY -B $T/theme-final/supplement/prove_substitution.py kept --work $F/proof-kept-$TAG --app $F/proof-files-$TAG/files-app --answers $F/proof-files-$TAG/files-answers.json \
  --exported $F/proof-files-$TAG/files-1.ndjson $common > $F/proof-kept-$TAG.log 2>&1; echo "kept exit $?"
$PY -B $T/theme-final/supplement/prove_substitution.py mail --work $F/proof-mail-$TAG --identities $W/identities $common > $F/proof-mail-$TAG.log 2>&1; echo "mail exit $?"
$PY -B $T/theme-final/supplement/prove_substitution.py icons --work $F/proof-icons-$TAG $common > $F/proof-icons-$TAG.log 2>&1; echo "icons exit $?"

# Every lock names the one recipe archive and stripe-payments' f1676c43…
$PY -B $D/check_locks.py $RECIPE_ARCHIVE $W $F/proof-{forms,files,kept,mail,icons}-$TAG --package stripe-payments=$STRIPE_ARCHIVE $packages \
  --json $F/locks-$TAG.json | tail -3
