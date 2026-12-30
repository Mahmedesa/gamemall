# Run in the project folder (the one that has "server" and "game-mall-frontend").
# Downloads the 3D avatar files that git does not carry. Only adds files; safe to run again.
$live = 'https://xcitymall.ddns.net/gmaemalling/server/upload/avatars/v1/'
$dir = Join-Path (Get-Location) 'server\upload\avatars\v1'
if (-not (Test-Path 'server\routes\api.php')) { Write-Host 'STOP: open PowerShell in the project folder first.'; return }
New-Item -ItemType Directory -Force $dir | Out-Null
curl.exe -sSf --compressed -o "$dir\manifest.tmp" ($live + 'manifest.json')
if ($LASTEXITCODE) { Write-Host 'STOP: no answer from the live website.'; return }
$files = @((Get-Content -Raw "$dir\manifest.tmp" | ConvertFrom-Json).sha256.PSObject.Properties)
function Get-Missing { @($files | Where-Object { $p = "$dir\$($_.Name)"; -not (Test-Path $p) -or (Get-FileHash $p).Hash -ne $_.Value }) }
$need = Get-Missing
Write-Host "$($need.Count) of $($files.Count) avatar files to download. This can take several minutes."
if ($need.Count) {
  $list = foreach ($f in $need) { 'url = "' + $live + $f.Name + '"'; 'output = "' + ("$dir\$($f.Name)" -replace '\\', '/') + '"' }
  $list | Set-Content -Encoding Ascii "$dir\list.tmp"
  curl.exe -Sf --compressed --retry 3 --parallel --parallel-max 6 -K "$dir\list.tmp"
  Remove-Item "$dir\list.tmp"
}
$left = Get-Missing
if ($left.Count) { Write-Host "$($left.Count) files are still missing. Run this again."; return }
Move-Item -Force "$dir\manifest.tmp" "$dir\manifest.json"
Write-Host "Done: $($files.Count) avatar files are ready."
