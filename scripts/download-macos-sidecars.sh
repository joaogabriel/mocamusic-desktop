#!/usr/bin/env bash
# Downloads the macOS sidecars (yt-dlp, deno, ffmpeg) into src-tauri/binaries so that
# `pnpm tauri dev` works on a fresh machine. It overwrites existing files in that directory.
#
# Every binary is pinned to a version and a SHA-256, and must run on this machine before it is installed.
# To upgrade, change the version and copy the new hash from the upstream release page:
#   yt-dlp: SHA2-256SUMS asset of the release (line "yt-dlp_macos")
#   deno:   deno-x86_64-apple-darwin.zip.sha256sum asset of the release
#   ffmpeg: digest that GitHub shows for the ffmpeg-darwin-x64.gz asset of eugeneware/ffmpeg-static
# ffmpeg has no official macOS build, so this uses a third-party static one. It does not depend on
# Homebrew libraries, which break the binary when they are upgraded separately.
set -euo pipefail

YT_DLP_VERSION="2026.12.12"
YT_DLP_SHA256="1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619"
DENO_VERSION="v2.9.9"
DENO_SHA256="a9b39ef1fb1839eb3a5c37573f3967ce43be4ea0cc0592cacec7a924b2f9e6cb"
FFMPEG_VERSION="b6.1.1"
FFMPEG_SHA256="929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106"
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

verify_runs() {
  if ! "$@" >/dev/null; then
    echo "Downloaded binary does not run on this machine: $*" >&2
    exit 1
  fi
}

download "https://github.com/yt-dlp/yt-dlp/releases/download/${YT_DLP_VERSION}/yt-dlp_macos" "${work_dir}/yt-dlp"
verify_sha256 "${work_dir}/yt-dlp" "${YT_DLP_SHA256}"

download "https://github.com/denoland/deno/releases/download/${DENO_VERSION}/deno-${TARGET_TRIPLE}.zip" "${work_dir}/deno.zip"
verify_sha256 "${work_dir}/deno.zip" "${DENO_SHA256}"
unzip -q -o "${work_dir}/deno.zip" deno -d "${work_dir}"

download "https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_VERSION}/ffmpeg-darwin-x64.gz" "${work_dir}/ffmpeg.gz"
verify_sha256 "${work_dir}/ffmpeg.gz" "${FFMPEG_SHA256}"
gunzip "${work_dir}/ffmpeg.gz"

chmod 755 "${work_dir}/yt-dlp" "${work_dir}/deno" "${work_dir}/ffmpeg"
verify_runs "${work_dir}/yt-dlp" --version
verify_runs "${work_dir}/deno" --version
verify_runs "${work_dir}/ffmpeg" -version

mkdir -p "${destination_dir}"
for sidecar in yt-dlp deno ffmpeg; do
  install -m 755 "${work_dir}/${sidecar}" "${destination_dir}/${sidecar}-${TARGET_TRIPLE}"
done

echo "Sidecars installed in ${destination_dir}"
