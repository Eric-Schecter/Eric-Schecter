#!/usr/bin/env bash
set -euo pipefail

# Only the most recent summary belongs on this dedicated branch.
ref=refs/heads/orbit-card
msg='Refresh Agent Orbit profile card'
old=$(git ls-remote --refs origin "$ref" | cut -f1)
if [[ -n "$old" ]]; then
  git fetch --quiet --no-tags --depth=1 origin "$ref"
  [[ $(git rev-parse FETCH_HEAD) == "$old" &&
     $(git log -1 --format=%s FETCH_HEAD) == "$msg" &&
     $(git ls-tree -r --name-only FETCH_HEAD) == orbit.svg ]] || {
    echo 'The orbit-card branch changed or has unrelated content. Refusing to replace it.' >&2
    exit 1
  }
fi

test -s "$1"
blob=$(git hash-object -w -- "$1")
tree=$(printf '100644 blob %s\torbit.svg\n' "$blob" | git mktree)
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$tree" -m "$msg")
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' \
  push --force-with-lease="$ref:$old" origin "$commit:$ref"
