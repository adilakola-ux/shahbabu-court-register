$Root = Split-Path -Parent $PSScriptRoot
$ScriptPath = Join-Path $PSScriptRoot "daily-run.ps1"
$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptPath`""
# Run daily at 8:00 PM IST (after Nagpur Bench causelist & daily orders are uploaded)
$Trigger = New-ScheduledTaskTrigger -Daily -At 8:00PM
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName "ShahBabuCourtRegisterDailySync" -Action $Action -Trigger $Trigger -Settings $Settings -Description "Daily sync of Bombay High Court (Nagpur Bench) cases, orders, and causelist for ShahBabu Education Society." -Force
Write-Host "Scheduled task 'ShahBabuCourtRegisterDailySync' registered for 8:00 PM daily!"
