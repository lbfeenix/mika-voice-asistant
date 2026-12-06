"""Helpers for ending local HTTP requests that the application declines."""


def discard_small_request_body(handler):
    """Consume short rejected uploads before closing the TCP connection."""
    try:
        size = int(handler.headers.get("Content-Length", "0"))
    except ValueError:
        return
    if not 0 < size <= 32_000:
        return

    timeout = handler.connection.gettimeout()
    handler.connection.settimeout(1)
    try:
        handler.rfile.read(size)
    except (TimeoutError, ConnectionError):
        handler.close_connection = True
    finally:
        handler.connection.settimeout(timeout)
