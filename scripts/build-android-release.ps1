$ErrorActionPreference = 'Stop'

# Build the signed Android App Bundle and APK for MethodFlow AI.
# Reads signing secrets from the gitignored .env.signing at the repo root.

$repo = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repo '.env.signing'
if (-not (Test-Path $envFile)) { throw "Missing $envFile" }

Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
  }
}

$env:JAVA_HOME = 'C:\Users\konza\AppData\Local\Programs\jdk-21'
$env:ANDROID_HOME = 'C:\Users\konza\AppData\Local\Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"

$gradle = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-9.8.2-all" -Recurse -Filter gradle.bat -ErrorAction SilentlyContinue |
  Select-Object -First 1 -ExpandProperty FullName
if (-not $gradle) { throw 'Gradle 9.8.2 distribution not found; run the wrapper once or install Gradle.' }

Push-Location (Join-Path $repo 'android')
try {
  & $gradle assembleRelease bundleRelease --no-daemon --offline --console=plain
  if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

Write-Output ''
Write-Output 'Signed artifacts:'
Get-ChildItem (Join-Path $repo 'android\app\build\outputs\apk\release') -Filter *.apk -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ("  APK: " + $_.FullName + " (" + [math]::Round($_.Length / 1MB, 2) + " MB)") }
Get-ChildItem (Join-Path $repo 'android\app\build\outputs\bundle\release') -Filter *.aab -ErrorAction SilentlyContinue |
  ForEach-Object { Write-Output ("  AAB: " + $_.FullName + " (" + [math]::Round($_.Length / 1MB, 2) + " MB)") }
