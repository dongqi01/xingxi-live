# Switch the Windows default playback device (all roles), used to make the PC silent overnight while
# 直播伴侣 (system-sound capture follows the default device, deviceId "DefaultID") keeps capturing.
#   set-default-output.ps1 -List                     list active playback devices
#   set-default-output.ps1 -Name "Realtek Digital"   switch to the first active device whose name contains this
param([string]$Name, [switch]$List)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
[Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  int GetMixFormat(); int GetDeviceFormat(); int ResetDeviceFormat(); int SetDeviceFormat(); int GetProcessingPeriod();
  int SetProcessingPeriod(); int GetShareMode(); int SetShareMode(); int GetPropertyValue(); int SetPropertyValue();
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  int SetEndpointVisibility();
}
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient {}
public static class AudioDefault {
  public static void Set(string id) { var p = (IPolicyConfig)new PolicyConfigClient(); for (int r = 0; r < 3; r++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(id, r)); }
}
"@
$base = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render'
$devices = Get-ChildItem $base | ForEach-Object {
  $props = Get-ItemProperty "$($_.PSPath)\Properties" -ErrorAction SilentlyContinue
  [pscustomobject]@{ Id = "{0.0.0.00000000}.$($_.PSChildName)"; Name = "$($props.'{a45c254e-df1c-4efd-8020-67d146a850e0},2') ($($props.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6'))"; State = (Get-ItemProperty $_.PSPath).DeviceState }
} | Where-Object { $_.State -eq 1 }
if ($List -or -not $Name) { $devices | Format-Table Name, Id -AutoSize; return }
$target = $devices | Where-Object { $_.Name -like "*$Name*" } | Select-Object -First 1
if (-not $target) { throw "没有找到启用中的播放设备：$Name" }
[AudioDefault]::Set($target.Id)
"已切到：$($target.Name)"
