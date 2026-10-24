param(
 [Parameter(Mandatory=$true)][string]$JavaDir,
 [Parameter(Mandatory=$true)][string]$BuildToolsDir,
 [Parameter(Mandatory=$true)][string]$PlatformJar,
 [Parameter(Mandatory=$true)][string]$BundletoolJar
)
$ErrorActionPreference='Stop'
$projectDir=$PSScriptRoot
$buildDir=Join-Path $projectDir 'build'
$javaTemp=Join-Path $buildDir 'tmp'
New-Item -ItemType Directory -Force -Path $javaTemp,(Join-Path $buildDir 'classes'),(Join-Path $buildDir 'dex') | Out-Null
$javaExe=Join-Path $JavaDir 'bin/java.exe'
function CheckResult($step){if($LASTEXITCODE -ne 0){throw "Build failed: $step"}}
& (Join-Path $JavaDir 'bin/javac.exe') -encoding UTF-8 -source 8 -target 8 -classpath $PlatformJar -d (Join-Path $buildDir 'classes') (Join-Path $projectDir 'src/org/malikiacademy/learning/MainActivity.java')
CheckResult 'Java'
$classFiles=Get-ChildItem (Join-Path $buildDir 'classes') -Filter '*.class' -Recurse | ForEach-Object FullName
& $javaExe "-Djava.io.tmpdir=$javaTemp" -cp (Join-Path $BuildToolsDir 'lib/d8.jar') com.android.tools.r8.D8 --lib $PlatformJar --min-api 26 --output (Join-Path $buildDir 'dex') $classFiles
CheckResult 'DEX'
& (Join-Path $BuildToolsDir 'aapt2.exe') compile --dir (Join-Path $projectDir 'res') -o (Join-Path $buildDir 'resources.zip')
CheckResult 'Resources'
& (Join-Path $BuildToolsDir 'aapt2.exe') link --auto-add-overlay --proto-format -o (Join-Path $buildDir 'resources.apk') -I $PlatformJar --manifest (Join-Path $projectDir 'AndroidManifest.xml') -R (Join-Path $buildDir 'resources.zip')
CheckResult 'Package'
$module=Join-Path $buildDir ('module-'+[Guid]::NewGuid().ToString('N'))
[IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $buildDir 'resources.apk'),$module)
New-Item -ItemType Directory -Force -Path (Join-Path $module 'manifest'),(Join-Path $module 'dex') | Out-Null
Move-Item -LiteralPath (Join-Path $module 'AndroidManifest.xml') -Destination (Join-Path $module 'manifest/AndroidManifest.xml')
Copy-Item (Join-Path $buildDir 'dex/*.dex') (Join-Path $module 'dex')
$base=Join-Path $buildDir 'base.zip'
& (Join-Path $JavaDir 'bin/jar.exe') "-J-Djava.io.tmpdir=$javaTemp" cMf $base -C $module .
CheckResult 'Module ZIP'
$bundle=Join-Path $buildDir 'academy-connected-unsigned.aab'
& $javaExe "-Djava.io.tmpdir=$javaTemp" -jar $BundletoolJar build-bundle "--modules=$base" "--output=$bundle" --overwrite
CheckResult 'Bundle'
& $javaExe "-Djava.io.tmpdir=$javaTemp" -jar $BundletoolJar validate "--bundle=$bundle"
CheckResult 'Validation'
Write-Output $bundle
