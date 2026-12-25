# Instala con la interfaz de verdad, usa la app, la actualiza y la desinstala. Deja capturas en capturas\
param([string]$Instalador)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class V{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);}'
New-Item -ItemType Directory -Force capturas | Out-Null
function Captura($n) {
  $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $r.Width, $r.Height
  [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
  $b.Save("$pwd\capturas\$n.png")
}
function Esperar($que, $s, [scriptblock]$c) {
  for ($i = 0; $i -lt $s * 2; $i++) { if (& $c) { Write-Host "ok: $que ($($i / 2) s)"; return }; Start-Sleep -Milliseconds 500 }
  Captura 'fallo'; throw "No ha pasado: $que"
}
$app = "$env:LOCALAPPDATA\Programs\Atomic Hub"; $exe = "$app\Atomic Hub.exe"; $datos = "$env:LOCALAPPDATA\Atomic Hub"
function Ventana { Get-Process 'Atomic Hub' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'Atomic Hub' } | Select-Object -First 1 }
function Asistente { Get-Process | Where-Object { $_.MainWindowTitle -like '*Atomic Hub*' -and $_.ProcessName -like 'Atomic-Hub-Instalador*' } | Select-Object -First 1 }
function Instalando { @(Get-Process | Where-Object { $_.ProcessName -like 'Atomic-Hub-Instalador*' }).Count -gt 0 }
function Intro { [V]::SetForegroundWindow((Asistente).MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 400; [Windows.Forms.SendKeys]::SendWait('{ENTER}') }
function Cerrar { (Ventana).CloseMainWindow() | Out-Null }
function Usar { node windows/probar.mjs @args; if ($LASTEXITCODE) { Captura "fallo-$($args[0])"; throw "Ha fallado: $args" } }

Start-Process $Instalador
Esperar 'se abre el instalador' 60 { Asistente }
Start-Sleep 2; Captura '1-inicio'
Intro; Start-Sleep 1; Captura '2-instalando-a'; Start-Sleep 3; Captura '2-instalando-b'
$menu = "$([Environment]::GetFolderPath('Programs'))\Atomic Hub.lnk"; $escritorio = "$([Environment]::GetFolderPath('Desktop'))\Atomic Hub.lnk"
Esperar 'termina de instalar' 240 { Test-Path $menu }
Start-Sleep 5; Captura '3-listo'
if (-not (Test-Path $escritorio)) { throw 'Falta el icono del escritorio' }
Intro
Esperar 'Abrir abre la app' 60 { Ventana }
Start-Sleep 4; Captura '4-app'
Cerrar; Esperar 'al cerrar la ventana se cierra' 30 { -not (Get-Process 'Atomic Hub' -ErrorAction SilentlyContinue) }


# --- un GitHub de mentira con instaladores de verdad: Space va con Inno Setup, Elo con NSIS y Send es un .exe suelto
$falsa = New-Item -ItemType Directory -Force "$env:TEMP\falsa"
gh release download -R bc-builds/atomic-space -p '*Instalador*.exe' -D $falsa; if ($LASTEXITCODE) { throw 'No baja Atomic Space' }
gh release download -R bc-builds/atomic-elo -p '*Instalador*.exe' -D $falsa; if ($LASTEXITCODE) { throw 'No baja Atomic Elo' }
# un programa mínimo que se queda abierto. Uno de Windows con otro nombre no arranca: le faltan sus textos
$suelto = "$env:TEMP\suelto.exe"
powershell.exe -NoProfile -Command "Add-Type -OutputType WindowsApplication -OutputAssembly '$suelto' -TypeDefinition 'class P { static void Main() { System.Threading.Thread.Sleep(600000); } }'"
if (-not (Test-Path $suelto)) { throw 'No se ha compilado el programa de prueba' }
Copy-Item $suelto "$falsa\Atomic-Send-0.0.1.exe"
$servidor = Start-Process node "windows/github-falso.mjs `"$falsa`" 9124" -PassThru -WindowStyle Hidden
$marca = "$app\resources\marca.txt"; $programas = [Environment]::GetFolderPath('Programs')
try {
  Esperar 'el GitHub de mentira contesta' 60 { try { @(Invoke-RestMethod 'http://127.0.0.1:9124/api/users/bc-builds/repos' -TimeoutSec 20).Count -ge 1 } catch { $false } }
  $env:ATOMIC_HUB_GITHUB = 'http://127.0.0.1:9124'
  Start-Process $exe '--remote-debugging-port=9222'
  Usar instalar 'space,elo,send'; Captura '5-instaladas'
  foreach ($n in 'Atomic Space', 'Atomic Elo', 'Atomic Send') { if (-not (Test-Path "$programas\$n.lnk")) { throw "Falta $n en el menú Inicio" } }
  if (Get-Process 'Atomic Space', 'Atomic Elo' -ErrorAction SilentlyContinue) { throw 'Instalar no tiene que abrir las apps' }
  Usar abrir send; Esperar 'Send se abre' 30 { Get-Process 'Atomic Send' -ErrorAction SilentlyContinue }

  # sale una versión de Send y una app que el Hub no conoce
  Copy-Item $suelto "$falsa\Atomic-Send-0.0.2.exe"; Copy-Item $suelto "$falsa\Atomic-Nueva-0.0.1.exe"
  Usar buscar 'Atomic Send' 'Atomic Nueva'; Captura '6-novedades'
  Usar abierta send
  Get-Process 'Atomic Send' | Stop-Process; Start-Sleep 1
  Usar instalar 'send,nueva'; Captura '7-actualizada'

  # el propio Hub: con el botón y al cerrar. El instalador vacía resources\: la marca desaparece cuando ha pasado
  Cerrar; Esperar 'se cierra' 30 { -not (Get-Process 'Atomic Hub' -ErrorAction SilentlyContinue) }
  Copy-Item $Instalador "$falsa\Atomic-Hub-Instalador-99.0.1.exe"
  Remove-Item $escritorio; Set-Content $marca x
  Start-Process $exe '--remote-debugging-port=9222'
  Usar hub ya
  Esperar 'el botón lo actualiza' 120 { -not (Test-Path $marca) }
  Esperar 'y se vuelve a abrir' 120 { -not (Instalando) -and (Ventana) }
  if (Test-Path $escritorio) { throw 'Vuelve a poner el icono quitado' }
  Start-Sleep 3; Cerrar; Start-Sleep 5
  Esperar 'cerrado' 120 { -not (Instalando) -and -not (Get-Process 'Atomic Hub' -ErrorAction SilentlyContinue) }
  Remove-Item "$datos\intentos.txt" -ErrorAction SilentlyContinue; Set-Content $marca x
  Start-Process $exe '--remote-debugging-port=9222'
  Usar hub; Captura '8-hub-nuevo'; Cerrar
  Esperar 'al cerrarlo se actualiza solo' 120 { -not (Test-Path $marca) }
  Esperar 'acaba' 120 { -not (Instalando) }; Start-Sleep 3
  if (Get-Process 'Atomic Hub' -ErrorAction SilentlyContinue) { throw 'Se ha vuelto a abrir sin pedirlo' }
} finally {
  Stop-Process $servidor -ErrorAction SilentlyContinue; $env:ATOMIC_HUB_GITHUB = ''
  if (Test-Path "$datos\registro.txt") { '--- registro'; Get-Content "$datos\registro.txt" }
}

Start-Process "$app\unins000.exe" '/VERYSILENT /SUPPRESSMSGBOXES' -Wait
Esperar 'se desinstala' 60 { -not (Test-Path $exe) }
Esperar 'no deja restos' 30 { -not (Test-Path $datos) -and -not (Test-Path $menu) }
foreach ($n in 'Atomic Space', 'Atomic Elo', 'Atomic Send') { if (-not (Test-Path "$env:LOCALAPPDATA\Programs\$n") -and -not (Test-Path "$env:LOCALAPPDATA\Programs\$($n.ToLower().Replace(' ', '-'))")) { throw "Quitar el Hub se ha llevado $n" } }
Write-Host 'TODO BIEN'
