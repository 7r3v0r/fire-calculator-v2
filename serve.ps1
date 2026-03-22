$root = $PSScriptRoot

$mimeTypes = @{
    '.html' = 'text/html'
    '.css'  = 'text/css'
    '.js'   = 'application/javascript'
    '.json' = 'application/json'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.gif'  = 'image/gif'
    '.svg'  = 'image/svg+xml'
    '.ico'  = 'image/x-icon'
    '.woff' = 'font/woff'
    '.woff2'= 'font/woff2'
    '.ttf'  = 'font/ttf'
    '.md'   = 'text/plain'
}

# Try to bind to a random port between 3001-3999, retry on failure
$listener = [System.Net.HttpListener]::new()
$maxAttempts = 20
$port = 0
for ($i = 0; $i -lt $maxAttempts; $i++) {
    $port = Get-Random -Minimum 3001 -Maximum 4000
    try {
        $listener.Prefixes.Clear()
        $listener.Prefixes.Add("http://localhost:$port/")
        $listener.Start()
        break
    } catch {
        if ($i -eq ($maxAttempts - 1)) {
            Write-Host "ERROR: Could not find an available port after $maxAttempts attempts."
            exit 1
        }
        Write-Host "Port $port in use, trying another..."
        # Need a fresh listener after a failed start
        $listener = [System.Net.HttpListener]::new()
    }
}
Write-Host "Server running on http://localhost:$port"
Write-Host "Serving files from: $root"
Write-Host "Press Ctrl+C to stop."

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = $ctx.Request.Url.LocalPath

    if ($path -eq '/') { $path = '/fire-app/modules/income-expenses.html' }

    $filePath = Join-Path $root ($path -replace '/', '\')

    if (Test-Path $filePath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
        $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
        $ctx.Response.ContentType = $contentType
        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
        $ctx.Response.StatusCode = 404
        $msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $path")
        $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.Close()
}
