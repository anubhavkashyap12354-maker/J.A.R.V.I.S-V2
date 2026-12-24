param([switch]$Installed)
$ErrorActionPreference='Stop'
$exe=(Resolve-Path 'src-tauri/target/release/jarvis-v2.exe').Path
if ($Installed) {
 $installedPath=(Resolve-Path "$env:LOCALAPPDATA\J.A.R.V.I.S. V2\jarvis-v2.exe").Path
 if ((Get-FileHash $exe).Hash -ne (Get-FileHash $installedPath).Hash) {throw 'Unexpected installed binary'}
 $exe=$installedPath
}
if(Get-Process jarvis-v2 -ErrorAction SilentlyContinue){throw 'Close Mission Control first'}
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start()
$port=$listener.LocalEndpoint.Port
$listener.Stop()
function Get-OwnedBackend {
 Get-CimInstance Win32_Process -Filter "ParentProcessId=$($app.Id) AND Name='jarvis-node.exe'"
}
function Measure-AppTree {
 $all=Get-CimInstance Win32_Process -Property ParentProcessId,ProcessId,WorkingSetSize,PrivatePageCount,Name
 $ids=@($app.Id)
 for($i=0;$i -lt 5;$i++){$ids+=@($all | Where-Object {($_.ParentProcessId -in $ids) -and ($_.ProcessId -notin $ids)} | Select-Object -ExpandProperty ProcessId)}
 $tree=$all|Where-Object {$_.ProcessId -in $ids}
 $total=($tree|Measure-Object WorkingSetSize -Sum).Sum
 $privateBytes=($tree|Measure-Object PrivatePageCount -Sum).Sum
 Write-Output "Process tree WS $total private bytes $privateBytes count $($ids.Count)"
}
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$port --remote-debugging-address=127.0.0.1"
$env:WEBVIEW2_USER_DATA_FOLDER=(Join-Path $PWD ".cache\native-$port")
$app=Start-Process $exe -PassThru
try{
 $qa=Start-Process (Get-Command node).Source -ArgumentList "scripts/check-desktop.mjs $port" -WindowStyle Hidden -PassThru -RedirectStandardOutput .cache/native.out -RedirectStandardError .cache/native.err
 $idle=$false;$crashed=$false;$shown=$false
 for($i=0;$i -lt 480 -and !$qa.HasExited;$i++){
 if(!$idle -and (Test-Path ".cache/$port-idle")){
 $idle=$true;Write-Output 'Idle';Measure-AppTree
 $child=Get-OwnedBackend
 if(@($child).Count -ne 1){throw 'Expected one sidecar'}
 Get-NetTCPConnection -OwningProcess $child.ProcessId -State Listen|Select-Object LocalAddress,LocalPort
 Start-Sleep -Milliseconds 2800
 Write-Output 'Active';Measure-AppTree
 }
 if(!$crashed -and (Test-Path ".cache/$port-crash")){
 $crashed=$true
 $child=Get-OwnedBackend
 Stop-Process -Id $child.ProcessId
 }
 if(!$shown -and (Test-Path ".cache/$port-hidden")){
 $app.Refresh()
 if($app.MainWindowHandle -ne 0){throw 'Window still visible'}
 $second=Start-Process $exe -PassThru
 if(!$second.WaitForExit(8000)){throw 'Duplicate instance'}
 Start-Sleep -Milliseconds 800
 $app.Refresh()
 if(!$app.MainWindowHandle -or @(Get-OwnedBackend).Count -ne 1){throw 'Restore failed'}
 $shown=$true
 Set-Content ".cache/$port-shown" 'ok'
 }
 Start-Sleep -Milliseconds 200
 }
 Get-Content .cache/native.out,.cache/native.err
 if(!$qa.HasExited -or $qa.ExitCode -ne 0 -or !$shown){throw 'Native verification failed'}
 $child=Get-OwnedBackend
 if(!$app.CloseMainWindow() -or !$app.WaitForExit(9000)){throw 'Window close failed'}
 if(Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue){throw 'Orphan after close'}
 Write-Output 'Graceful close passed'
 $app=Start-Process $exe -PassThru
 Start-Sleep 5
 $child=Get-OwnedBackend
 if(!$child){throw 'No backend'}
 $app.Kill();$app.WaitForExit()
 Start-Sleep 2
 if(Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue){throw 'Orphan after forced host exit'}
 Write-Output 'Forced exit containment passed'
}finally{
 if(!$app.HasExited){$app.Kill()}
 if($qa -and !$qa.HasExited){$qa.Kill()}
}
