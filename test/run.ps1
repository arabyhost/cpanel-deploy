# Builds both packages with the official KeePass and tries them inside it. Usage: test\run.ps1 <folder for the results>
param([string]$Out = 'results')
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory $Out, dist -Force | Out-Null
$Out = (Resolve-Path $Out).Path
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
curl.exe -sL -o keepass.zip https://downloads.sourceforge.net/keepass/KeePass-2.62.zip
Expand-Archive keepass.zip keepass -Force

$engine = 'DomainName', 'Registration', 'Registries' | ForEach-Object { "src\$_.cs" }
& $csc /nologo /codepage:65001 /warn:4 /warnaserror+ /out:engine.exe /r:System.Web.Extensions.dll $engine test\EngineTest.cs | Out-File "$Out\build.txt" -Encoding utf8
& $csc /nologo /codepage:65001 /warn:4 /warnaserror+ /optimize+ /target:library /out:dist\KeeDomainExpiry.dll /r:keepass\KeePass.exe /r:System.Web.Extensions.dll (Get-ChildItem src\*.cs).FullName Properties\AssemblyInfo.cs | Out-File "$Out\build.txt" -Append -Encoding utf8
& $csc /nologo /codepage:65001 /target:library /out:Probe.dll /r:keepass\KeePass.exe test\Probe.cs | Out-File "$Out\build.txt" -Append -Encoding utf8
& $csc /nologo /codepage:65001 /out:keepass\MakeDatabase.exe /r:keepass\KeePass.exe test\MakeDatabase.cs | Out-File "$Out\build.txt" -Append -Encoding utf8

.\engine.exe "$Out\engine.txt" test\addresses.tsv
keepass\MakeDatabase.exe demo.kdbx demo test\entries.tsv

New-Item -ItemType Directory plgx\KeeDomainExpiry -Force | Out-Null
Copy-Item KeeDomainExpiry.csproj plgx\KeeDomainExpiry -Force
Copy-Item src, Properties plgx\KeeDomainExpiry -Recurse -Force
Start-Process keepass\KeePass.exe -ArgumentList '--plgx-create', "`"$pwd\plgx\KeeDomainExpiry`"" -Wait
Copy-Item plgx\KeeDomainExpiry.plgx dist

New-Item -ItemType Directory keepass\Languages, keepass\Plugins -Force | Out-Null
$xml = [IO.File]::ReadAllBytes("$pwd\test\arabic.xml")
$file = [IO.File]::Create("$pwd\keepass\Languages\Arabic.lngx")
$gzip = New-Object IO.Compression.GZipStream $file, ([IO.Compression.CompressionMode]::Compress)
$gzip.Write($xml, 0, $xml.Length); $gzip.Close()

foreach ($run in @(@('dll', 'dll', ''), @('plgx', 'plgx', ''), @('arabic', 'dll', 'Arabic.lngx'))) {
  $env:PROBE_OUT = "$Out\$($run[0])"
  New-Item -ItemType Directory $env:PROBE_OUT -Force | Out-Null
  "<?xml version=`"1.0`" encoding=`"utf-8`"?><Configuration><Meta><PreferUserConfiguration>false</PreferUserConfiguration></Meta><Application><LanguageFile>$($run[2])</LanguageFile><Start><CheckForUpdate>false</CheckForUpdate><CheckForUpdateConfigured>true</CheckForUpdateConfigured></Start></Application></Configuration>" | Set-Content keepass\KeePass.config.xml -Encoding UTF8
  Get-ChildItem keepass\Plugins | Remove-Item -Force
  Copy-Item "dist\KeeDomainExpiry.$($run[1])", Probe.dll keepass\Plugins
  $p = Start-Process keepass\KeePass.exe -ArgumentList "`"$pwd\demo.kdbx`"", '-pw:demo' -PassThru
  if (-not $p.WaitForExit(120000)) { $p.Kill(); 'BAD KeePass did not finish' | Out-File "$env:PROBE_OUT\probe.txt" -Append -Encoding utf8 }
}

$bad = 0
foreach ($name in 'build.txt', 'engine.txt', 'dll\probe.txt', 'plgx\probe.txt', 'arabic\probe.txt') {
  $text = Get-Content "$Out\$name" -Encoding utf8 -ErrorAction SilentlyContinue
  "== $name"; $text | Where-Object { $_ -notmatch '^shortcut' }
  if ($text -match 'BAD|error CS|warning CS') { $bad++ }
  if ($name -match 'probe' -and -not ($text -match '^end$')) { $bad++ }
}
"$bad reports with a fault"
exit $bad
