# Local web server for the Windows launcher.
# Serves only the game folder, and only to this computer (127.0.0.1). Close the window to stop it.
param([ValidateRange(1, 65535)][int]$Port = 8765, [switch]$NoBrowser)

$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\app')).TrimEnd('\') + '\'
$indexFile = Get-Item -LiteralPath (Join-Path $root 'index.html') -ErrorAction Stop
$sha = [Security.Cryptography.SHA256]::Create()
try { $gameId = [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToUpperInvariant()))) }
finally { $sha.Dispose() }
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.txt' = 'text/plain; charset=utf-8'; '.wasm' = 'application/wasm'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'
  '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'
}

function Test-RunningGame([string]$url) {
  $request = [Net.HttpWebRequest]::Create($url)
  $request.Proxy = $null
  $request.AllowAutoRedirect = $false
  $request.Timeout = 1500
  $request.ReadWriteTimeout = 1500
  $response = $null
  try {
    $response = $request.GetResponse()
    if ([int]$response.StatusCode -ne 200) { return $false }
    $runningId = $response.Headers['X-Cuipi-Game']
    if ($runningId) { return $runningId -ceq $gameId }

    # Older launchers have no instance header. Match the entire game entry page.
    if ($response.ContentLength -ne $indexFile.Length) { return $false }
    $reader = [IO.StreamReader]::new($response.GetResponseStream())
    try {
      $localPage = [IO.File]::ReadAllText($indexFile.FullName)
      return $reader.ReadToEnd().Equals($localPage, [StringComparison]::Ordinal)
    } finally { $reader.Dispose() }
  } catch {
    $errorDetail = $_.Exception.GetBaseException()
    if (-not $response -and $errorDetail -is [Net.WebException]) { $response = $errorDetail.Response }
    return $false
  } finally {
    if ($response) { $response.Close() }
  }
}

$lastPort = [Math]::Min(65535, $Port + 9)
for ($candidate = $Port; $candidate -le $lastPort; $candidate++) {
  $url = "http://127.0.0.1:$candidate/index.html"
  $listener = $null
  try {
    $listener = New-Object System.Net.HttpListener -ErrorAction Stop
    $listener.Prefixes.Add("http://127.0.0.1:$candidate/")
    $listener.Start()
    Write-Host '游戏服务已启动，关闭此窗口即可停止。'
    break
  } catch {
    $cause = $_.Exception.GetBaseException()
    if ($listener) { $listener.Close(); $listener = $null }
    if (Test-RunningGame $url) {
      Write-Host '游戏已在运行，正在重新打开。'
      break
    }
    # Windows can report sharing violation, access denied, or address already in use.
    if ($candidate -eq $lastPort -or $cause -isnot [Net.HttpListenerException] -or $cause.NativeErrorCode -notin 5, 32, 183, 10048) {
      Write-Host ("无法在端口 {0} 启动游戏。{1}" -f $candidate, $cause.Message)
      exit 2
    }
  }
}

Write-Host "游戏地址 $url"
if (-not $NoBrowser) {
  try { Start-Process $url -ErrorAction Stop } catch {
    Write-Host '请在浏览器中打开上面的网址。'
    if (-not $listener) { [void](Read-Host '按回车关闭此窗口') }
  }
}
if (-not $listener) { exit 0 }

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
    $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
    if ([IO.Directory]::Exists($path)) { $path = [IO.Path]::Combine($path, 'index.html') }
    if (-not $path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($path)) {
      $res.StatusCode = 404
    } elseif ($req.HttpMethod -ne 'GET' -and $req.HttpMethod -ne 'HEAD') {
      $res.StatusCode = 405
    } else {
      $ext = [IO.Path]::GetExtension($path).ToLowerInvariant()
      if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
      $res.AddHeader('Cache-Control', 'no-cache')
      $res.AddHeader('X-Cuipi-Game', $gameId)
      $bytes = [IO.File]::ReadAllBytes($path)
      $res.ContentLength64 = $bytes.Length
      if ($req.HttpMethod -eq 'GET') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    }
  } catch {
    try { $res.StatusCode = 500 } catch {}
  } finally {
    try { $res.Close() } catch {}
  }
}
