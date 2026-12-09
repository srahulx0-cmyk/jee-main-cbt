Write-Host "Starting Cloudflare Tunnel for http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Write-Host "Copy the https://....trycloudflare.com URL below and paste it into your Android APK Backend Server URL!" -ForegroundColor Yellow
cloudflared tunnel --url http://127.0.0.1:8000
