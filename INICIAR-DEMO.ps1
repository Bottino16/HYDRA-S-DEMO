param([switch]$Ngrok,[string]$Domain)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $env:ADMIN_USER='master_demo'
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Write-Host 'HYDRA-S-DEMO: SIMULACAO, porta 3002, sem Arduino.'
    do {
        $demoPassword=Read-Host 'Defina a senha MASTER (12+, maiuscula, minuscula, numero e simbolo)' -AsSecureString
        try { $env:ADMIN_PASSWORD=[System.Net.NetworkCredential]::new('', $demoPassword).Password }
        finally { $demoPassword.Dispose() }
        & node -e "try{require('./src/password').validatePassword(process.env.ADMIN_PASSWORD,process.env.ADMIN_USER)}catch(e){console.error(e.message);process.exit(1)}"
    } while($LASTEXITCODE -ne 0)
    if($Ngrok){
        if(-not $Domain){$Domain=Read-Host 'Dominio HTTPS fixo ngrok'}
        & node scripts/start-ngrok.js --domain $Domain --port 3002
    }else{
        & node scripts/start-demo-local.js 3002
    }
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Pop-Location
}
