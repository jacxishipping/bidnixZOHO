#requires -Version 5
<#
.SYNOPSIS
  Seals a plaintext Kubernetes Secret manifest into a SealedSecret using
  the public cert at k8s/sealed-secrets/pub-cert.pem.
.EXAMPLE
  ./scripts/seal-secret.ps1 -InputPath k8s/secrets.yaml -OutputPath k8s/sealed-secrets/secrets-sealed.yaml
#>
param(
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [string]$CertPath = 'k8s/sealed-secrets/pub-cert.pem'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command kubeseal -ErrorAction SilentlyContinue)) {
  throw 'kubeseal not found on PATH. See k8s/sealed-secrets/README.md'
}
if (-not (Test-Path $CertPath)) {
  throw "Public cert $CertPath missing. Run 'kubeseal --fetch-cert > $CertPath' first."
}
if (-not (Test-Path $InputPath)) {
  throw "Input file $InputPath does not exist."
}

Get-Content $InputPath -Raw | kubeseal --format yaml --cert $CertPath | Set-Content -Path $OutputPath -Encoding utf8
Write-Host "Sealed $InputPath -> $OutputPath"
