$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -Path (Join-Path $PSScriptRoot 'windows_pixy.cs')

try {
    while ($null -ne ($line = [Console]::ReadLine())) {
        try {
            $request = ConvertFrom-Json -InputObject $line
            if ($null -ne $request.tracking) {
                $mode = [WindowsPixy]::Tracking([bool]$request.tracking)
                $expected = if ($request.tracking) { 'tracking' } else { 'manual' }
                if ($mode -ne $expected) {
                    $mode = [WindowsPixy]::Tracking($null)
                }
                if ($mode -ne $expected) { throw 'EMEET PIXY did not confirm the requested tracking mode.' }
            }
            $result = [WindowsPixy]::Read($request.zoom, $request.pan, $request.tilt)
            $reply = @{
                pan = $result.pan
                tilt = $result.tilt
                zoom = $result.zoom
                minimum = $result.minimum
                maximum = $result.maximum
                step = $result.step
            }
            if ($request.mode) {
                # Zoom and position remain usable when the HID interface is busy or unavailable.
                try { $reply.mode = [WindowsPixy]::Tracking($null) }
                catch { $reply.mode = $null }
            }
            if ($null -ne $request.tracking) { $reply.mode = $mode }
        } catch {
            [WindowsPixy]::Reset()
            $reply = @{ error = $_.Exception.GetBaseException().Message }
        }
        [Console]::WriteLine((ConvertTo-Json -InputObject $reply -Compress))
    }
} finally {
    [WindowsPixy]::Reset()
}
