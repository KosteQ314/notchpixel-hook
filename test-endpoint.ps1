# Send a test sequence to NotchPixel so you can watch the OpenCode card change state.
$ErrorActionPreference = "Stop"

$base = "http://127.0.0.1:47823/agent?source=custom&name=OpenCode&session=notchpixel-test"
$states = @(
    @{ event = "start";    detail = "Session started" },
    @{ event = "thinking"; detail = "Thinking" },
    @{ event = "working";  detail = "Running tests" },
    @{ event = "waiting";  detail = "Approval needed" },
    @{ event = "done";     detail = "Finished" },
    @{ event = "end";      detail = "Session ended" }
)

foreach ($state in $states) {
    $url = "$base&event=$($state.event)&detail=$([Uri]::EscapeDataString($state.detail))"
    curl.exe -s -m 2 $url | Out-Null
    Write-Host ("sent: {0}" -f $state.event)
    Start-Sleep -Milliseconds 2000
}

Write-Host "Done. Check NotchPixel's island."
