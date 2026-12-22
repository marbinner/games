#!/bin/sh
# Build a Pages commit from tracked browser files only. Leave the working tree alone.
set -eu
cd "$(dirname "$0")"
git fetch --no-tags origin refs/heads/gh-pages
parent=$(git rev-parse FETCH_HEAD)
# The music tree includes tracks.js, classics.js, the piano and credits.
tree=$(git ls-tree HEAD -- .nojekyll index.html math.html falling.html rhythm.html \
  key-fluency.js typing-storage.js game.js math.js fluency.js storage.js practice.js \
  falling.js falling-ui.js rhythm.js rhythm-ui.js rhythm-audio.js piano-scores.js \
  style.css math.css falling.css rhythm.css fonts music | git mktree)
if [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then
  echo 'Pages already has these files.'
  exit 0
fi
commit=$(git commit-tree "$tree" -p "$parent" -m "Publish trainers from $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
