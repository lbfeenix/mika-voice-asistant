"""Zoom, motor position, and tracking mode for the wired EMEET PIXY."""

from pathlib import Path

from mika.windows_helper import WindowsHelperError, WindowsJsonHelper


class PixyControlError(RuntimeError):
    pass


class WindowsPixy:
    def __init__(self, root):
        self.helper = WindowsJsonHelper(Path(root) / "scripts/windows_pixy.ps1")

    def status(self, mode=False):
        return {**self._request({"mode": mode}), "motorControl": True}

    def control(self, command):
        if not isinstance(command, dict):
            raise ValueError("Invalid EMEET PIXY command.")
        if command.keys() == {"zoom"}:
            value = command["zoom"]
            if type(value) is int and 100 <= value <= 150:
                return self._request(command)
        if command.keys() == {"tracking"} and type(command["tracking"]) is bool:
            return self._request(command)
        if command.keys() == {"pan", "tilt"}:
            pan, tilt = command["pan"], command["tilt"]
            if type(pan) is int and type(tilt) is int and -150 <= pan <= 150 and -90 <= tilt <= 90:
                return self._request(command)
        raise ValueError("Invalid EMEET PIXY command.")

    def _request(self, command):
        try:
            result = self.helper.request(command)
        except WindowsHelperError as error:
            raise PixyControlError("EMEET PIXY controls are unavailable.") from error
        if "error" in result:
            raise PixyControlError(result["error"])
        return result

    def close(self):
        self.helper.close()
