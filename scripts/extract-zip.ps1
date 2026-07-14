Add-Type -Assembly System.IO.Compression.FileSystem
$zipPath = Join-Path (Get-Location) 'truck_wheel_images.zip'
$outDir = Join-Path (Get-Location) 'public\rims'
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
Write-Host ("entries=" + $zip.Entries.Count)
foreach ($entry in $zip.Entries) {
  if ($entry.FullName.EndsWith('/')) { continue }
  $name = Split-Path $entry.FullName -Leaf
  $dest = Join-Path $outDir $name
  [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest, $true) | Out-Null
}
$zip.Dispose()
Write-Host ("extracted to " + $outDir)
