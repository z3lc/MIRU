$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$version = "v2.5.0"
$archiveName = "aether-windows-x86_64.zip"
$url = "https://github.com/CluvexStudio/Aether/releases/download/$version/$archiveName"
$expectedSha256 = "5e1200abf0c4ad0ed26677d4af8622b08aa4adb8005abd9bd28ed1e03102ed0e"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$binaryDirectory = Join-Path $PSScriptRoot ""
$archive = Join-Path $env:TEMP $archiveName
$extract = Join-Path $env:TEMP "MIRU-Aether-$version"

Write-Host "Downloading official Aether $version for Windows x64..."
Invoke-WebRequest -Uri $url -OutFile $archive

$actualSha256 = (Get-FileHash -Path $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualSha256 -ne $expectedSha256) {
    Remove-Item $archive -Force -ErrorAction SilentlyContinue
    throw "Aether archive checksum mismatch. Expected $expectedSha256, received $actualSha256."
}

if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
Expand-Archive -Path $archive -DestinationPath $extract -Force

$aether = Get-ChildItem -Path $extract -Filter "aether.exe" -File -Recurse | Select-Object -First 1
if (-not $aether) { throw "The verified Aether archive did not contain aether.exe." }

$sidecar = Join-Path $binaryDirectory "aether-x86_64-pc-windows-msvc.exe"
Copy-Item $aether.FullName $sidecar -Force
Write-Host "Aether sidecar installed at $sidecar"

$pt = Get-ChildItem -Path $extract -Directory -Filter "pt" -Recurse | Select-Object -First 1
if ($pt) {
    $ptDestination = Join-Path $repoRoot "src-tauri/resources/aether/pt"
    if (Test-Path $ptDestination) { Remove-Item $ptDestination -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $ptDestination | Out-Null
    Copy-Item (Join-Path $pt.FullName "*") $ptDestination -Recurse -Force
    Write-Host "Aether optional transport files copied to $ptDestination"
}

Remove-Item $archive -Force -ErrorAction SilentlyContinue
Write-Host "Aether is ready for a MIRU Windows build."
