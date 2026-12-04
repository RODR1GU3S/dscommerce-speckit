# Usage: powershell.exe -NoProfile -File frontend/tools/evidence.ps1 -Plan ... -RunId ... -Stage ...
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Plan,
    [Parameter(Mandatory = $true)][string]$RunId,
    [Parameter(Mandatory = $true)][string]$Stage
)

# Windows PowerShell 5.1 can represent native stderr as NativeCommandError.
# Cmdlets performing I/O must still explicitly use -ErrorAction Stop.
$ErrorActionPreference = 'Continue'
$coordinator010 = Join-Path $PSScriptRoot 'reconcile.mjs' -ErrorAction Stop
$global:LASTEXITCODE = $null
& node $coordinator010 run $Plan $RunId $Stage
$coordinatorExit010 = $LASTEXITCODE
if ($coordinatorExit010 -isnot [int]) {
    Write-Error 'E010_EXIT_UNAVAILABLE: launcher' -ErrorAction Continue
    exit 70
}
exit $coordinatorExit010
