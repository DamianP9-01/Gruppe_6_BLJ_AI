# Registrierung unter dem aktuellen Windows-Konto nur nach lokaler Freigabe.
param([Parameter(Mandatory)][ValidateSet("Backup","Monitoring")] [string]$Modus,
      [Parameter(Mandatory)] [string]$Ordner,
      [string]$Origin, [switch]$Aktivieren)
$ErrorActionPreference="Stop"
$python=(Get-Command python.exe).Source
$ziel=(Resolve-Path -LiteralPath $Ordner).Path
if ($ziel.StartsWith($PSScriptRoot,[StringComparison]::OrdinalIgnoreCase)) {throw "Separaten geschützten Zielordner wählen"}
if ($Modus -eq "Backup") {
    $arg='"{0}\inp_backup.py" export "{1}"' -f $PSScriptRoot,$ziel
    $trigger=New-ScheduledTaskTrigger -Daily -At '20:00'
} else {
    if ($Origin -notmatch '^https://[a-z0-9.-]+$') {throw "HTTPS-Origin fehlt"}
    $arg='"{0}\inp_monitor.py" "{1}" "{2}"' -f $PSScriptRoot,$Origin,$ziel
    $trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
}
$action=New-ScheduledTaskAction -Execute $python -Argument $arg -WorkingDirectory $PSScriptRoot
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
if (!$Aktivieren) {Write-Output "Vorschau INP-$Modus $python $arg"; return}
Register-ScheduledTask -TaskName "INP-$Modus" -Action $action -Trigger $trigger -Settings $settings -Description "BLJ Materialausleihe"
