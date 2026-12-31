using namespace System.Drawing
using namespace System.Drawing.Drawing2D
using namespace System.Drawing.Imaging

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Join-Path $PSScriptRoot '../src-tauri'
$out = New-Item -ItemType Directory -Force -Path (Join-Path $root 'gen')

# The installer engines require opaque bitmaps. Keep the text area white.
function Write-Panel($name, $width, $height, $left, $top, $size) {
    $bitmap = [Bitmap]::new($width, $height, [PixelFormat]::Format24bppRgb)
    $graphics = [Graphics]::FromImage($bitmap)
    try {
        $graphics.Clear([Color]::White)
        if ($height -gt 100) {
            $graphics.FillRectangle([Brushes]::AliceBlue, 0, 0, 164, $height)
        }
        $graphics.InterpolationMode = [InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [PixelOffsetMode]::HighQuality
        $graphics.DrawImage($icon, $left, $top, $size, $size)
        $bitmap.Save((Join-Path $out.FullName $name), [ImageFormat]::Bmp)
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

$icon = [Image]::FromFile((Join-Path $root 'app-icons/pc.png'))
try {
    # NSIS places header text to the right; WiX overlays text on the left.
    Write-Panel 'nsis-header.bmp' 150 57 12 5 46
    Write-Panel 'nsis-sidebar.bmp' 164 314 22 42 120
    Write-Panel 'wix-banner.bmp' 493 58 435 6 46
    Write-Panel 'wix-dialog.bmp' 493 312 22 42 120
} finally {
    $icon.Dispose()
}
