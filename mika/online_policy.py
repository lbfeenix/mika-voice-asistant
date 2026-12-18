"""Local authorization of online AI and personal data processing."""

from ipaddress import ip_address
from urllib.parse import urlsplit

ONLINE_DISABLED = (
    "Online services require adult confirmation in Help → Privacy and online services."
)


def online_allowed(values):
    return values.get("onlineAccess") == "adult" and values.get("profileAgeGroup", "auto") in (
        "auto",
        "18plus",
    )


def background_allowed(values, provider):
    if provider == "chatgpt":
        return online_allowed(values) and values.get("chatgptBackgroundConsent") is True
    if values.get("ollamaModel", "").startswith("cloud://"):
        return online_allowed(values)
    return True


def local_network_url(url):
    host = urlsplit(url).hostname or ""
    if host == "localhost" or host.endswith(".local"):
        return True
    try:
        address = ip_address(host)
    except ValueError:
        return False
    return address.is_private or address.is_loopback or address.is_link_local
