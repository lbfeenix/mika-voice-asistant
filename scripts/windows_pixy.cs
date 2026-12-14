using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Threading;
using Microsoft.Win32.SafeHandles;

public static class WindowsPixy
{
    private const string DeviceId = "vid_328f&pid_00c0";
    private const int Manual = 2;
    private const int Pan = 0;
    private const int Tilt = 1;
    private const int Zoom = 3;
    private static readonly byte[] TrackingQuery = { 0x09, 0x01, 0x01, 0x01 };
    private static object capture;

    [ComImport, Guid("29840822-5B84-11D0-BD3B-00A0C911CE86")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICreateDevEnum
    {
        [PreserveSig] int CreateClassEnumerator(ref Guid category, out IEnumMoniker monikers, int flags);
    }

    [ComImport, Guid("C6E13370-30AC-11D0-A18C-00A0C9118956")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAMCameraControl
    {
        [PreserveSig] int GetRange(int property, out int minimum, out int maximum,
            out int step, out int defaultValue, out int flags);
        [PreserveSig] int Set(int property, int value, int flags);
        [PreserveSig] int Get(int property, out int value, out int flags);
    }

    private static IAMCameraControl Controls()
    {
        if (capture != null) return (IAMCameraControl)capture;
        var type = Type.GetTypeFromCLSID(new Guid("62BE5D10-60EB-11D0-BD3B-00A0C911CE86"));
        var devices = (ICreateDevEnum)Activator.CreateInstance(type);
        IEnumMoniker enumerator = null;
        try
        {
            var video = new Guid("860BB310-5D01-11D0-BD3B-00A0C911CE86");
            if (devices.CreateClassEnumerator(ref video, out enumerator, 0) != 0)
                throw new IOException("No Windows video capture devices are available.");
            var moniker = new IMoniker[1];
            while (enumerator.Next(1, moniker, IntPtr.Zero) == 0)
            {
                try
                {
                    string path;
                    moniker[0].GetDisplayName(null, null, out path);
                    if (path.IndexOf(DeviceId, StringComparison.OrdinalIgnoreCase) < 0) continue;
                    if (capture != null)
                        throw new IOException("Connect only one EMEET PIXY to use camera controls.");
                    var filter = new Guid("56A86895-0AD4-11CE-B03A-0020AF0BA770");
                    moniker[0].BindToObject(null, null, ref filter, out capture);
                }
                finally { Marshal.ReleaseComObject(moniker[0]); }
            }
            var controls = capture as IAMCameraControl;
            if (controls == null) throw new IOException("EMEET PIXY controls are unavailable.");
            return controls;
        }
        finally
        {
            if (enumerator != null) Marshal.ReleaseComObject(enumerator);
            Marshal.ReleaseComObject(devices);
        }
    }

    public static void Reset()
    {
        if (capture != null) Marshal.ReleaseComObject(capture);
        capture = null;
    }

    public sealed class Position
    {
        public int pan { get; set; }
        public int tilt { get; set; }
        public int zoom { get; set; }
        public int minimum { get; set; }
        public int maximum { get; set; }
        public int step { get; set; }
    }

    private static void ValidateAngle(IAMCameraControl controls, int axis, int angle)
    {
        int minimum, maximum, step, defaultValue, flags;
        Marshal.ThrowExceptionForHR(controls.GetRange(axis, out minimum, out maximum,
            out step, out defaultValue, out flags));
        if (angle < minimum || angle > maximum || ((angle - minimum) % Math.Max(1, step)) != 0)
            throw new ArgumentOutOfRangeException("angle", "The requested motor angle is outside the camera range.");
    }

    public static Position Read(int? zoom, int? requestedPan, int? requestedTilt)
    {
        try
        {
            var controls = Controls();
            int minimum, maximum, step, defaultValue, flags;
            Marshal.ThrowExceptionForHR(controls.GetRange(Zoom, out minimum, out maximum,
                out step, out defaultValue, out flags));
            if (zoom.HasValue)
            {
                if (zoom.Value < minimum || zoom.Value > maximum)
                    throw new ArgumentOutOfRangeException("zoom");
                Marshal.ThrowExceptionForHR(controls.Set(Zoom, zoom.Value, Manual));
            }
            int pan, tilt, currentZoom;
            Marshal.ThrowExceptionForHR(controls.Get(Pan, out pan, out flags));
            Marshal.ThrowExceptionForHR(controls.Get(Tilt, out tilt, out flags));
            if (requestedPan.HasValue && requestedTilt.HasValue)
            {
                ValidateAngle(controls, Pan, requestedPan.Value);
                ValidateAngle(controls, Tilt, requestedTilt.Value);
                if (requestedPan.Value != pan)
                    Marshal.ThrowExceptionForHR(controls.Set(Pan, requestedPan.Value, Manual));
                if (requestedTilt.Value != tilt)
                    Marshal.ThrowExceptionForHR(controls.Set(Tilt, requestedTilt.Value, Manual));
                Marshal.ThrowExceptionForHR(controls.Get(Pan, out pan, out flags));
                Marshal.ThrowExceptionForHR(controls.Get(Tilt, out tilt, out flags));
            }
            Marshal.ThrowExceptionForHR(controls.Get(Zoom, out currentZoom, out flags));
            return new Position { pan = pan, tilt = tilt, zoom = currentZoom,
                minimum = minimum, maximum = maximum, step = Math.Max(1, step) };
        }
        finally { Reset(); }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct HidCaps
    {
        public ushort Usage, UsagePage, InputLength, OutputLength, FeatureLength;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 27)]
        public ushort[] ReservedAndCounts;
    }

    [DllImport("hid.dll")] private static extern void HidD_GetHidGuid(out Guid guid);
    [DllImport("hid.dll")] private static extern bool HidD_GetPreparsedData(SafeFileHandle device, out IntPtr data);
    [DllImport("hid.dll")] private static extern bool HidD_FreePreparsedData(IntPtr data);
    [DllImport("hid.dll")] private static extern int HidP_GetCaps(IntPtr data, out HidCaps caps);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    private static extern int CM_Get_Device_Interface_List_SizeW(out int length, ref Guid guid, string id, int flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    private static extern int CM_Get_Device_Interface_ListW(ref Guid guid, string id, [Out] char[] paths, int length, int flags);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string path, uint access, int share,
        IntPtr security, int disposition, int flags, IntPtr template);

    private static SafeFileHandle OpenHid()
    {
        Guid guid;
        HidD_GetHidGuid(out guid);
        int length;
        if (CM_Get_Device_Interface_List_SizeW(out length, ref guid, null, 0) != 0)
            throw new IOException("Could not enumerate USB HID devices.");
        var names = new char[length];
        if (CM_Get_Device_Interface_ListW(ref guid, null, names, length, 0) != 0)
            throw new IOException("Could not read the USB HID device list.");
        string selected = null;
        foreach (var path in new string(names).Split('\0'))
        {
            if (path.IndexOf(DeviceId + "&mi_04", StringComparison.OrdinalIgnoreCase) < 0) continue;
            if (selected != null)
                throw new IOException("Connect only one EMEET PIXY to use tracking controls.");
            selected = path;
        }
        if (selected == null) throw new IOException("EMEET PIXY tracking controls are unavailable.");
        // A shared overlapped handle permits bounded reads without excluding EMEET Studio.
        var device = CreateFile(selected, 0xc0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero);
        if (device.IsInvalid)
        {
            var error = Marshal.GetLastWin32Error();
            device.Dispose();
            throw new Win32Exception(error);
        }
        return device;
    }

    public static string Tracking(bool? enabled)
    {
        if (enabled.HasValue)
        {
            ExchangeTracking(enabled);
            // Start the read on a new handle so queued reports from the commit cannot be mistaken
            // for the result of the query.
            Thread.Sleep(150);
        }
        return ExchangeTracking(null);
    }

    private static string ExchangeTracking(bool? enabled)
    {
        using (var device = OpenHid())
        {
            IntPtr data;
            if (!HidD_GetPreparsedData(device, out data))
                throw new IOException("Could not read the EMEET PIXY HID descriptor.");
            HidCaps caps;
            try
            {
                if (HidP_GetCaps(data, out caps) != 0x110000 || caps.OutputLength < 9 || caps.InputLength < 9)
                    throw new IOException("Unsupported EMEET PIXY HID report format.");
            }
            finally { HidD_FreePreparsedData(data); }

            using (var stream = new FileStream(device, FileAccess.ReadWrite, 1, true))
            {
                if (enabled.HasValue)
                {
                    var mode = (byte)(enabled.Value ? 1 : 0);
                    WriteReport(stream, caps.OutputLength, new byte[] { 9, 1, 1, 0, 0, 1, 0, 1, mode });
                    Thread.Sleep(200);
                    WriteReport(stream, caps.OutputLength, TrackingQuery);
                    return null;
                }
                WriteReport(stream, caps.OutputLength, TrackingQuery);
                var response = new byte[caps.InputLength];
                var read = stream.ReadAsync(response, 0, response.Length);
                if (!read.Wait(700) || read.Result < 9 || response[0] != 9 || response[1] != 1)
                    throw new IOException("EMEET PIXY did not report its tracking state.");
                if (response[8] == 1) return "tracking";
                if (response[8] == 0) return "manual";
                if (response[8] == 2) return "privacy";
                throw new IOException("EMEET PIXY reported an unknown tracking state.");
            }
        }
    }

    private static void WriteReport(FileStream stream, int length, byte[] payload)
    {
        var report = new byte[length];
        Array.Copy(payload, report, payload.Length);
        stream.Write(report, 0, report.Length);
        stream.Flush();
    }
}
