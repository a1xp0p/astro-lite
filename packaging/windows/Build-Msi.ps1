# Windows x64, WiX Toolset 3 and Windows SDK. Pass an explicit certificate
# thumbprint, or -Unsigned for a build without publisher authentication.
[CmdletBinding(DefaultParameterSetName='Signed')]
param(
 [Parameter(Mandatory)][string]$SourceDir,
 [Parameter(Mandatory)][string]$OutDir,
 [Parameter(Mandatory)][string]$WixDir,
 [Parameter(Mandatory,ParameterSetName='Signed')][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$Thumbprint,
 [Parameter(ParameterSetName='Signed')][switch]$MachineStore,
 [Parameter(ParameterSetName='Signed')][string]$SignTool,
 [Parameter(Mandatory,ParameterSetName='Unsigned')][switch]$Unsigned
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$version=(Get-Content "$root/tauri.conf.json" -Raw | ConvertFrom-Json).version
$src=(Resolve-Path $SourceDir).Path
$exe=Get-Item "$src/AstroLite.exe"
if($exe.VersionInfo.ProductVersion -ne $version){throw 'Binary and project versions differ.'}
$dest=(New-Item -ItemType Directory -Force -Path $OutDir).FullName
$name="Astro-Lite-$version-Windows-x64-Setup.msi"
if(Test-Path "$dest/$name"){throw 'Output already exists.'}
$work=(New-Item -ItemType Directory -Path "$dest/build-$([guid]::NewGuid())").FullName
function Set-AstroSignature([string]$File){
 if($Unsigned){return}
 $store=if($MachineStore){'LocalMachine'}else{'CurrentUser'}
 $cert=Get-Item -LiteralPath "Cert:\$store\My\$Thumbprint"
 if(!$cert.HasPrivateKey -or $cert.NotAfter -le (Get-Date) -or $cert.NotBefore -gt (Get-Date) -or '1.3.6.1.5.5.7.3.3' -notin $cert.EnhancedKeyUsageList.ObjectId){throw 'A valid code signing certificate and private key are required.'}
 if(!$SignTool){$SignTool=Get-ChildItem 'C:/Program Files (x86)/Windows Kits/10/bin/*/x64/signtool.exe'|Sort-Object FullName|Select-Object -Last 1 -ExpandProperty FullName}
 if(!$SignTool){throw 'Install Windows SDK SignTool.'}
 $options=@('sign','/sha1',$Thumbprint,'/fd','SHA256','/tr','http://timestamp.digicert.com','/td','SHA256')
 if($MachineStore){$options+='/sm'}
 & $SignTool @options $File
 if($LASTEXITCODE){throw 'Signing failed.'}
 & $SignTool verify /pa /all /tw $File
 if($LASTEXITCODE){throw 'Signature or timestamp verification failed.'}
}
# Sign the staged executable before making the Portable ZIP from this directory.
Set-AstroSignature $exe.FullName
& "$WixDir/candle.exe" -nologo -arch x64 "-dVersion=$version" "-dSourceDir=$src" "-dIcon=$root/icons/icon.ico" -out "$work/Setup.wixobj" "$PSScriptRoot/Setup.wxs"
if($LASTEXITCODE){throw 'candle failed'}
& "$WixDir/light.exe" -nologo -sval -spdb -ext WixUIExtension -cultures:ru-ru -out "$work/$name" "$work/Setup.wixobj"
if($LASTEXITCODE){throw 'light failed'}
Set-AstroSignature "$work/$name"
Move-Item -LiteralPath "$work/$name" -Destination "$dest/$name"
Get-Item "$dest/$name"
