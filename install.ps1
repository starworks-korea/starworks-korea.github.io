# STAR Works programs - one-line install for Windows 10/11 (source: _offline/oneline/install.src.ps1)
#
# Command Prompt, PowerShell or the Run box (Win+R), the same line:
#   all programs:  powershell -NoProfile -Command "& ([scriptblock]::Create((irm https://starworks-korea.github.io/install.ps1)))"
#   one program:   powershell -NoProfile -Command "& ([scriptblock]::Create((irm https://starworks-korea.github.io/install.ps1))) StarCAD-CAD"
#   (after CAD or all, it asks y/N before connecting AI apps; add "ai" to connect without asking, "noai" to skip)
# Inside PowerShell, shorter:  irm https://starworks-korea.github.io/install.ps1 | iex   (one program: put $env:STARCAD='StarCAD-CAD'; first)
#
# Downloads the latest edition from GitHub Releases, checks its SHA-256, installs silently for this user without admin rights.
# Running it again installs the new edition over the old one. Execution policy and antivirus settings are not touched.
# This file is ASCII only on purpose: Windows PowerShell 5.1 misreads UTF-8 text without a BOM.
& {
  param([string]$Program, [string]$Option)
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  function K([string]$b) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) }
  try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
  $p = if ($Program) { $Program.Trim() } elseif ($env:STARCAD) { $env:STARCAD.Trim() } else { 'all' }
  Remove-Item Env:STARCAD -ErrorAction SilentlyContinue
  if ($p -notmatch '^(all|StarCAD-[A-Za-z0-9-]+)$') { throw ((K '7ZSE66Gc6re4656oIOydtOumhOydtCDsmKzrsJTrpbTsp4Ag7JWK7Iq164uI64ukOiB7MH0=') -f $p) }
  $f = if ($p -eq 'all') { 'StarWorks-Offline-Windows.exe' } else { $p + '-Windows.exe' }
  $base = 'https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download/'
  $dir = Join-Path ([IO.Path]::GetTempPath()) ('starworks-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $dir | Out-Null
  try {
    Write-Host ((K '67Cb64qUIOykkTogezB9') -f $f)
    Invoke-WebRequest -UseBasicParsing -Uri ($base + 'SHA256SUMS.txt') -OutFile (Join-Path $dir 'sums.txt')
    $want = $null
    foreach ($l in Get-Content (Join-Path $dir 'sums.txt')) {
      $a = $l.Trim() -split '\s+', 2
      if ($a.Count -eq 2 -and $a[1].TrimStart('*') -eq $f) { $want = $a[0].ToLower() }
    }
    if (-not $want) { throw ((K '7LWc7IugIOyEpOy5mO2MkOyXkCB7MH0g7J20IOyXhuyKteuLiOuLpC4g7Yi0IO2OmOydtOyngOyXkOyEnCDsnbTrpoTsnYQg64uk7IucIO2ZleyduO2VtCDso7zshLjsmpQu') -f $f) }
    $exe = Join-Path $dir $f
    try { Invoke-WebRequest -UseBasicParsing -Uri ($base + $f) -OutFile $exe }
    catch { throw ((K '67Cb7KeAIOuqu+2WiOyKteuLiOuLpDogezB9ICh7MX0p') -f $f, $_.Exception.Message) }
    $got = (Get-FileHash -Algorithm SHA256 -Path $exe).Hash.ToLower()
    if ($got -ne $want) { throw (K '67Cb7J2AIO2MjOydvOydmCBTSEEtMjU2IOydtCDrp57sp4Ag7JWK7JWEIOyEpOy5mO2VmOyngCDslYrslZjsirXri4jri6QuIOyeoOyLnCDrkqQg64uk7IucIO2VtCDrs7TshLjsmpQu') }
    Write-Host (K 'U0hBLTI1NiDtmZXsnbguIOyEpOy5mCDspJEuLi4=')
    $pr = Start-Process -FilePath $exe -ArgumentList '/S' -Wait -PassThru
    if ($pr.ExitCode -ne 0) { throw ((K '7ISk7LmY6rCAIOuBneuCmOyngCDslYrslZjsirXri4jri6QgKOy9lOuTnCB7MH0p') -f $pr.ExitCode) }
    Write-Host (K '7ISk7LmY7ZaI7Iq164uI64ukLiDrsJTtg5XtmZTrqbTsnbTrgpgg7Iuc7J6RIOuplOuJtOydmCDrsJTroZzqsIDquLDroZwg7Jes7IS47JqULiDsp4DsmrDquLDripQg7ISk7KCVID4g7JWx7JeQ7IScIO2VqeuLiOuLpC4=')
    if ($p -eq 'all' -or $p -eq 'StarCAD-CAD') {
      $go = $Option -eq 'ai'
      if (-not $go -and $Option -ne 'noai' -and -not [Console]::IsInputRedirected) {
        $go = (Read-Host (K 'QUkg7JWxKENsYXVkZcK3Q29kZXjCt0dlbWluaSBDTEnCt0N1cnNvcinsl5AgQ0FEIOulvCDsl7DqsrDtlaDquYzsmpQ/IOybkOuemCDshKTsoJXsnYAg7IKs67O47J2EIOuCqOq5geuLiOuLpCAoeS9OKQ==')) -match '^[yY]'
      }
      if ($go) {
        $m = 'https://starworks-korea.github.io/tools/starcad-mcp/'; $mx = Join-Path $dir 'starcad-mcp.exe'
        Invoke-WebRequest -UseBasicParsing -Uri ($m + 'SHA256SUMS.txt') -OutFile (Join-Path $dir 'mcp.txt')
        Invoke-WebRequest -UseBasicParsing -Uri ($m + 'starcad-mcp.exe') -OutFile $mx
        $mw = (Get-Content (Join-Path $dir 'mcp.txt') | Where-Object { $_ -match '\sstarcad-mcp\.exe$' } | Select-Object -First 1) -replace '\s.*$', ''
        if (-not $mw -or (Get-FileHash -Algorithm SHA256 -Path $mx).Hash.ToLower() -ne $mw.ToLower()) { Write-Warning (K 'QUkg7Jew6rKwIO2UhOuhnOq3uOueqOydmCBTSEEtMjU2IOydtCDrp57sp4Ag7JWK7JWEIOyXsOqysO2VmOyngCDslYrslZjsirXri4jri6Qu') }
        else {
          if ($Option -eq 'ai') { & $mx setup --yes } else { & $mx setup }
          if ($LASTEXITCODE -ne 0) { Write-Warning (K 'QUkg7JWxIOyXsOqysOydtCDrgZ3rgpjsp4Ag7JWK7JWY7Iq164uI64ukLiDrgpjspJHsl5Ag64uk7IucIO2VtCDrs7TshLjsmpQu') }
        }
      }
    }
  } finally {
    Remove-Item -Recurse -Force -Path $dir -ErrorAction SilentlyContinue
  }
} @args
