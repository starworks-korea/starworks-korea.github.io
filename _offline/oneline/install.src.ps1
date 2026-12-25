# 원본(읽기용). 홈페이지 맨 위 install.ps1 은 이 파일에서 `node _offline/oneline/make.mjs` 로 만듭니다.
# Windows PowerShell 5.1 은 BOM 없는 UTF-8 이나 octet-stream 으로 받은 글을 다른 글자 코드로 읽어
# 한글이 깨지고 따옴표처럼 보이는 글자가 생겨 스크립트가 멈추므로, 만들 때 한글 글은 모두 Base64(K '…')로 바꾸고
# 한글 주석은 뺍니다. 그래서 여기서는 한글을 작은따옴표 글에만 쓰고, 값은 -f 로 넣습니다.
& {
  param([string]$Program, [string]$Option)
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  function K([string]$b) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) }
  try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
  $p = if ($Program) { $Program.Trim() } elseif ($env:STARCAD) { $env:STARCAD.Trim() } else { 'all' }
  Remove-Item Env:STARCAD -ErrorAction SilentlyContinue
  if ($p -notmatch '^(all|StarCAD-[A-Za-z0-9-]+)$') { throw ('프로그램 이름이 올바르지 않습니다: {0}' -f $p) }
  $f = if ($p -eq 'all') { 'StarWorks-Offline-Windows.exe' } else { $p + '-Windows.exe' }
  $base = 'https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download/'
  $dir = Join-Path ([IO.Path]::GetTempPath()) ('starworks-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $dir | Out-Null
  try {
    Write-Host ('받는 중: {0}' -f $f)
    Invoke-WebRequest -UseBasicParsing -Uri ($base + 'SHA256SUMS.txt') -OutFile (Join-Path $dir 'sums.txt')
    $want = $null
    foreach ($l in Get-Content (Join-Path $dir 'sums.txt')) {
      $a = $l.Trim() -split '\s+', 2
      if ($a.Count -eq 2 -and $a[1].TrimStart('*') -eq $f) { $want = $a[0].ToLower() }
    }
    if (-not $want) { throw ('최신 설치판에 {0} 이 없습니다. 툴 페이지에서 이름을 다시 확인해 주세요.' -f $f) }
    $exe = Join-Path $dir $f
    try { Invoke-WebRequest -UseBasicParsing -Uri ($base + $f) -OutFile $exe }
    catch { throw ('받지 못했습니다: {0} ({1})' -f $f, $_.Exception.Message) }
    $got = (Get-FileHash -Algorithm SHA256 -Path $exe).Hash.ToLower()
    if ($got -ne $want) { throw '받은 파일의 SHA-256 이 맞지 않아 설치하지 않았습니다. 잠시 뒤 다시 해 보세요.' }
    Write-Host 'SHA-256 확인. 설치 중...'
    $pr = Start-Process -FilePath $exe -ArgumentList '/S' -Wait -PassThru
    if ($pr.ExitCode -ne 0) { throw ('설치가 끝나지 않았습니다 (코드 {0})' -f $pr.ExitCode) }
    Write-Host '설치했습니다. 바탕화면이나 시작 메뉴의 바로가기로 여세요. 지우기는 설정 > 앱에서 합니다.'
    # CAD(또는 전체)를 깔았을 때만, 고른 경우에만 AI 앱에 CAD 를 연결합니다. 기본은 하지 않음.
    if ($p -eq 'all' -or $p -eq 'StarCAD-CAD') {
      $go = $Option -eq 'ai'
      if (-not $go -and $Option -ne 'noai' -and -not [Console]::IsInputRedirected) {
        $go = (Read-Host 'AI 앱(Claude·Codex·Gemini CLI·Cursor)에 CAD 를 연결할까요? 원래 설정은 사본을 남깁니다 (y/N)') -match '^[yY]'
      }
      if ($go) {
        $m = 'https://starworks-korea.github.io/tools/starcad-mcp/'; $mx = Join-Path $dir 'starcad-mcp.exe'
        Invoke-WebRequest -UseBasicParsing -Uri ($m + 'SHA256SUMS.txt') -OutFile (Join-Path $dir 'mcp.txt')
        Invoke-WebRequest -UseBasicParsing -Uri ($m + 'starcad-mcp.exe') -OutFile $mx
        $mw = (Get-Content (Join-Path $dir 'mcp.txt') | Where-Object { $_ -match '\sstarcad-mcp\.exe$' } | Select-Object -First 1) -replace '\s.*$', ''
        if (-not $mw -or (Get-FileHash -Algorithm SHA256 -Path $mx).Hash.ToLower() -ne $mw.ToLower()) { Write-Warning 'AI 연결 프로그램의 SHA-256 이 맞지 않아 연결하지 않았습니다.' }
        else {
          if ($Option -eq 'ai') { & $mx setup --yes } else { & $mx setup }
          if ($LASTEXITCODE -ne 0) { Write-Warning 'AI 앱 연결이 끝나지 않았습니다. 나중에 다시 해 보세요.' }
        }
      }
    }
  } finally {
    Remove-Item -Recurse -Force -Path $dir -ErrorAction SilentlyContinue
  }
} @args
