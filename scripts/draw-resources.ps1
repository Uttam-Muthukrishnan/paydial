# Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
# Draws the master artwork the app stores need (icon, adaptive icon layers, splash screens and the
# Android notification icon) into resources/. Then `npm run assets` makes every size from them.
# The mark: a petrol tile, a faint full ring, a white 270° arc (the dial) and the amber payday dot.
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "resources"
New-Item -ItemType Directory -Force $out | Out-Null

$petrol = [System.Drawing.Color]::FromArgb(255, 11, 110, 121)
$dark   = [System.Drawing.Color]::FromArgb(255, 10, 22, 29)
$amber  = [System.Drawing.Color]::FromArgb(255, 245, 184, 46)

function New-Canvas($w, $h) {
  $b = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  return @($b, $g)
}

# The dial mark centred at (cx, cy) with outer radius r.
function Draw-Mark($g, $cx, $cy, $r, [bool]$ring = $true, $arcColor = [System.Drawing.Color]::White, $dotColor = $amber) {
  $w = $r * 0.24
  $rr = $r - $w / 2
  $rect = New-Object System.Drawing.RectangleF ($cx - $rr), ($cy - $rr), (2 * $rr), (2 * $rr)
  if ($ring) {
    $p0 = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(70, 255, 255, 255)), $w
    $g.DrawEllipse($p0, $rect)
  }
  $p = New-Object System.Drawing.Pen $arcColor, $w
  $p.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $p.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawArc($p, $rect, -90, 270)
  $d = $r * 0.22
  $g.FillEllipse((New-Object System.Drawing.SolidBrush $dotColor), ($cx - $d / 2), ($cy - $d / 2), $d, $d)
}

function Save($bg, $name) { $bg[1].Dispose(); $bg[0].Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png); $bg[0].Dispose() }

# App icon, 1024 x 1024, full bleed (the stores round the corners themselves).
$c = New-Canvas 1024 1024; $c[1].Clear($petrol); Draw-Mark $c[1] 512 512 330; Save $c "icon-only.png"
# Android adaptive icon: background layer and a foreground inside the 66% safe zone.
$c = New-Canvas 1024 1024; $c[1].Clear($petrol); Save $c "icon-background.png"
$c = New-Canvas 1024 1024; $c[1].Clear([System.Drawing.Color]::Transparent); Draw-Mark $c[1] 512 512 250; Save $c "icon-foreground.png"
# Splash screens, 2732 x 2732, mark in the middle.
$c = New-Canvas 2732 2732; $c[1].Clear($petrol); Draw-Mark $c[1] 1366 1366 300; Save $c "splash.png"
$c = New-Canvas 2732 2732; $c[1].Clear($dark); Draw-Mark $c[1] 1366 1366 300; Save $c "splash-dark.png"

# Android notification icon: white on transparent, no ring, in the sizes Android expects.
$res = Join-Path $root "android\app\src\main\res"
foreach ($d in @(@("mdpi", 24), @("hdpi", 36), @("xhdpi", 48), @("xxhdpi", 72), @("xxxhdpi", 96))) {
  $s = $d[1]
  $c = New-Canvas $s $s; $c[1].Clear([System.Drawing.Color]::Transparent)
  Draw-Mark $c[1] ($s / 2) ($s / 2) ($s * 0.42) $false ([System.Drawing.Color]::White) ([System.Drawing.Color]::White)
  $dir = Join-Path $res ("drawable-" + $d[0])
  New-Item -ItemType Directory -Force $dir | Out-Null
  $c[1].Dispose(); $c[0].Save((Join-Path $dir "ic_stat_paydial.png"), [System.Drawing.Imaging.ImageFormat]::Png); $c[0].Dispose()
}
Write-Output "Drew resources/ and the notification icon."
