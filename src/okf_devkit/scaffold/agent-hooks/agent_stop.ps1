# Advisory agent completion adapter. ASCII for Windows PowerShell 5.1.
# Run the strict wrapper in a child host: its exit must not end this adapter.
$ErrorActionPreference = "Stop"
# On Unix pwsh may already have translated a literal backslash to a separator.
# Check the process directory and raw invocation before using the provider path.
if ([IO.Path]::DirectorySeparatorChar -eq '/' -and
    ([Environment]::CurrentDirectory + $PSScriptRoot + $MyInvocation.Statement +
     ([Environment]::GetCommandLineArgs() -join '')).Contains([char]92)) {
    [Console]::Error.WriteLine("okf-devkit: ambiguous backslash in PowerShell path")
    [Console]::Out.WriteLine("{}")
    exit 0
}
try {
    $hostExe = (Get-Process -Id $PID).Path
    & $hostExe -NoProfile -File (Join-Path $PSScriptRoot "render_hook.ps1") > $null
    if ($LASTEXITCODE -ne 0) {
        [Console]::Error.WriteLine("okf-devkit: HTML generation failed; run the strict render_hook command to diagnose.")
    }
} catch {
    [Console]::Error.WriteLine("okf-devkit: HTML generation failed: " + $_.Exception.Message)
}
[Console]::Out.WriteLine("{}")
exit 0
