# okf-devkit: Render HTML from an agent Stop hook on Windows.
#
# Return empty JSON on success and exit 1 on failure. ASCII for PowerShell 5.1.
$ErrorActionPreference = "Stop"

$env:GIT_DIR = $env:GIT_COMMON_DIR = $env:GIT_WORK_TREE = $env:GIT_PREFIX = $null
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
# On Unix pwsh may already have translated a literal backslash to a separator.
# Check the process directory and raw invocation before using the provider path.
if ([IO.Path]::DirectorySeparatorChar -eq '/' -and
    ([Environment]::CurrentDirectory + $PSScriptRoot + $MyInvocation.Statement +
     ([Environment]::GetCommandLineArgs() -join '')).Contains([char]92)) {
    [Console]::Error.WriteLine("okf-devkit: ambiguous backslash in PowerShell path")
    exit 1
}
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../.."))
if ($repoRoot.IndexOfAny([char[]](10, 13)) -ge 0) {
    [Console]::Error.WriteLine("okf-devkit: newline in project path")
    exit 1
}
foreach ($dir in @($PSScriptRoot, [IO.Path]::GetDirectoryName($PSScriptRoot))) {
    if ((Get-Item -LiteralPath $dir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        [Console]::Error.WriteLine("okf-devkit: linked hook directory")
        exit 1
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot "okf.yml") -PathType Leaf)) {
    Write-Error "Cannot find the project's okf.yml."
    exit 1
}
Set-Location -LiteralPath $repoRoot

# Keep Git path validation, but never load code from the primary worktree.
$commonGitDir = git rev-parse --git-common-dir
if ($LASTEXITCODE -ne 0 -or -not $commonGitDir -or $commonGitDir -isnot [string]) { exit 1 }
if ([IO.Path]::DirectorySeparatorChar -eq '/' -and $commonGitDir.Contains([char]92)) {
    [Console]::Error.WriteLine("okf-devkit: ambiguous backslash in Git directory")
    exit 1
}

$nodeCommand = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $nodeCommand) {
    [Console]::Error.WriteLine("okf-devkit: Node.js 24+ is required on PATH for this checkout.")
    exit 1
}
$guard = Join-Path $PSScriptRoot "checkout.cjs"
$entry = Join-Path $repoRoot "node/cli.mjs"
& $nodeCommand.Source --require $guard $entry --root $repoRoot render --hook
if ($LASTEXITCODE -ne 0) { exit 1 }
exit 0
