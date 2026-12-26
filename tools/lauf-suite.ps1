# Faehrt tests\run-tests.ps1 in drei Teilen gleichzeitig (rund 40 statt 90 s) und zaehlt sie zusammen.
# Fuer die Arbeit am Entwicklungsrechner; die CI faehrt weiter alles am Stueck (release.yml).
#
# Aufruf:  .\tools\lauf-suite.ps1          rote Pruefungen, Summe
#          .\tools\lauf-suite.ps1 -Alles   die ganze Ausgabe der drei Teile
#
# Jeder Teil faehrt andere Pruefungen; keine zwei Teile fassen dieselbe Datei an. Ein Teil, der abbricht
# oder keine Ergebniszeile schreibt, macht den Lauf rot: die Summe muss die Zahl aus dem Kopf treffen.
param([switch]$Alles)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$suite = Join-Path $root 'tests\run-tests.ps1'
$erwartet = [int][regex]::Match([IO.File]::ReadAllText($suite), '(?m)^\$erwartet = (\d+)').Groups[1].Value
$uhr = [Diagnostics.Stopwatch]::StartNew()
$wirt = (Get-Process -Id $PID).Path
$teile = @(1, 2, 3 | ForEach-Object {
    $aus = Join-Path $env:TEMP ('WW_suite_' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.txt')
    $p = Start-Process -FilePath $wirt -NoNewWindow -PassThru -RedirectStandardOutput $aus -RedirectStandardError ($aus + '.err') `
        -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $suite + '"'), '-Teil', "$_")
    $null = $p.Handle
    New-Object PSObject -Property @{ Nummer = $_; Prozess = $p; Aus = $aus }
})
$gut = 0; $schlecht = 0; $rot = $false
foreach ($t in $teile) {
    $t.Prozess.WaitForExit()
    $text = @(Get-Content $t.Aus -ErrorAction SilentlyContinue) + @(Get-Content ($t.Aus + '.err') -ErrorAction SilentlyContinue)
    Remove-Item $t.Aus, ($t.Aus + '.err') -ErrorAction SilentlyContinue
    $erg = $text | Select-String 'Ergebnis: (\d+) bestanden, (\d+) fehlgeschlagen' | Select-Object -Last 1
    if ($null -eq $erg) { $rot = $true; Write-Host "Teil $($t.Nummer) ist abgebrochen (Exit $($t.Prozess.ExitCode)):" -ForegroundColor Red; $text | Select-Object -Last 15 | Write-Host; continue }
    $gut += [int]$erg.Matches[0].Groups[1].Value
    $schlecht += [int]$erg.Matches[0].Groups[2].Value
    if ($t.Prozess.ExitCode -ne 0) { $rot = $true }
    if ($Alles) { $text | Write-Host; continue }
    $zeigen = $false
    foreach ($z in $text) {
        if ($z -match '^\s*\[FEHL\]') { $zeigen = $true } elseif ($z -match '^\s*\[ok\]|^\S|^\s*$') { $zeigen = $false }
        if ($zeigen) { Write-Host $z }
    }
}
if ($gut + $schlecht -ne $erwartet) { $rot = $true; Write-Host "Es liefen $($gut + $schlecht) Pruefungen, erwartet werden $erwartet" -ForegroundColor Red }
Write-Host ("Ergebnis: {0} bestanden, {1} fehlgeschlagen (von {2} Pruefungen, 3 Teile, {3} s)" -f $gut, $schlecht, $erwartet, [int]$uhr.Elapsed.TotalSeconds) -ForegroundColor $(if ($rot) { 'Red' } else { 'Green' })
if ($rot) { exit 1 }
exit 0
