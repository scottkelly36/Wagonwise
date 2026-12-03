<#
.SYNOPSIS
  Builds the driver app from main and sends it to Google Play and App Store Connect.

.DESCRIPTION
  Android: starts the "Driver app release" workflow on GitHub (mode build). It builds the app, uploads it to
  Google Play's internal testing track and moves the driver-app/production tag.
  iPhone: builds with EAS from this computer and uploads that build to App Store Connect. EAS may ask you to
  sign in to Apple; answer in this window.

  Neither upload sends anything for review or releases it to drivers. You do that in the two stores.

  Nothing is built until every check has passed and you have typed the version number.

.EXAMPLE
  .\scripts\release-store-builds.ps1 -DryRun
  Runs the checks only. Builds and uploads nothing.

.EXAMPLE
  .\scripts\release-store-builds.ps1
  Both stores.

.EXAMPLE
  .\scripts\release-store-builds.ps1 -Platform ios
  One store only, for example after the other one worked and this one failed.
#>
param(
  [ValidateSet('both', 'android', 'ios')]
  [string]$Platform = 'both',
  [switch]$DryRun,
  # Build even though this version already seems to have been built.
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$repo = 'scottkelly36/Wagonwise'
$workflow = 'driver-app-release.yml'
$tag = 'driver-app/production'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'apps\driver-app'
$doAndroid = $Platform -ne 'ios'
$doIos = $Platform -ne 'android'
$problems = New-Object System.Collections.Generic.List[string]

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }
function Write-Pass([string]$Text) { Write-Host "  ok    $Text" -ForegroundColor Green }
function Write-Note([string]$Text) { Write-Host "  note  $Text" -ForegroundColor Yellow }
function Add-Problem([string]$Text) {
  Write-Host "  stop  $Text" -ForegroundColor Red
  $problems.Add($Text)
}

# PowerShell does not stop when git, gh, eas or pnpm fail, so every such call that matters is checked.
function Assert-LastCommand([string]$What) {
  if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)." }
}

function Get-AppVersion([string]$Ref) {
  $text = git show "${Ref}:apps/driver-app/app.config.ts" | Out-String
  Assert-LastCommand "Reading the app version at $Ref"
  if ($text -notmatch "(?m)^\s*version:\s*'([0-9]+\.[0-9]+\.[0-9]+)'") { throw "No app version found at $Ref." }
  return $Matches[1]
}

function Get-LatestManualRun {
  $json = gh run list --repo $repo --workflow $workflow --event workflow_dispatch --limit 1 --json 'databaseId,status,conclusion,url' | Out-String
  Assert-LastCommand 'Listing the release runs'
  return ($json | ConvertFrom-Json | ForEach-Object { $_ } | Select-Object -First 1)
}

Push-Location $root
try {
  Write-Step 'Tools and sign-ins'
  $tools = @('git', 'node')
  if ($doAndroid) { $tools += 'gh' }
  if ($doIos) { $tools += @('eas', 'pnpm') }
  foreach ($tool in $tools) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is not installed or not on the PATH." }
  }
  Write-Pass "found $($tools -join ', ')"
  if ($doAndroid) {
    gh auth status | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Pass 'signed in to GitHub' } else { Add-Problem 'Not signed in to GitHub. Run: gh auth login' }
  }
  if ($doIos) {
    Push-Location $app
    # Take all the output before picking a line: cutting the pipe short loses the exit code.
    try { $who = @(eas whoami) } finally { Pop-Location }
    if ($LASTEXITCODE -eq 0) { Write-Pass "signed in to Expo as $($who[0])" } else { Add-Problem 'Not signed in to Expo. Run: eas login' }
  }

  Write-Step 'The code to be released'
  git fetch --quiet origin main
  Assert-LastCommand 'Fetching main'
  git fetch --quiet --force origin "refs/tags/${tag}:refs/tags/${tag}"
  Assert-LastCommand 'Fetching the production tag'
  $main = git rev-parse origin/main
  Assert-LastCommand 'Reading main'
  $head = git rev-parse HEAD
  Assert-LastCommand 'Reading this checkout'
  if ($head -eq $main) {
    Write-Pass "this checkout is main as it is on GitHub ($($main.Substring(0, 8)))"
  } else {
    Add-Problem 'This checkout is not the latest main. Run: git switch main   then: git pull --ff-only'
  }
  $changed = @(git status --porcelain --untracked-files=no)
  Assert-LastCommand 'Checking for changes'
  if ($changed.Count -eq 0) { Write-Pass 'no uncommitted changes' } else { Add-Problem "Uncommitted changes: $($changed -join '; ')" }
  $untracked = @(git status --porcelain | Where-Object { $_ -like '??*' })
  if ($untracked.Count -gt 0) {
    Write-Note 'Files git does not track. The iPhone build uploads them too, so check they belong:'
    $untracked | ForEach-Object { Write-Host "          $($_.Substring(3))" }
  }

  $version = Get-AppVersion 'origin/main'
  $released = Get-AppVersion "refs/tags/$tag"
  Write-Pass "version on main is $version (last Android release: $released)"

  if ($doAndroid) {
    Write-Step 'Android'
    if ([version]$version -gt [version]$released) {
      Write-Pass "$version has not been released to Google Play yet"
    } elseif ($Force) {
      Write-Note "$version looks already released; building again because of -Force"
    } else {
      Add-Problem "$version looks already built for Google Play. Use -Platform ios for iPhone only, or -Force to build again."
    }
    $last = Get-LatestManualRun
    if ($null -ne $last -and $last.status -ne 'completed') {
      Add-Problem "A release run is already going: $($last.url)"
    } elseif ($null -ne $last -and $last.conclusion -ne 'success') {
      Write-Note "The last manual release run did not succeed: $($last.url)"
    } elseif ($null -ne $last) {
      Write-Pass 'the last manual release run succeeded'
    }
  }

  if ($doIos) {
    Write-Step 'iPhone'
    Push-Location $app
    try {
      $json = eas build:list --platform ios --build-profile production --app-version $version --limit 10 --json --non-interactive | Out-String
    } finally { Pop-Location }
    Assert-LastCommand 'Listing iPhone builds'
    $existing = @($json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.status -notin @('ERRORED', 'CANCELED') })
    if ($existing.Count -eq 0) {
      Write-Pass "no $version iPhone build exists yet"
    } elseif ($Force) {
      Write-Note "a $version iPhone build exists; building another because of -Force"
    } else {
      $found = ($existing | ForEach-Object { "build $($_.appBuildVersion) $($_.status)" }) -join ', '
      Add-Problem "A $version iPhone build already exists ($found). To upload a finished one: cd apps\driver-app, then: eas submit --platform ios --latest. To build another, use -Force."
    }
  }

  Write-Step 'The live server'
  $env:WAIT_MINUTES = '1'
  try { node .github/scripts/wait-for-api.mjs } finally { Remove-Item Env:\WAIT_MINUTES }
  if ($LASTEXITCODE -eq 0) { Write-Pass 'the server has the routes the app needs' } else { Add-Problem 'The live server is missing routes the app needs (listed above).' }

  if ($problems.Count -gt 0) {
    Write-Host "`nNothing was built. Fix the $($problems.Count) item(s) marked 'stop' above and run this again." -ForegroundColor Red
    exit 1
  }

  $stores = @()
  if ($doAndroid) { $stores += 'Google Play (internal testing)' }
  if ($doIos) { $stores += 'App Store Connect' }
  if ($DryRun) {
    Write-Host "`nAll checks passed. Dry run: nothing was built. Without -DryRun this sends $version to $($stores -join ' and ')." -ForegroundColor Green
    exit 0
  }

  Write-Host "`nThis builds $version from main and uploads it to $($stores -join ' and '). Builds use your EAS allowance."
  $answer = Read-Host "Type $version to go ahead (anything else stops)"
  if ($answer -ne $version) {
    Write-Host 'Stopped. Nothing was built.'
    exit 1
  }

  # Before anything is started, so that a broken install stops both stores and not just the second.
  if ($doIos) {
    Write-Step 'Installing packages'
    pnpm install --frozen-lockfile
    Assert-LastCommand 'pnpm install'
  }

  $run = $null
  if ($doAndroid) {
    Write-Step 'Android: starting the build on GitHub'
    $before = Get-LatestManualRun
    gh workflow run $workflow --repo $repo --ref main -f mode=build
    Assert-LastCommand 'Starting the Android release'
    foreach ($attempt in 1..10) {
      Start-Sleep -Seconds 3
      $latest = Get-LatestManualRun
      if ($null -ne $latest -and ($null -eq $before -or $latest.databaseId -ne $before.databaseId)) {
        $run = $latest
        break
      }
    }
    if ($null -ne $run) {
      Write-Pass "started: $($run.url)"
    } else {
      Write-Note "Started, but the run is not listed yet. See https://github.com/$repo/actions/workflows/$workflow"
    }
  }

  if ($doIos) {
    Write-Step 'iPhone: building and uploading (15 to 30 minutes; answer any Apple sign-in questions here)'
    Push-Location $app
    try { eas build --platform ios --profile production --auto-submit } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) {
      throw "The iPhone build or upload failed. Read the message above. If Android started, it carries on: retry with -Platform ios. If the build finished and only the upload failed: cd apps\driver-app, then: eas submit --platform ios --latest"
    }
    Write-Pass 'the build command finished. EAS uploads to App Store Connect; follow the submission link above.'
  }

  Write-Step 'What is left for you'
  if ($doAndroid) {
    if ($null -ne $run) { Write-Host "  Watch the Android build:  gh run watch $($run.databaseId) --repo $repo --exit-status" }
    Write-Host '  Play Console: check the internal testing release, try it on a phone, then promote it.'
  }
  if ($doIos) {
    Write-Host "  App Store Connect: wait for Apple to process the build, try it in TestFlight, add it to version $version,"
    Write-Host '  fill in the sign-in details and review notes, then submit for review.'
  }
  Write-Host '  Set the update banner variables only once both stores show the new version.'
} finally {
  Pop-Location
}
