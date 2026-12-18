$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media, ContentType=WindowsRuntime]
$propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
    $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$applicationNames = @{}
$sessions = @{}

function Wait-Result($operation, [type]$type, [int]$milliseconds = 2500) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    if (-not $task.Wait($milliseconds)) {
        $operation.Cancel()
        throw [System.TimeoutException]::new('Windows media session request timed out.')
    }
    return $task.Result
}

function Update-Sessions {
    $next = @{}
    foreach ($session in $manager.GetSessions()) {
        $pointer = [Runtime.InteropServices.Marshal]::GetIUnknownForObject($session)
        try {
            # Keep the COM object alive while its identity is in the table. App IDs
            # are shared by some browser sessions and cannot identify one session.
            $key = $pointer.ToInt64()
            $id = if ($sessions.ContainsKey($key)) { $sessions[$key].Id } else { [guid]::NewGuid().ToString('N') }
            $next[$key] = @{ Id = $id; Session = $session }
        } finally {
            [void][Runtime.InteropServices.Marshal]::Release($pointer)
        }
    }
    $script:sessions = $next
}

function Get-Controls($info) {
    $controls = $info.Controls
    $state = [string]$info.PlaybackStatus
    return @{
        next = [bool]$controls.IsNextEnabled
        pause = [bool]($controls.IsPauseEnabled -or ($controls.IsPlayPauseToggleEnabled -and $state -eq 'Playing'))
        play = [bool]($controls.IsPlayEnabled -or ($controls.IsPlayPauseToggleEnabled -and $state -in @('Paused', 'Stopped')))
        previous = [bool]$controls.IsPreviousEnabled
        stop = [bool]$controls.IsStopEnabled
    }
}

function Get-SessionInfo($entry) {
    $session = $entry.Session
    $info = $session.GetPlaybackInfo()
    $appId = [string]$session.SourceAppUserModelId
    $application = $applicationNames[$appId]
    if (-not $application) { $application = $appId }
    $media = $null
    try { $media = Wait-Result ($session.TryGetMediaPropertiesAsync()) $propertiesType 750 }
    catch [System.TimeoutException], [System.AggregateException] {
        # A player can expose transport controls before publishing media properties.
    }
    return @{
        id = $entry.Id
        app = [string]$application
        title = [string]$media.Title
        artist = [string]$media.Artist
        album = [string]$media.AlbumTitle
        state = [string]$info.PlaybackStatus
        controls = Get-Controls $info
    }
}

function Invoke-Transport($request) {
    $entry = $sessions.Values | Where-Object { $_.Id -ceq $request.id } | Select-Object -First 1
    if (-not $entry) { return @{ error = 'missing' } }
    $session = $entry.Session
    $info = $session.GetPlaybackInfo()
    $action = [string]$request.action
    if (-not (Get-Controls $info)[$action]) { return @{ error = 'unsupported' } }
    $operation = switch ($action) {
        'next' { $session.TrySkipNextAsync() }
        'pause' {
            if ($info.Controls.IsPauseEnabled) { $session.TryPauseAsync() }
            else { $session.TryTogglePlayPauseAsync() }
        }
        'play' {
            if ($info.Controls.IsPlayEnabled) { $session.TryPlayAsync() }
            else { $session.TryTogglePlayPauseAsync() }
        }
        'previous' { $session.TrySkipPreviousAsync() }
        'stop' { $session.TryStopAsync() }
    }
    if (-not (Wait-Result $operation ([bool]))) { return @{ error = 'rejected' } }
    return @{ ok = $true }
}

$manager = $null
while ($null -ne ($line = [Console]::ReadLine())) {
    try {
        if ($null -eq $manager) {
            $manager = Wait-Result ($managerType::RequestAsync()) $managerType
            if (Get-Command Get-StartApps -ErrorAction SilentlyContinue) {
                foreach ($app in Get-StartApps -ErrorAction SilentlyContinue) {
                    if ($app.AppID) { $applicationNames[$app.AppID] = $app.Name }
                }
            }
        }
        $request = ConvertFrom-Json -InputObject $line
        Update-Sessions
        if ($request.action -eq 'list') {
            $result = @{ sessions = @(
                foreach ($entry in $sessions.Values) {
                    try { Get-SessionInfo $entry }
                    catch [System.Runtime.InteropServices.COMException] {
                        # The source closed during enumeration. The next list will omit it.
                    }
                }
            ) }
        } else {
            $result = Invoke-Transport $request
        }
    } catch {
        [Console]::Error.WriteLine($_.Exception.GetBaseException().Message)
        $result = @{ error = 'unavailable' }
    }
    [Console]::WriteLine((ConvertTo-Json -InputObject $result -Depth 6 -Compress))
}
