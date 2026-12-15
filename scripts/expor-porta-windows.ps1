# Expõe a porta do jogo (WSL em modo NAT) para a rede local.
# Rode em um PowerShell COMO ADMINISTRADOR, sempre que o WSL reiniciar (o IP interno muda).
#
#   powershell -ExecutionPolicy Bypass -File .\scripts\expor-porta-windows.ps1 [-Port 3000]

param(
  [int]$Port = 3000,
  [string]$Distro = "Ubuntu-22.04"
)

$ErrorActionPreference = "Stop"

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Execute este script em um PowerShell como administrador."
}

# 1. IP interno atual do WSL (o primeiro endereço de "hostname -I").
$wslIps = (wsl -d $Distro -- bash -c "hostname -I").Trim()
$wslIp = ($wslIps -split "\s+")[0]
if (-not $wslIp) { throw "Não consegui descobrir o IP do WSL. O Ubuntu está instalado e iniciado?" }

# 2. Repasse do Windows (0.0.0.0:Porta) para o WSL. Substitui uma regra anterior.
netsh interface portproxy delete v4tov4 listenport=$Port listenaddress=0.0.0.0 | Out-Null
netsh interface portproxy add v4tov4 listenport=$Port listenaddress=0.0.0.0 connectport=$Port connectaddress=$wslIp | Out-Null

# 3. Regra de firewall (só perfil Privado), criada uma vez.
$ruleName = "DDTank $Port"
if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Private | Out-Null
}

# 4. Resumo: endereços que os amigos podem usar.
Write-Host ""
Write-Host "Repasse ativo: 0.0.0.0:$Port -> ${wslIp}:$Port" -ForegroundColor Green
Write-Host "Endereços para a rede local:"
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.InterfaceAlias -notmatch "WSL|vEthernet" } |
  ForEach-Object { Write-Host ("  http://{0}:{1}" -f $_.IPAddress, $Port) }
Write-Host ""
Write-Host "Para desfazer: netsh interface portproxy delete v4tov4 listenport=$Port listenaddress=0.0.0.0"
