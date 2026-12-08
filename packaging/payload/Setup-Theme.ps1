param([ValidateSet('Check','Stage','Install','Uninstall')][string]$Action='Install',[string]$InstallRoot=(Join-Path $env:USERPROFILE 'CodexGlass'))
$ErrorActionPreference='Stop'
Import-Module Microsoft.PowerShell.Utility -ErrorAction Stop
. (Join-Path $PSScriptRoot 'New-CodexWatcherTriggers.ps1')
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$product='CodexGlassThemes';$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if($InstallRoot -notmatch '^[A-Za-z]:[\\/].+' -or $InstallRoot.Substring(2).Contains(':')){
    throw 'Choose an absolute folder path on a local drive, for example D:\Utilities\CodexGlass.'
}
$InstallRoot=[IO.Path]::GetFullPath($InstallRoot).TrimEnd('\')
$marker=Join-Path $InstallRoot 'installation.json'
$themesFolder=Join-Path $InstallRoot 'themes'
$runKey='Registry::HKEY_USERS\'+$sid+'\Software\Microsoft\Windows\CurrentVersion\Run'
$runName='CodexGlassThemeAutoAttach'
$loginTaskName='CodexGlassThemeAutoAttach-'+$sid
$uninstallKey='Registry::HKEY_USERS\'+$sid+'\Software\Microsoft\Windows\CurrentVersion\Uninstall\'+$product
$shell=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$startScript=Join-Path $InstallRoot 'Start-Theme-Auto.ps1'
$arguments='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$startScript+'"'
$command='"'+$shell+'" '+$arguments
$launcher=Join-Path $InstallRoot 'bin\StartThemeWatcher.exe'
$mutex=[Threading.Mutex]::new($false,'Local\CodexGlassSetup-'+$sid)
if(!$mutex.WaitOne(0)){$mutex.Dispose();throw 'Another theme installation is in progress.'}
$activated=$false;$runChanged=$false;$installed=$false;$previousRun=$null;$touchedRoot=$false;$loginTaskChanged=$false;$previousLoginTaskXml=$null
function Read-Json([string]$path){Get-Content -LiteralPath $path -Raw -Encoding UTF8|ConvertFrom-Json}
function Write-Json([string]$path,$value){[IO.File]::WriteAllText($path,($value|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))}
function Assert-OrdinaryPath([string]$path){
    $current=[IO.Path]::GetFullPath($path)
    while($current){
        $entry=Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
        if($entry -and ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw ('The installation path contains a redirected directory: '+$current)}
        $parent=[IO.Path]::GetDirectoryName($current);if($parent -eq $current){break};$current=$parent
    }
}
function Assert-InstallRoot {
    if($InstallRoot -notmatch '^[A-Za-z]:\\[^\\]'){throw 'Choose a dedicated folder inside the drive.'}
    $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($InstallRoot))
    if(!$drive.IsReady -or $drive.DriveType -ne [IO.DriveType]::Fixed -or $drive.DriveFormat -ne 'NTFS'){
        throw 'Choose a folder on a fixed local NTFS drive.'
    }
    foreach($protectedRoot in @($env:WINDIR,$env:ProgramFiles,${env:ProgramFiles(x86)},$env:ProgramData)){
        if($protectedRoot -and ($InstallRoot -eq $protectedRoot -or $InstallRoot.StartsWith($protectedRoot+'\',[StringComparison]::OrdinalIgnoreCase))){
            throw 'Choose a dedicated folder outside Windows and shared program directories.'
        }
    }
    Assert-OrdinaryPath $InstallRoot
    if(Test-Path -LiteralPath $marker){
        $owner=Read-Json $marker
        if($owner.product -ne $product -or $owner.sid -ne $sid -or $owner.root -ne $InstallRoot){throw 'The existing folder belongs to another installation and has been left intact.'}
        if($Action -eq 'Stage'){throw 'Deployment testing requires a new or empty directory. The existing installation has been retained.'}
        if($Action -eq 'Install' -and $owner.mode -eq 'Install'){throw 'This version is already installed. To reinstall, uninstall it from Windows Installed apps first. Theme preferences will be retained.'}
    }elseif(Test-Path -LiteralPath $InstallRoot){
        $otherFiles=@(Get-ChildItem -LiteralPath $InstallRoot -Force | Where-Object {$_.FullName -ne $themesFolder -or $Action -eq 'Stage'})
        if($otherFiles.Count){throw 'The installation folder contains other files. Use an empty, dedicated folder.'}
    }
    if($Action -ne 'Uninstall'){
        Assert-OrdinaryPath $themesFolder
        if((Test-Path -LiteralPath $themesFolder) -and !(Test-Path -LiteralPath $themesFolder -PathType Container)){throw 'The themes path must be a folder.'}
    }
}
function Get-Requirements {
    if(![Environment]::Is64BitProcess -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64'){throw 'This installer requires Windows x64.'}
    $os=Get-CimInstance Win32_OperatingSystem
    if([int]$os.BuildNumber -lt 19045){throw 'This compatibility version requires Windows 10 22H2 (19045) or later.'}
    $package=Get-AppxPackage -Name OpenAI.Codex|Where-Object {$_.Status -eq 'Ok' -and $_.PackageFullName -match '^OpenAI\.Codex_[0-9.]+_x64__2p2nqsd0c76g0$'}|Sort-Object Version -Descending|Select-Object -First 1
    if(!$package -or !(Test-Path -LiteralPath (Join-Path $package.InstallLocation 'app\ChatGPT.exe'))){throw 'Install the official Windows x64 Codex desktop app before running this installer.'}
    $alias=Join-Path $InstallRoot '.arg\0001\ChatGPT.exe';$image=Join-Path $package.InstallLocation 'app\ChatGPT.exe'
    if($alias.Length+24 -gt $image.Length){throw 'The installation path is too long. Use a shorter dedicated folder name within your user profile.'}
    $package
}
function Get-Payload {
    $manifest=Read-Json (Join-Path $PSScriptRoot 'payload.json')
    if($manifest.product -ne $product -or !$manifest.version -or !$manifest.files.Count){throw 'Installation manifest information is incomplete.'}
    $seen=@{}
    foreach($file in $manifest.files){
        $relative=[string]$file.path
        if($relative -notmatch '^[a-zA-Z0-9_./-]+$' -or $relative -match '(^|/)\.\.?(/|$)' -or $relative.StartsWith('/') -or $seen.ContainsKey($relative)){throw 'Invalid installation payload path.'}
        $seen[$relative]=$true
        $path=Join-Path $PSScriptRoot $relative
        Assert-OrdinaryPath $path
        if(!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -ne $file.bytes){throw ('Installation payload is damaged: '+$relative)}
    }
    $version=& (Join-Path $PSScriptRoot 'runtime\node.exe') --version
    if($LASTEXITCODE -ne 0 -or $version -ne ('v'+$manifest.nodeVersion)){throw 'The bundled runtime could not start.'}
    $manifest
}
function Assert-NoOtherInstallation($package){
    $existing=Get-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue
    if($existing -and $existing.$runName -ne $command){throw 'This account already has another automatic theme helper. Uninstall it using its original uninstaller before installing this version.'}
    if((Test-Path -LiteralPath $uninstallKey) -and (Get-ItemProperty -LiteralPath $uninstallKey).InstallLocation -ne $InstallRoot){throw 'This account has a theme installation at another location. It has been retained.'}
    $keys=@(('Registry::HKEY_USERS\'+$sid+'\Software\Classes\ActivatableClasses\Package\'+$package.PackageFullName+'\DebugInformation'),('Registry::HKEY_USERS\'+$sid+'\Software\Microsoft\Windows\CurrentVersion\PackagedAppXDebug\'+$package.PackageFullName))
    $expected='"'+(Join-Path $InstallRoot 'bin\PackageStartupDebugger.exe')+'" --config "'+(Join-Path $InstallRoot ('.runtime-auto\package-hooks\'+$package.PackageFullName+'.json'))+'"'
    foreach($key in $keys){if((Test-Path -LiteralPath $key) -and (Get-Item -LiteralPath $key).GetValue('') -ne $expected){throw 'The official application has other startup debugging settings. They have been retained. Remove those settings before installing.'}}
    if($Action -eq 'Install'){
        $guard=[Threading.Mutex]::new($false,'Local\CodexGlassThemeAutoAttach')
        try{if(!$guard.WaitOne(0)){throw 'Another theme helper is still running. It has been left intact.'};$guard.ReleaseMutex()}finally{$guard.Dispose()}
    }
}
function Stop-OwnedProcess([string]$pidFile,[string]$script,[string]$stopFile){
    if(!(Test-Path -LiteralPath $pidFile)){return}
    $processId=0;if(![int]::TryParse((Get-Content -LiteralPath $pidFile -Raw).Trim(),[ref]$processId)){throw 'The helper process record is invalid and has been retained.'}
    $candidate=Get-CimInstance Win32_Process -Filter ('ProcessId='+$processId) -ErrorAction SilentlyContinue
    if(!$candidate){return}
    if($candidate.CommandLine.IndexOf(('"'+$script+'"'),[StringComparison]::OrdinalIgnoreCase) -lt 0 -or (Invoke-CimMethod -InputObject $candidate -MethodName GetOwnerSid).Sid -ne $sid){throw 'The helper process identity does not match. It has been left intact.'}
    [IO.File]::WriteAllText($stopFile,'stop')
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do{Start-Sleep -Milliseconds 250;$alive=Get-CimInstance Win32_Process -Filter ('ProcessId='+$processId) -ErrorAction SilentlyContinue}while($alive -and $alive.CreationDate -eq $candidate.CreationDate -and [DateTime]::UtcNow -lt $deadline)
    if($alive -and $alive.CreationDate -eq $candidate.CreationDate){throw 'The helper has not exited normally. Files have been retained. Try again later.'}
}
function Stop-OwnedHelpers {
    Stop-OwnedProcess (Join-Path $InstallRoot '.runtime-auto\watcher.pid') $startScript (Join-Path $InstallRoot '.runtime-auto\stop')
    Stop-OwnedProcess (Join-Path $InstallRoot 'theme\.runtime\host.pid') (Join-Path $InstallRoot 'theme\theme-host.mjs') (Join-Path $InstallRoot 'theme\.runtime\stop')
    $guard=[Threading.Mutex]::new($false,'Local\CodexGlassThemeAutoAttach')
    try{if(!$guard.WaitOne(0)){throw 'Another theme helper is still running. It has been left intact.'};$guard.ReleaseMutex()}finally{$guard.Dispose()}
}
function Clear-OwnedHook {
    foreach($package in @(Get-AppxPackage -Name OpenAI.Codex)){
        $keys=@(('Registry::HKEY_USERS\'+$sid+'\Software\Classes\ActivatableClasses\Package\'+$package.PackageFullName+'\DebugInformation'),('Registry::HKEY_USERS\'+$sid+'\Software\Microsoft\Windows\CurrentVersion\PackagedAppXDebug\'+$package.PackageFullName))
        $expected='"'+(Join-Path $InstallRoot 'bin\PackageStartupDebugger.exe')+'" --config "'+(Join-Path $InstallRoot ('.runtime-auto\package-hooks\'+$package.PackageFullName+'.json'))+'"'
        $owned=$false
        foreach($key in $keys){if(Test-Path -LiteralPath $key){if((Get-Item -LiteralPath $key).GetValue('') -ne $expected){throw 'Other startup debugging settings have been retained.'};$owned=$true}}
        if($owned){
            $dll=Join-Path $InstallRoot 'bin\PackageDebugSession.dll';if(!(Test-Path -LiteralPath $dll)){$dll=Join-Path $PSScriptRoot 'bin\PackageDebugSession.dll'}
            if(!('PackageDebugSession' -as [type])){[Reflection.Assembly]::Load([IO.File]::ReadAllBytes($dll))|Out-Null}
            [PackageDebugSession]::Disable($package.PackageFullName)
            foreach($key in $keys){if(Test-Path -LiteralPath $key){throw 'The startup callback has not been removed. Files have been retained.'}}
        }
    }
}
function Test-OwnedLoginTask($task){
    if(@($task.Actions).Count -ne 1){return $false}
    $action=$task.Actions[0]
    return ($action.Execute -eq $launcher -and [string]::IsNullOrEmpty($action.Arguments)) -or
        ($action.Execute -eq $shell -and $action.Arguments -eq $arguments)
}
function Start-IndependentWatcher($package){
    $taskName=$loginTaskName;$ready=$false;$registered=$false;$started=[DateTime]::UtcNow
    $existingTask=Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if($existingTask -and !(Test-OwnedLoginTask $existingTask)){throw 'Login task belongs to another installation; it was preserved'}
    if($existingTask){$script:previousLoginTaskXml=Export-ScheduledTask -TaskName $taskName}
    try{
        $action=New-ScheduledTaskAction -Execute $launcher -WorkingDirectory $InstallRoot
        $principal=New-ScheduledTaskPrincipal -UserId $sid -LogonType Interactive -RunLevel Limited
        $trigger=@(New-CodexWatcherTriggers -UserSid $sid)
        $settings=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
        Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Trigger $trigger -Settings $settings -Force|Out-Null;$registered=$true;$script:loginTaskChanged=$true;Start-ScheduledTask -TaskName $taskName
        $deadline=[DateTime]::UtcNow.AddSeconds(25)
        do{
            $statusPath=Join-Path $InstallRoot '.runtime-auto\package-hook-status.json'
            if(Test-Path -LiteralPath $statusPath){
                $status=Read-Json $statusPath
                $candidate=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$status.workerPid) -ErrorAction SilentlyContinue
                if($candidate -and $candidate.CreationDate.ToUniversalTime() -ge $started -and $candidate.CommandLine.IndexOf(('"'+$startScript+'"'),[StringComparison]::OrdinalIgnoreCase) -ge 0 -and $status.state -in @('armed','entry-hook') -and $status.package -eq $package.PackageFullName -and (Invoke-CimMethod -InputObject $candidate -MethodName GetOwnerSid).Sid -eq $sid){$ready=$true}
            }
            if(!$ready){Start-Sleep -Milliseconds 250}
        }while(!$ready -and [DateTime]::UtcNow -lt $deadline)
        if(!$ready){throw 'The theme helper did not become ready in time. Check .runtime-auto\auto.log in the installation directory.'}
        $status
    }finally{if($registered -and !$ready -and !$existingTask){Unregister-ScheduledTask -TaskName $taskName -Confirm:$false}}
}
function Assert-RemovalTree([string]$directory){
    foreach($entry in @(Get-ChildItem -LiteralPath $directory -Force)){
        if($entry.FullName -eq $themesFolder){continue}
        if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){
            if($entry.LinkType -ne 'Junction' -or $entry.Parent.FullName -ne (Join-Path $InstallRoot '.arg')){throw 'An unexpected redirected item was found and retained.'}
            $aliasOwner=Read-Json (Join-Path $InstallRoot '.arg\argument-alias-owner.json')
            if($aliasOwner.sid -ne $sid -or $aliasOwner.project -ne $InstallRoot){throw 'The version alias belongs to another installation and has been retained.'}
        }elseif($entry.PSIsContainer){Assert-RemovalTree $entry.FullName}
    }
}
function Remove-OwnedTree([string]$directory){
    # Called only after validating installation.json against this account/root.
    $full=[IO.Path]::GetFullPath($directory)
    if($full -ne $InstallRoot -and !$full.StartsWith($InstallRoot+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Refusing to delete a path outside the installation directory.'}
    foreach($entry in @(Get-ChildItem -LiteralPath $full -Force)){
        if($entry.FullName -eq $themesFolder){continue}
        if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){
            if($entry.LinkType -ne 'Junction' -or $entry.Parent.FullName -ne (Join-Path $InstallRoot '.arg')){throw 'An unexpected redirected item was found and retained.'}
            [IO.Directory]::Delete($entry.FullName)
        }elseif($entry.PSIsContainer){Remove-OwnedTree $entry.FullName}
        else{Remove-Item -LiteralPath $entry.FullName -Force}
    }
    if($full -ne $InstallRoot -or !@(Get-ChildItem -LiteralPath $full -Force).Count){[IO.Directory]::Delete($full)}
}
try{
    Assert-InstallRoot
    if($Action -eq 'Uninstall'){
        if(!(Test-Path -LiteralPath $marker)){throw 'Installation information for this account could not be found.'}
        Assert-RemovalTree $InstallRoot
        $existing=Get-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue
        if($existing -and $existing.$runName -ne $command){throw 'The logon settings were changed by another application and have been retained.'}
        if((Test-Path -LiteralPath $uninstallKey) -and (Get-ItemProperty -LiteralPath $uninstallKey).InstallLocation -ne $InstallRoot){throw 'The uninstall record belongs to another installation and has been retained.'}
        $backup=Join-Path $InstallRoot '.runtime-auto\startup-backup.json'
        if($existing -and !(Test-Path -LiteralPath $backup)){throw 'The logon settings backup is missing. Installation files have been retained.'}
        if(Test-Path -LiteralPath $backup){$original=Read-Json $backup;if($original.command -ne $command){throw 'The logon settings backup does not belong to this installation and has been retained.'}}
        Stop-OwnedHelpers;Clear-OwnedHook
        $loginTask=Get-ScheduledTask -TaskName $loginTaskName -ErrorAction SilentlyContinue
        if($loginTask){
            if(!(Test-OwnedLoginTask $loginTask)){throw 'Login task belongs to another installation; it was preserved'}
            Unregister-ScheduledTask -TaskName $loginTaskName -Confirm:$false
        }
        if(Test-Path -LiteralPath $backup){$original=Read-Json $backup;if($original.existed){New-ItemProperty -LiteralPath $runKey -Name $runName -Value $original.value -PropertyType String -Force|Out-Null}else{Remove-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue}}
        elseif($existing){throw 'The logon settings backup is missing. Installation files have been retained.'}
        if(Test-Path -LiteralPath $uninstallKey){if((Get-ItemProperty -LiteralPath $uninstallKey).InstallLocation -ne $InstallRoot){throw 'The uninstall record belongs to another installation and has been retained.'};Remove-Item -LiteralPath $uninstallKey}
        $cleanupRoot=$InstallRoot
        Set-Location -LiteralPath $env:TEMP
        Remove-OwnedTree $cleanupRoot
        Write-Output '{"ok":true,"action":"Uninstall","preferencesPreserved":true}'
        exit 0
    }
    $package=Get-Requirements
    Write-Output 'Checking the bundled runtime and theme files…'
    $manifest=Get-Payload
    if($Action -ne 'Stage'){Assert-NoOtherInstallation $package}
    if($Action -eq 'Check'){[ordered]@{ok=$true;action=$Action;package=$package.PackageFullName;root=$InstallRoot;files=$manifest.files.Count;nodeVersion=$manifest.nodeVersion}|ConvertTo-Json -Compress;exit 0}
    # Recover only this incomplete installation's own persisted callback before
    # replacing its helper. Completed installations are rejected above.
    if($Action -eq 'Install' -and (Test-Path -LiteralPath $marker)){Stop-OwnedHelpers;Clear-OwnedHook}
    Write-Output 'Installing themes and the background helper…'
    New-Item -ItemType Directory -Path $InstallRoot -Force|Out-Null
    $touchedRoot=$true
    Write-Json $marker @{product=$product;version=$manifest.version;sid=$sid;root=$InstallRoot;mode=$(if($Action -eq 'Stage'){'Stage'}else{'Preparing'});installedAt=(Get-Date).ToString('o')}
    foreach($file in $manifest.files){$target=Join-Path $InstallRoot $file.path;Assert-OrdinaryPath $target;New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target)|Out-Null;Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file.path) -Destination $target -Force}
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'payload.json') -Destination (Join-Path $InstallRoot 'payload.json') -Force
    New-Item -ItemType Directory -Path $themesFolder -Force | Out-Null
    if($Action -eq 'Stage'){[ordered]@{ok=$true;action=$Action;root=$InstallRoot;files=$manifest.files.Count;systemSettingsChanged=$false}|ConvertTo-Json -Compress;exit 0}
    $runtime=Join-Path $InstallRoot '.runtime-auto';New-Item -ItemType Directory -Force -Path $runtime|Out-Null
    $backupPath=Join-Path $runtime 'startup-backup.json'
    $previousRun=Get-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue
    if(!(Test-Path -LiteralPath $backupPath)){if($previousRun){throw 'The logon backup is missing. Existing settings have been retained.'};Write-Json $backupPath @{existed=$false;value=$null;command=$command}}
    Write-Output 'Enabling automatic startup at logon…'
    $activated=$true;$status=Start-IndependentWatcher $package
    if($previousRun){
        Remove-ItemProperty -LiteralPath $runKey -Name $runName
        $runChanged=$true
    }
    New-Item -Path $uninstallKey -Force|Out-Null
    $uninstallCommand='"'+$shell+'" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "'+(Join-Path $InstallRoot 'Setup-Theme.ps1')+'" -Action Uninstall -InstallRoot "'+$InstallRoot+'"'
    @{DisplayName='ChatGPT Glass Themes（Codex）';DisplayVersion=$manifest.version;Publisher='Codex Glass Themes';InstallLocation=$InstallRoot;UninstallString=$uninstallCommand}|ForEach-Object {foreach($key in $_.Keys){New-ItemProperty -LiteralPath $uninstallKey -Name $key -Value $_[$key] -PropertyType String -Force|Out-Null}}
    New-ItemProperty -LiteralPath $uninstallKey -Name NoModify -Value 1 -PropertyType DWord -Force|Out-Null
    New-ItemProperty -LiteralPath $uninstallKey -Name NoRepair -Value 1 -PropertyType DWord -Force|Out-Null
    Write-Json $marker @{product=$product;version=$manifest.version;sid=$sid;root=$InstallRoot;mode='Install';installedAt=(Get-Date).ToString('o')}
    $installed=$true
    [ordered]@{ok=$true;action=$Action;root=$InstallRoot;package=$package.PackageFullName;watcherPid=$status.workerPid;state=$status.state;restartRequired=[bool]@(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'"|Where-Object CommandLine -notmatch '--type=')}|ConvertTo-Json -Compress
}catch{
    $failure=$_.Exception.Message;$rollbackError=$null
    if($Action -eq 'Install' -and !$installed){
        $rollbackFailures=@()
        if($activated){try{Stop-OwnedHelpers;Clear-OwnedHook}catch{$rollbackFailures+=$_.Exception.Message}}
        if($loginTaskChanged){try{if($previousLoginTaskXml){Register-ScheduledTask -TaskName $loginTaskName -Xml $previousLoginTaskXml -Force|Out-Null}else{Unregister-ScheduledTask -TaskName $loginTaskName -Confirm:$false -ErrorAction SilentlyContinue}}catch{$rollbackFailures+=$_.Exception.Message}}
        if($runChanged){try{if($previousRun){New-ItemProperty -LiteralPath $runKey -Name $runName -Value $previousRun.$runName -PropertyType String -Force|Out-Null}else{Remove-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue}}catch{$rollbackFailures+=$_.Exception.Message}}
        if($rollbackFailures.Count){$rollbackError=$rollbackFailures -join '; '}
        if($touchedRoot -and (Test-Path -LiteralPath $marker)){Write-Json $marker @{product=$product;version=$manifest.version;sid=$sid;root=$InstallRoot;mode='Failed';error=$failure;installedAt=(Get-Date).ToString('o')}}
    }
    [ordered]@{ok=$false;action=$Action;error=$failure;rollbackError=$rollbackError}|ConvertTo-Json -Compress|Write-Output
    exit 1
}finally{$mutex.ReleaseMutex();$mutex.Dispose()}
