#!/usr/bin/env bash
# Downloads the macOS sidecars (yt-dlp, deno, ffmpeg) into src-tauri/binaries so that
# `pnpm tauri dev` works on a fresh machine. It overwrites existing files in that directory.
#
# yt-dlp and deno are pinned to a version and a SHA-256 published by upstream.
# To upgrade, change the version and copy the new hash from the upstream release page:
#   yt-dlp: SHA2-256SUMS asset of the release (line "yt-dlp_macos")
#   deno:   deno-x86_64-apple-darwin.zip.sha256sum asset of the release
# ffmpeg has no official macOS build with a published checksum, so this script only copies
# the ffmpeg found in PATH (e.g. `brew install ffmpeg`). That is fine for local development,
# but not portable enough to ship in a release.
set -euo pipefail

YT_DLP_VERSION="2026.12.12"
YT_DLP_SHA256="1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619"
DENO_VERSION="v2.9.9"
DENO_SHA256="a9b39ef1fb1839eb3a5c37573f3967ce43be4ea0cc0592cacec7a924b2f9e6cb"
TARGET_TRIPLE="x86_64-apple-darwin"

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
destination_dir="${repo_root}/src-tauri/binaries"
work_dir="$(mktemp -d)"
trap 'rm -rf "${work_dir}"' EXIT

download() {
  curl --fail --location --retry 3 --silent --show-error -o "$2" "$1"
}

verify_sha256() {
  local actual
  actual="$(shasum -a 256 "$1" | cut -d ' ' -f 1)"
  if [[ "${actual}" != "$2" ]]; then
    echo "SHA-256 mismatch for $1 (expected $2, got ${actual})" >&2
    exit 1
  fi
}

mkdir -p "${destination_dir}"

download "https://github.com/yt-dlp/yt-dlp/releases/download/${YT_DLP_VERSION}/yt-dlp_macos" "${work_dir}/yt-dlp"
verify_sha256 "${work_dir}/yt-dlp" "${YT_DLP_SHA256}"
install -m 755 "${work_dir}/yt-dlp" "${destination_dir}/yt-dlp-${TARGET_TRIPLE}"

download "https://github.com/denoland/deno/releases/download/${DENO_VERSION}/deno-${TARGET_TRIPLE}.zip" "${work_dir}/deno.zip"
verify_sha256 "${work_dir}/deno.zip" "${DENO_SHA256}"
unzip -q -o "${work_dir}/deno.zip" -d "${work_dir}/deno"
install -m 755 "${work_dir}/deno/deno" "${destination_dir}/deno-${TARGET_TRIPLE}"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ffmpeg not found in PATH. Install it (e.g. 'brew install ffmpeg') and run this script again." >&2
  exit 1
fi
install -m 755 "$(command -v ffmpeg)" "${destination_dir}/ffmpeg-${TARGET_TRIPLE}"

echo "Sidecars installed in ${destination_dir}"
