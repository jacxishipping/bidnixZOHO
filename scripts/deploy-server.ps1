param(
  [string]$RemoteUser = 'jacxishipping',
  [string]$RemoteHost = '8.229.68.109',
  [string]$RemotePath = '/home/jacxishipping/jxbidding',
  [string]$IdentityFile = "$HOME/.ssh/id_rsa",
  [string]$GitRef = 'HEAD',
  [switch]$ConfigOnly,
  [switch]$SkipSync,
  [switch]$ShowStatus,
  [switch]$AllowDirty,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

function Require-Command {
  param([string]$Name)

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Missing required command: $Name"
  }
}

function Invoke-Step {
  param(
    [string]$Message,
    [scriptblock]$Action
  )

  Write-Host "==> $Message"
  & $Action
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sshTarget = "$RemoteUser@$RemoteHost"
$resolvedIdentityFile = [System.IO.Path]::GetFullPath($IdentityFile)
$archiveName = "jxbidding-$($GitRef.Replace('/', '-')).tar"
$archivePath = Join-Path ([System.IO.Path]::GetTempPath()) $archiveName
$gitSha = (git -C $repoRoot rev-parse $GitRef).Trim()

Require-Command git
Require-Command ssh
Require-Command scp

if (-not (Test-Path $resolvedIdentityFile)) {
  throw "SSH identity file not found: $resolvedIdentityFile"
}

$dirtyEntries = git -C $repoRoot status --porcelain
if ($dirtyEntries -and -not $AllowDirty) {
  throw 'Working tree is dirty. Commit or stash changes first, or rerun with -AllowDirty to deploy the selected Git ref anyway.'
}

$deployArgs = @()
if ($ConfigOnly) {
  $deployArgs += '--config-only'
}

$deployArgString = if ($deployArgs.Count -gt 0) {
  ' ' + ($deployArgs -join ' ')
} else {
  ''
}

$syncCommandParts = @(
  "mkdir -p '$RemotePath'"
  "tar -xf ~/jxbidding-release.tar -C '$RemotePath'"
  "rm -f ~/jxbidding-release.tar"
  "if [ ! -f '$RemotePath/scripts/deploy-k8s.sh' ] || [ ! -f '$RemotePath/scripts/status-k8s.sh' ]; then echo 'Remote release is missing expected deployment scripts.' >&2; echo 'Top-level release contents:' >&2; ls -la '$RemotePath' >&2 || true; echo 'Scripts directory contents:' >&2; ls -la '$RemotePath/scripts' >&2 || true; exit 1; fi"
  "find '$RemotePath/scripts' -maxdepth 1 -type f -name '*.sh' -exec sed -i 's/\r$//' {} +"
  "chmod +x '$RemotePath/scripts/'*.sh"
)
$syncCommand = $syncCommandParts -join ' && '
$deployCommand = "sudo -v && cd '$RemotePath' && APP_GIT_SHA_OVERRIDE='$gitSha' bash ./scripts/deploy-k8s.sh$deployArgString"
$statusCommand = "cd '$RemotePath' && bash ./scripts/status-k8s.sh"

try {
  if (-not $SkipSync) {
    if ($DryRun) {
      Write-Host "DRY RUN: git -C $repoRoot archive --format=tar --output $archivePath $GitRef"
      Write-Host "DRY RUN: scp -i $resolvedIdentityFile $archivePath ${sshTarget}:~/jxbidding-release.tar"
      Write-Host "DRY RUN: ssh -i $resolvedIdentityFile $sshTarget $syncCommand"
    } else {
      Invoke-Step "Creating archive for $GitRef" {
        if (Test-Path $archivePath) {
          Remove-Item $archivePath -Force
        }

        git -C $repoRoot archive --format=tar --output $archivePath $GitRef
      }

      Invoke-Step "Uploading archive to $sshTarget" {
        scp -i $resolvedIdentityFile $archivePath "${sshTarget}:~/jxbidding-release.tar"
      }

      Invoke-Step "Extracting release into $RemotePath" {
        ssh -i $resolvedIdentityFile $sshTarget $syncCommand
      }
    }
  }

  if ($DryRun) {
    Write-Host "DRY RUN: ssh -tt -i $resolvedIdentityFile $sshTarget $deployCommand"
  } else {
    Invoke-Step "Running remote deploy" {
      ssh -tt -i $resolvedIdentityFile $sshTarget $deployCommand
    }
  }

  if ($ShowStatus) {
    if ($DryRun) {
      Write-Host "DRY RUN: ssh -i $resolvedIdentityFile $sshTarget $statusCommand"
    } else {
      Invoke-Step 'Running remote cluster status' {
        ssh -i $resolvedIdentityFile $sshTarget $statusCommand
      }
    }
  }
}
finally {
  if ((Test-Path $archivePath) -and -not $DryRun) {
    Remove-Item $archivePath -Force
  }
}