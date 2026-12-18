"""Transport controls for the selected Windows media session."""

import os
from pathlib import Path
import re

from mika.windows_helper import WindowsHelperError, WindowsJsonHelper


MEDIA_ACTIONS = frozenset({"next", "pause", "play", "previous", "stop"})
MEDIA_ERRORS = {
    "missing": (409, "The selected Windows media session has ended. Select a player again."),
    "unsupported": (409, "The selected player does not support this command."),
    "rejected": (409, "The selected player did not accept the command."),
    "unavailable": (503, "Windows media sessions are unavailable."),
}


class MediaSessionError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class WindowsMedia:
    def __init__(self, root):
        self.helper = WindowsJsonHelper(Path(root) / "scripts/windows_media.ps1")

    def list(self):
        return self._request({"action": "list"})

    def control(self, request):
        if (
            set(request) != {"action", "id"}
            or not isinstance(request["id"], str)
            or not re.fullmatch(r"[a-f0-9]{32}", request["id"])
            or not isinstance(request["action"], str)
            or request["action"] not in MEDIA_ACTIONS
        ):
            raise MediaSessionError(400, "Invalid Windows media command.")
        return self._request(request)

    def _request(self, request):
        if os.name != "nt":
            raise MediaSessionError(503, "Windows media sessions require Windows.")
        try:
            result = self.helper.request(request)
        except WindowsHelperError as error:
            raise MediaSessionError(*MEDIA_ERRORS["unavailable"]) from error
        if "error" in result:
            raise MediaSessionError(*MEDIA_ERRORS.get(result["error"], MEDIA_ERRORS["unavailable"]))
        return result

    def close(self):
        self.helper.close()
