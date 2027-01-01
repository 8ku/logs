param(
    [Parameter(Mandatory = $true)][string]$SvgPath,
    [string]$Background = '#F6F5F1',
    [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'

$SvgPath = (Resolve-Path -LiteralPath $SvgPath).Path
if (-not $OutDir) { $OutDir = Split-Path -Parent $SvgPath }
$OutDir = (Resolve-Path -LiteralPath $OutDir).Path

$candidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
)
$browser = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $browser) { throw 'Chrome or Edge was not found.' }

$work = Join-Path $env:TEMP ("icon-tags-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

# The SVG is inlined into the render page as base64 (safe for any SVG content).
$svgB64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($SvgPath))

function New-RenderedPng {
    param(
        [int]$Size,
        [string]$CssBackground,            # e.g. '#F6F5F1' or 'transparent'
        [string]$DefaultBackgroundColor,   # e.g. '00000000' for transparency; '' to omit
        [string]$OutFile
    )

    $html = Join-Path $work ("render-$Size.html")
    $profileDir = Join-Path $work ("profile-$Size-" + [Guid]::NewGuid().ToString('N'))
    $page = @"
<!doctype html>
<html><head><meta charset="utf-8"><style>
html, body { margin: 0; padding: 0; width: ${Size}px; height: ${Size}px; overflow: hidden; background: $CssBackground; }
img { display: block; width: ${Size}px; height: ${Size}px; }
</style></head><body><img src="data:image/svg+xml;base64,$svgB64" alt=""></body></html>
"@
    [IO.File]::WriteAllText($html, $page, (New-Object Text.UTF8Encoding($false)))
    $url = 'file:///' + ($html -replace '\\', '/')

    $browserArgs = @(
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
        '--force-device-scale-factor=1', "--window-size=$Size,$Size",
        "--user-data-dir=$profileDir", "--screenshot=$OutFile", $url
    )
    if ($DefaultBackgroundColor) {
        $browserArgs = @("--default-background-color=$DefaultBackgroundColor") + $browserArgs
    }

    # Chrome writes harmless warnings to stderr; Windows PowerShell 5.1 treats those
    # as errors when ErrorActionPreference is Stop, so relax it just for this call.
    $oldEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $browser @browserArgs 2>$null | Out-Null
    $ErrorActionPreference = $oldEap

    if (-not (Test-Path -LiteralPath $OutFile)) { throw "Browser did not produce a ${Size}x${Size} screenshot." }

    $bytes = [IO.File]::ReadAllBytes($OutFile)
    if ($bytes.Length -lt 24 -or $bytes[0] -ne 0x89 -or $bytes[1] -ne 0x50 -or $bytes[2] -ne 0x4E -or $bytes[3] -ne 0x47) {
        throw "Rendered file is not a PNG (${Size}x${Size})."
    }
    $width  = [System.Net.IPAddress]::NetworkToHostOrder([BitConverter]::ToInt32($bytes, 16))
    $height = [System.Net.IPAddress]::NetworkToHostOrder([BitConverter]::ToInt32($bytes, 20))
    if ($width -ne $Size -or $height -ne $Size) { throw "Unexpected PNG size: ${width}x${height} (wanted ${Size}x${Size})" }

    return ,$bytes
}

# 32x32 favicon: transparent background so the SVG's own rounded corners show.
$png32 = New-RenderedPng -Size 32 -CssBackground 'transparent' -DefaultBackgroundColor '00000000' -OutFile (Join-Path $work 'favicon-32x32.png')

# 180x180 Apple touch icon: opaque background (iOS fills transparent areas with black).
$png180 = New-RenderedPng -Size 180 -CssBackground $Background -DefaultBackgroundColor '' -OutFile (Join-Path $work 'apple-touch-icon.png')

# Line 1: inline SVG, percent-encoded (NOT base64).
# Collapse whitespace between tags so the embedded SVG stays on one compact line.
$svgText = [IO.File]::ReadAllText($SvgPath, [Text.Encoding]::UTF8)
$svgText = $svgText.Trim() -replace '>\s+<', '> <'
$faviconSvgTag = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,' + [Uri]::EscapeDataString($svgText) + '">'

# Line 2: 32x32 PNG rendered from the SVG, base64.
$faviconPngTag = '<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,' + [Convert]::ToBase64String($png32) + '">'

# Line 3: 180x180 PNG rendered from the SVG, base64.
$appleTag = '<link rel="apple-touch-icon" sizes="180x180" href="data:image/png;base64,' + [Convert]::ToBase64String($png180) + '">'

$tagsOut      = Join-Path $OutDir 'icon-tags.txt'
$png32Out     = Join-Path $OutDir 'favicon-32x32.png'
$png180Out    = Join-Path $OutDir 'apple-touch-icon.png'
$utf8NoBom    = New-Object Text.UTF8Encoding($false)
[IO.File]::WriteAllText($tagsOut, $faviconSvgTag + "`r`n" + $faviconPngTag + "`r`n" + $appleTag + "`r`n", $utf8NoBom)
[IO.File]::WriteAllBytes($png32Out, $png32)
[IO.File]::WriteAllBytes($png180Out, $png180)
Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "Created:"
Write-Host "  $tagsOut      (three <link> lines to paste into <head>)"
Write-Host "  $png32Out     (rendered 32x32 PNG)"
Write-Host "  $png180Out    (rendered 180x180 PNG)"
Write-Host ""
Write-Host ("SVG favicon line starts:  " + $faviconSvgTag.Substring(0, [Math]::Min(92, $faviconSvgTag.Length)) + '...')
Write-Host ("PNG favicon line starts:  " + $faviconPngTag.Substring(0, [Math]::Min(92, $faviconPngTag.Length)) + '...')
Write-Host ("Apple-touch line starts:  " + $appleTag.Substring(0, [Math]::Min(92, $appleTag.Length)) + '...')
