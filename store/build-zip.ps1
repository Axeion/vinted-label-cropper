# Builds the Chrome Web Store upload zip from the committed extension files.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File store\build-zip.ps1
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content "$root\manifest.json" -Raw | ConvertFrom-Json).version
$out = "$root\store\4x6-label-cropper-for-vinted-$version.zip"
git -C $root archive --format=zip -o $out HEAD -- manifest.json background.js cropper.html cropper.css cropper.js card.js detect.js icons lib LICENSE
Write-Output "Built $out"
