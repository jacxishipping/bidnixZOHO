$rules = @(
  @{Name="Expo Metro 8081"; Port=8081},
  @{Name="Expo Dev 19000"; Port=19000},
  @{Name="Expo Dev 19001"; Port=19001},
  @{Name="Expo Dev 19002"; Port=19002}
)
foreach ($r in $rules) {
  if (-not (Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName $r.Name -Direction Inbound -LocalPort $r.Port -Protocol TCP -Action Allow -Profile Any | Out-Null
    Write-Host "Added: $($r.Name)"
  } else {
    Write-Host "Exists: $($r.Name)"
  }
}
Read-Host "Press Enter to close"
