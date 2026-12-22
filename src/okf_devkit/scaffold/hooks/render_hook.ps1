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

# Only borrow dependencies from the same project in the primary worktree.
$prefix = git rev-parse --show-prefix
if ($LASTEXITCODE -ne 0) { exit 1 }
$commonGitDir = git rev-parse --git-common-dir
if ($LASTEXITCODE -ne 0 -or -not $commonGitDir -or $commonGitDir -isnot [string]) { exit 1 }
if ([IO.Path]::DirectorySeparatorChar -eq '/' -and $commonGitDir.Contains([char]92)) {
    [Console]::Error.WriteLine("okf-devkit: ambiguous backslash in Git directory")
    exit 1
}
if (-not [IO.Path]::IsPathRooted($commonGitDir)) {
    $commonGitDir = Join-Path $repoRoot $commonGitDir
}
$commonGitDir = [IO.Path]::GetFullPath($commonGitDir)
$primaryProject = $repoRoot
if ([IO.Path]::GetFileName($commonGitDir) -eq ".git") {
    $primaryProject = [IO.Path]::Combine([IO.Path]::GetDirectoryName($commonGitDir), [string]$prefix)
}

# Local npm install, primary worktree, then Python and development checkout.
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCommand) {
    $nodeCandidates = @(
        (Join-Path $repoRoot "node_modules\okf-devkit\node\cli.mjs"),
        (Join-Path $primaryProject "node_modules\okf-devkit\node\cli.mjs")
    )
    foreach ($nodeScript in $nodeCandidates) {
        if (Test-Path -LiteralPath $nodeScript -PathType Leaf) {
            & $nodeCommand.Source $nodeScript --root $repoRoot render --hook
            if ($LASTEXITCODE -eq 0) { exit 0 }
            exit 1
        }
    }
}

# 1. The okf command in a Python virtual environment.
$okfCandidates = @(
    (Join-Path $repoRoot ".venv\Scripts\okf.exe"),
    (Join-Path $primaryProject ".venv\Scripts\okf.exe")
)
foreach ($okfExe in $okfCandidates) {
    if (Test-Path -LiteralPath $okfExe) {
        & $okfExe --root $repoRoot render --hook
        exit $LASTEXITCODE
    }
}

# 2. Run the module through a Python virtual environment.
$pythonCandidates = @(
    (Join-Path $repoRoot ".venv\Scripts\python.exe"),
    (Join-Path $primaryProject ".venv\Scripts\python.exe")
)
$pythonCommand = Get-Command python -ErrorAction SilentlyContinue
if ($pythonCommand) {
    $pythonCandidates += $pythonCommand.Source
}

foreach ($pythonExe in $pythonCandidates) {
    if (Test-Path -LiteralPath $pythonExe) {
        & $pythonExe -c "import okf_devkit" 2>$null
        if ($LASTEXITCODE -eq 0) {
            & $pythonExe -m okf_devkit --root $repoRoot render --hook
            exit $LASTEXITCODE
        }
    }
}

$pathOkf = Get-Command okf -ErrorAction SilentlyContinue
if ($pathOkf) {
    & $pathOkf.Source --root $repoRoot render --hook
    if ($LASTEXITCODE -eq 0) { exit 0 }
    exit 1
}
# Development checkouts come last: merely having Node on PATH must not break Python installs.
if ($nodeCommand) {
    foreach ($checkout in @($repoRoot, $primaryProject)) {
        $nodeScript = Join-Path $checkout "node\cli.mjs"
        if ((Test-Path -LiteralPath (Join-Path $checkout "src\okf_devkit\defaults.yml") -PathType Leaf) -and
            (Test-Path -LiteralPath $nodeScript -PathType Leaf)) {
            & $nodeCommand.Source $nodeScript --root $repoRoot render --hook
            if ($LASTEXITCODE -eq 0) { exit 0 }
            exit 1
        }
    }
}
Write-Error "okf-devkit was not found. Install the Node.js package locally, or run 'pip install okf-devkit' in .venv."
exit 1
