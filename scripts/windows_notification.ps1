$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
$appId = 'Mika.LocalAssistant'

# Register a desktop shortcut with an explicit AppUserModelID for native toasts.
$shortcutSource = @'
using System;
using System.Runtime.InteropServices;
public static class MikaNotificationShortcut {
    [StructLayout(LayoutKind.Sequential, Pack=4)]
    public struct PropertyKey { public Guid Format; public uint Id; }
    [StructLayout(LayoutKind.Explicit, Size=24)]
    public struct PropVariant {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Value;
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPropertyStore {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHGetPropertyStoreFromParsingName(string path, IntPtr context, uint flags, ref Guid iid, out IPropertyStore store);
    public static void SetId(string path, string id) {
        var iid = typeof(IPropertyStore).GUID;
        IPropertyStore store;
        SHGetPropertyStoreFromParsingName(path, IntPtr.Zero, 2, ref iid, out store);
        var key = new PropertyKey { Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };
        var value = new PropVariant { Type = 31, Value = Marshal.StringToCoTaskMemUni(id) };
        try { store.SetValue(ref key, ref value); store.Commit(); }
        finally { Marshal.FreeCoTaskMem(value.Value); Marshal.ReleaseComObject(store); }
    }
}
'@
$programs = [Environment]::GetFolderPath('Programs')
$shortcutPath = Join-Path $programs 'Mika Local Assistant.lnk'
if (-not (Test-Path -LiteralPath $shortcutPath)) {
    Add-Type -TypeDefinition $shortcutSource
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = Join-Path $env:SystemRoot 'explorer.exe'
    $shortcut.Arguments = $payload.url
    $shortcut.Description = 'Mika local assistant'
    $shortcut.Save()
    [MikaNotificationShortcut]::SetId($shortcutPath, $appId)
}

[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null
$xml = [Windows.Data.Xml.Dom.XmlDocument]::new()
$xml.LoadXml('<toast activationType="protocol"><visual><binding template="ToastGeneric"><text>Mika</text><text /></binding></visual><audio silent="true" /></toast>')
$xml.DocumentElement.SetAttribute('launch', [string]$payload.url)
$xml.GetElementsByTagName('text').Item(1).InnerText = [string]$payload.text
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
$toast.Tag = ([string]$payload.id).Substring(0, [Math]::Min(16, ([string]$payload.id).Length))
$toast.Group = 'reminders'
$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)
if ([int]$notifier.Setting -ne 0) { throw 'Windows notifications are disabled for Mika.' }
$notifier.Show($toast)
