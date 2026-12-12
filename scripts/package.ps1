param([switch]$Draft)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$metadata = cargo metadata --locked --no-deps --format-version 1 | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'Cargo metadata failed' }
$app = $metadata.packages[0]
$version = $app.version
if (!$Draft) {
    if ((Get-Content LICENSE -Raw).Contains('[COPYRIGHT HOLDER PENDING]')) { throw 'Confirm copyright first' }
    if ($app.repository -notmatch '^https://github.com/[^/]+/[^/]+$') { throw 'Set package.repository first' }
    if ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version") { throw 'Tag and manifest disagree' }
}
if ((rustc -vV) -notcontains 'host: x86_64-pc-windows-msvc') { throw 'Use Windows x64 MSVC' }
$lock = [IO.File]::ReadAllText("$PWD/Cargo.lock").Replace("`r`n","`n")
$digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($lock))).ToLowerInvariant()
if (!(Get-Content THIRD_PARTY_NOTICES.md -Raw).Contains($digest)) { throw 'Review notices for updated Cargo.lock' }
cargo test --locked
if ($LASTEXITCODE) { throw 'Tests failed' }
cargo build --locked --release --features tauri/custom-protocol
if ($LASTEXITCODE) { throw 'Release build failed' }
$name = "JiraQuickCapture-$version-windows-x64"
if ($Draft) { $name += '-draft' }
$stage = New-Item -ItemType Directory -Force -Path "dist/$name"
Copy-Item target/release/jira-quick-capture.exe "$stage/JiraQuickCapture.exe" -Force
$docs = @('LICENSE','THIRD_PARTY_NOTICES.md','README.md','CHANGELOG.md','SECURITY.md')
Copy-Item -LiteralPath $docs -Destination $stage -Force
$files = @('JiraQuickCapture.exe') + $docs | ForEach-Object { Join-Path $stage $_ }
$zip = "$PWD/dist/$name.zip"
Compress-Archive -LiteralPath $files -DestinationPath $zip -Force
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $name.zip" | Set-Content "$zip.sha256" -Encoding ascii
Write-Output "$hash  $zip"
