# Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
# Draws the master artwork the app stores need (icon, adaptive icon layers, splash screens and the
# Android notification icon) into resources/. Then `npm run assets` makes every size from them.
# The mark: two slices of the month dial, opened to a V, holding a coin. Same shapes as icons/icon.svg.
# It also draws the website's icons in icons/.
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "resources"
New-Item -ItemType Directory -Force $out | Out-Null

$white = [System.Drawing.Color]::White
$lilac = [System.Drawing.Color]::FromArgb(255, 185, 168, 255)
$coin  = [System.Drawing.Color]::FromArgb(255, 255, 176, 124)

# Night: violet at the top left, almost black at the bottom right, like the app itself.
function Fill-Night($g, $w, $h, [bool]$deep = $false) {
  if ($deep) { $a = [System.Drawing.Color]::FromArgb(255, 35, 27, 82); $b = [System.Drawing.Color]::FromArgb(255, 15, 13, 30) }
  else { $a = [System.Drawing.Color]::FromArgb(255, 58, 44, 140); $b = [System.Drawing.Color]::FromArgb(255, 23, 18, 48) }
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.PointF 0, 0), (New-Object System.Drawing.PointF $w, $h), $a, $b
  $brush.WrapMode = [System.Drawing.Drawing2D.WrapMode]::TileFlipXY
  $g.FillRectangle($brush, 0, 0, $w, $h)
}

function New-Canvas($w, $h) {
  $b = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  return @($b, $g)
}

# Points on the short arc with radius $r from (x1, y1) to (x2, y2), as the "A" command in an SVG path draws it.
function Get-Arc($x1, $y1, $x2, $y2, $r, [bool]$sweep) {
  $dx = $x2 - $x1; $dy = $y2 - $y1; $d = [Math]::Sqrt($dx * $dx + $dy * $dy); $h = [Math]::Sqrt([Math]::Max(0, $r * $r - $d * $d / 4)); $side = if ($sweep) { 1 } else { -1 }
  $cx = ($x1 + $x2) / 2 - $side * $h * $dy / $d; $cy = ($y1 + $y2) / 2 + $side * $h * $dx / $d
  $a = [Math]::Atan2($y1 - $cy, $x1 - $cx); $e = [Math]::Atan2($y2 - $cy, $x2 - $cx) - $a
  while ($e -gt [Math]::PI) { $e -= 2 * [Math]::PI }; while ($e -lt -[Math]::PI) { $e += 2 * [Math]::PI }
  0..48 | ForEach-Object { $t = $a + $e * $_ / 48; , @(($cx + $r * [Math]::Cos($t)), ($cy + $r * [Math]::Sin($t))) }
}

# The mark, $size wide, its middle at (cx, cy). It is drawn on a field of 100 x 100 units, from 18 to 84 in height.
function Draw-Mark($g, $cx, $cy, $size, $left = $lilac, $right = $white, $dot = $coin) {
  $k = $size / 100; $x0 = $cx - 50 * $k; $y0 = $cy - 51 * $k
  $slices = @(
    @($left, @((Get-Arc 4.4 39.4 26.3 25.7 62 $true) + (Get-Arc 45.4 78.4 43.3 79.7 6 $false))),
    @($right, @((Get-Arc 73.7 25.7 95.6 39.4 62 $true) + (Get-Arc 56.7 79.7 54.6 78.4 6 $false)))
  )
  foreach ($s in $slices) {
    $pts = [System.Drawing.PointF[]]($s[1] | ForEach-Object { New-Object System.Drawing.PointF ($x0 + $_[0] * $k), ($y0 + $_[1] * $k) })
    $pen = New-Object System.Drawing.Pen $s[0], (6 * $k); $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $g.FillPolygon((New-Object System.Drawing.SolidBrush $s[0]), $pts); $g.DrawPolygon($pen, $pts)
  }
  $g.FillEllipse((New-Object System.Drawing.SolidBrush $dot), [single]($x0 + 37 * $k), [single]($y0 + 21 * $k), [single](26 * $k), [single](26 * $k))
}

function Save($bg, $path) { $bg[1].Dispose(); $bg[0].Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $bg[0].Dispose() }

# App icon, 1024 x 1024, full bleed (the stores round the corners themselves).
$c = New-Canvas 1024 1024; Fill-Night $c[1] 1024 1024; Draw-Mark $c[1] 512 512 720; Save $c (Join-Path $out "icon-only.png")
# The website's icons. The mark stays inside the middle 80%, so round and square masks both work.
foreach ($i in @(@("icon-192.png", 192), @("icon-512.png", 512), @("apple-touch-icon.png", 180))) {
  $s = $i[1]; $c = New-Canvas $s $s; Fill-Night $c[1] $s $s; Draw-Mark $c[1] ($s / 2) ($s / 2) ($s * 0.68); Save $c (Join-Path (Join-Path $root "icons") $i[0])
}
# Android adaptive icon: background layer and a foreground inside the safe zone.
$c = New-Canvas 1024 1024; Fill-Night $c[1] 1024 1024; Save $c (Join-Path $out "icon-background.png")
$c = New-Canvas 1024 1024; $c[1].Clear([System.Drawing.Color]::Transparent); Draw-Mark $c[1] 512 512 640; Save $c (Join-Path $out "icon-foreground.png")
# Splash screens, 2732 x 2732, mark in the middle.
$c = New-Canvas 2732 2732; Fill-Night $c[1] 2732 2732; Draw-Mark $c[1] 1366 1366 620; Save $c (Join-Path $out "splash.png")
$c = New-Canvas 2732 2732; Fill-Night $c[1] 2732 2732 $true; Draw-Mark $c[1] 1366 1366 620; Save $c (Join-Path $out "splash-dark.png")

# Android notification icon: white on transparent, in the sizes Android expects.
$res = Join-Path $root "android\app\src\main\res"
foreach ($d in @(@("mdpi", 24), @("hdpi", 36), @("xhdpi", 48), @("xxhdpi", 72), @("xxxhdpi", 96))) {
  $s = $d[1]; $c = New-Canvas $s $s; $c[1].Clear([System.Drawing.Color]::Transparent)
  Draw-Mark $c[1] ($s / 2) ($s / 2) ($s * 0.92) $white $white $white
  $dir = Join-Path $res ("drawable-" + $d[0])
  New-Item -ItemType Directory -Force $dir | Out-Null
  Save $c (Join-Path $dir "ic_stat_paydial.png")
}
Write-Output "Drew resources/, icons/ and the notification icon."
