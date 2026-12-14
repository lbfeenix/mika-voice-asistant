// Reference-counted access keeps photo capture and presence on the same camera stream.
export class CameraStreams {
  constructor(window) {
    this.window = window;
    this.entries = new Map();
  }

  async acquire(deviceId = '') {
    let entry = this.entries.get(deviceId);
    if (!entry) {
      entry = { users: 0 };
      this.entries.set(deviceId, entry);
      entry.ready = Promise.resolve().then(async () => {
        const media = this.window.navigator.mediaDevices;
        if (!media?.getUserMedia)
          throw new Error('Camera access requires localhost or HTTPS and a supported browser.');
        const stream = await media.getUserMedia({
          audio: false,
          video: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
        });
        this.notify(stream, true);
        for (const track of stream.getTracks()) {
          track.addEventListener?.('ended', () => this.notify(stream, false), { once: true });
        }
        return stream;
      });
    }
    entry.users++;
    let stream;
    try {
      stream = await entry.ready;
    } catch (error) {
      entry.users--;
      if (this.entries.get(deviceId) === entry) this.entries.delete(deviceId);
      throw error;
    }
    let released = false;
    return {
      stream,
      release: () => {
        if (released) return;
        released = true;
        if (--entry.users === 0) {
          stream.getTracks().forEach((track) => track.stop());
          if (this.entries.get(deviceId) === entry) this.entries.delete(deviceId);
          this.notify(stream, false);
        }
      },
    };
  }

  notify(stream, active) {
    this.window.dispatchEvent?.(
      new this.window.CustomEvent('hlas:camera-stream', { detail: { stream, active } }),
    );
  }
}

const instances = new WeakMap();
export function cameraStreams(window) {
  if (!instances.has(window)) instances.set(window, new CameraStreams(window));
  return instances.get(window);
}
