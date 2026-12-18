"""Whisper loading shared by the legacy runtime and the isolated STT worker."""

from pathlib import Path

LOCAL_MODELS = {
    "large-v3": "Systran/faster-whisper-large-v3",
    "turbo": "mobiuslabsgmbh/faster-whisper-large-v3-turbo",
}


def model_path(model_name, cached_only):
    from faster_whisper.utils import download_model

    try:
        path = download_model(model_name, local_files_only=True)
    except Exception:
        path = None
    if path is None or not (Path(path) / "model.bin").is_file():
        if cached_only:
            return None
        path = download_model(model_name)
    return path


def create_model(path, device):
    from faster_whisper import WhisperModel

    return WhisperModel(
        path,
        device=device,
        compute_type="int8_float16" if device == "cuda" else "int8",
        cpu_threads=4,
        num_workers=1,
    )
