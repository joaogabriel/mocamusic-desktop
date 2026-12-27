# Downloads the Windows sidecars (yt-dlp, ffmpeg, deno) into src-tauri/binaries.
# yt-dlp and deno are pinned to a version and a SHA-256 published by upstream.
# To upgrade, change the version and copy the new hash from the upstream release page:
#   yt-dlp: SHA2-256SUMS asset of the release (line "yt-dlp.exe")
#   deno:   deno-x86_64-pc-windows-msvc.zip.sha256sum asset of the release
# ffmpeg (BtbN builds) has no stable versioned URL: the zip is verified against the
# checksums.sha256 published in the same release, which only detects corrupted downloads.
$ErrorActionPreference = 'Stop'

$YtDlpVersion = '2026.12.12'
$YtDlpSha256 = '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6'
$DenoVersion = 'v2.9.9'
$DenoSha256 = 'efdeb5d780faba02b4af2dddaaae6b360c188f97f0e43774df56e0240b7aeade'
$FfmpegBaseUrl = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest'
$FfmpegZip = 'ffmpeg-master-latest-win64-gpl.zip'
$DestinationDir = 'src-tauri/binaries'

function Get-File {
    param([string]$Uri, [string]$OutFile)
    curl.exe --fail --location --retry 3 --silent --show-error -o $OutFile $Uri
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $Uri" }
}

function Assert-Sha256 {
    param([string]$Path, [string]$ExpectedHash)
    $actualHash = (Get-FileHash -Path $Path -Algorithm SHA256).Hash.ToLower()
    if ($actualHash -ne $ExpectedHash.ToLower()) {
        throw "SHA-256 mismatch for $Path (expected $ExpectedHash, got $actualHash)"
    }
}

function Copy-ExeFromZip {
    param([string]$ZipPath, [string]$ExeName, [string]$Destination)
    $extractDir = "$ZipPath-extract"
    Expand-Archive -Path $ZipPath -DestinationPath $extractDir -Force
    $exe = Get-ChildItem -Path $extractDir -Recurse -Filter $ExeName | Select-Object -First 1
    if (-not $exe) { throw "$ExeName not found in $ZipPath" }
    Copy-Item -Path $exe.FullName -Destination $Destination
    Remove-Item -Path $ZipPath -Force
    Remove-Item -Path $extractDir -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $DestinationDir | Out-Null

$ytDlpPath = "$DestinationDir/yt-dlp-x86_64-pc-windows-msvc.exe"
Get-File -Uri "https://github.com/yt-dlp/yt-dlp/releases/download/$YtDlpVersion/yt-dlp.exe" -OutFile $ytDlpPath
Assert-Sha256 -Path $ytDlpPath -ExpectedHash $YtDlpSha256

Get-File -Uri "$FfmpegBaseUrl/checksums.sha256" -OutFile 'ffmpeg-checksums.sha256'
$ffmpegLine = Get-Content 'ffmpeg-checksums.sha256' | Where-Object { $_ -match "\s$FfmpegZip$" } | Select-Object -First 1
if (-not $ffmpegLine) { throw "Checksum for $FfmpegZip not found" }
$ffmpegSha256 = ($ffmpegLine -split '\s+')[0]
Remove-Item -Path 'ffmpeg-checksums.sha256' -Force
Get-File -Uri "$FfmpegBaseUrl/$FfmpegZip" -OutFile $FfmpegZip
Assert-Sha256 -Path $FfmpegZip -ExpectedHash $ffmpegSha256
Copy-ExeFromZip -ZipPath $FfmpegZip -ExeName 'ffmpeg.exe' -Destination "$DestinationDir/ffmpeg-x86_64-pc-windows-msvc.exe"

$denoZip = 'deno-x86_64-pc-windows-msvc.zip'
Get-File -Uri "https://github.com/denoland/deno/releases/download/$DenoVersion/$denoZip" -OutFile $denoZip
Assert-Sha256 -Path $denoZip -ExpectedHash $DenoSha256
Copy-ExeFromZip -ZipPath $denoZip -ExeName 'deno.exe' -Destination "$DestinationDir/deno-x86_64-pc-windows-msvc.exe"
