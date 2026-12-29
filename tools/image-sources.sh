#!/bin/sh
# Collects the source code of the GPL and LGPL programs in the image, which has to be offered next to it:
# the build files and patches from Alpine and the original archives. Needs Docker and git.
# Usage: tools/image-sources.sh IMAGE TARGET.tar
set -eu
image="$1"
target="$2"
work="$(mktemp -d -p "$(dirname "$target")")"
trap 'rm -rf "$work"' EXIT
work="$(cd "$work" && pwd)"

docker run --rm --user 0 --entrypoint cat "$image" /lib/apk/db/installed > "$work/installed"
release="$(docker run --rm --entrypoint cat "$image" /etc/alpine-release | cut -d. -f1,2)"
awk -F: '/^L:.*GPL/ { on = 1 } /^o:/ { name = $2 } /^c:/ { commit = $2 } /^$/ { if (on) print name, commit; on = 0 }' \
  "$work/installed" | sort -u > "$work/packages"
[ -s "$work/packages" ] || { echo "No packages found in $image" >&2; exit 1; }

git init -q "$work/aports"
mkdir "$work/sources"
while read -r name commit; do
  git -C "$work/aports" fetch -q --depth 1 --filter=blob:none https://github.com/alpinelinux/aports.git "$commit"
  git -C "$work/aports" -c remote.origin.url=https://github.com/alpinelinux/aports.git \
    archive "$commit" "main/$name" | tar -x --strip-components 1 -C "$work/sources"
done < "$work/packages"
cp "$work/packages" "$work/sources/PACKAGES"

# abuild checks the archives against the checksums in the build files.
docker run --rm --user 0 --entrypoint sh -v "$work/sources:/sources" "$image" -euc '
  apk add -q --no-cache abuild
  for folder in /sources/*/; do
    cd "$folder"
    SRCDEST="$folder" DISTFILES_MIRROR="https://distfiles.alpinelinux.org/distfiles/v'"$release"'/" abuild -F fetch verify
    rm -rf src
  done
  chown -R "$(stat -c %u:%g /sources)" /sources' >&2
tar -cf "$target" -C "$work" sources
