import { CameraPresenceState } from './camera-state.mjs';
import { sortLibraryItems } from './library-order.mjs';
import { cameraStreams } from './camera-stream.mjs';

export function createCameraDetector(window, confidence) {
  const worker = new window.Worker('/vendor/camera/camera.worker.js');
  let pending,
    closed = false;
  const request = (message, transfer = []) =>
    new Promise((resolve, reject) => {
      if (closed) return reject(new Error('Camera detection was stopped.'));
      const timer = window.setTimeout(() => {
        pending = null;
        reject(new Error('Camera detection timed out.'));
      }, 30000);
      pending = { resolve, reject, timer };
      worker.postMessage(message, transfer);
    });
  const fail = () => {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pending.reject(new Error('Camera detection is unavailable. Run npm run setup:camera.'));
    pending = null;
  };
  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }) => {
    if (data.type === 'error') return fail();
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pending.resolve(data);
    pending = null;
  };
  return {
    ready: request({ type: 'init', confidence }),
    async detect(video) {
      const frame = await window.createImageBitmap(video);
      try {
        return (await request({ type: 'frame', frame }, [frame])).present;
      } finally {
        frame.close();
      }
    },
    close() {
      closed = true;
      fail();
      worker.terminate();
    },
  };
}

export class CameraPresence {
  constructor({ window, video, settings, detector = createCameraDetector, onStatus, onEvent }) {
    Object.assign(this, { window, video, settings, detector, onStatus });
    this.presence = new CameraPresenceState({
      arrivalSeconds: settings('cameraArrivalSeconds'),
      departureSeconds: settings('cameraDepartureSeconds'),
      onChange: (state) => onStatus(state),
      onEvent,
    });
  }

  stop(status = 'off') {
    const session = this.session;
    this.session = null;
    if (session) {
      this.window.clearTimeout(session.timer);
      session.lease?.release();
      session.detector?.close();
    }
    this.video.pause();
    this.video.srcObject = null;
    this.presence.unavailable();
    this.onStatus(status);
  }

  async start() {
    this.stop('starting');
    const session = {};
    this.session = session;
    const active = () => this.session === session;
    try {
      if (!this.window.navigator.mediaDevices?.getUserMedia)
        throw new Error('Camera access requires localhost or HTTPS and a supported browser.');
      session.detector = this.detector(this.window, this.settings('cameraConfidence'));
      await session.detector.ready;
      if (!active()) return;
      const deviceId = this.settings('cameraDevice');
      const lease = await cameraStreams(this.window).acquire(deviceId);
      if (!active()) {
        lease.release();
        return;
      }
      session.lease = lease;
      const stream = lease.stream;
      session.stream = stream;
      this.video.srcObject = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (active()) this.stop('unavailable');
      });
      await this.video.play();
      if (!active()) return;
      let lastTime = -1,
        lastFrame = this.window.performance.now();
      const poll = async () => {
        if (!active()) return;
        try {
          const track = stream.getVideoTracks()[0];
          const now = this.window.performance.now();
          if (track.readyState === 'ended') return this.stop('unavailable');
          if (track.muted || this.video.readyState < 2 || this.video.currentTime === lastTime) {
            if (now - lastFrame >= 2000) this.presence.unavailable();
          } else {
            lastTime = this.video.currentTime;
            lastFrame = now;
            const present = await session.detector.detect(this.video);
            if (!active()) return;
            this.presence.arrivalSeconds = this.settings('cameraArrivalSeconds');
            this.presence.departureSeconds = this.settings('cameraDepartureSeconds');
            this.presence.observe(present, this.window.performance.now());
          }
          session.timer = this.window.setTimeout(poll, 1000);
        } catch (error) {
          if (active()) this.stop(error.message || 'unavailable');
        }
      };
      poll();
    } catch (error) {
      if (active()) this.stop(error.name === 'NotAllowedError' ? 'denied' : error.message);
    }
  }
}

export function mountCameraPresence(document, window, { detector = createCameraDetector } = {}) {
  const el = (id) => document.getElementById(id);
  if (!el('cameraEnabled')) return;
  const messages = {
    off: 'Camera detection is off.',
    starting: 'Starting camera detection…',
    unknown: 'Camera presence is unknown. Waiting for a reliable image.',
    present: 'A person is visible.',
    absent: 'No person is visible.',
    unavailable: 'The camera is unavailable. Presence is unknown.',
    denied: 'Camera permission was denied. Allow access and try again.',
    paused: 'Camera detection is paused while the page is hidden or saving resources.',
  };
  let status = 'off';
  const render = () => {
    const message = messages[status] || status;
    el('cameraStatus').textContent = window.HlasI18n?.t(message) || message;
  };
  const controller = new CameraPresence({
    window,
    video: el('cameraPreview'),
    detector,
    settings: (key) => window.HlasSettings.get(key),
    onStatus(value) {
      if (value !== status)
        window.dispatchEvent(
          new window.CustomEvent('hlas:camera-presence-state', { detail: value }),
        );
      status = value;
      render();
    },
    onEvent(event) {
      const session = controller.session;
      window.dispatchEvent(
        new window.CustomEvent('hlas:camera-presence', {
          detail: { event, state: controller.presence.state },
        }),
      );
      if (!window.HlasReactions?.definition(event)?.enabled) return;
      window.HlasReactions?.run(event, {
        automatic: true,
        valid: () =>
          !!session &&
          controller.session === session &&
          controller.presence.state === (event === 'person-present' ? 'present' : 'absent'),
      });
    },
  });
  async function cameras() {
    try {
      const devices = await window.navigator.mediaDevices?.enumerateDevices();
      if (!devices) return;
      const select = el('cameraDevice');
      select.replaceChildren(
        new window.Option(window.HlasI18n?.t('Default camera') || 'Default camera', ''),
      );
      const cameras = devices
        .filter((item) => item.kind === 'videoinput')
        .map((device, index) => ({
          id: device.deviceId,
          label: device.label,
          name: device.label || `${window.HlasI18n?.t('Camera') || 'Camera'} ${index + 1}`,
        }));
      for (const camera of sortLibraryItems(cameras, document.documentElement.lang || 'en')) {
        const option = new window.Option(camera.name, camera.id);
        option.dataset.deviceLabel = camera.label;
        select.add(option);
      }
      window.HlasSettings.restoreSelect('cameraDevice');
    } catch {
      // Camera access will report permission and device errors when started.
    }
  }
  const sync = async () => {
    await cameras();
    const selected = window.HlasSettings.get('cameraDevice');
    if (!el('cameraEnabled').checked) controller.stop();
    else if (document.hidden || window.HlasResources?.active) controller.stop('paused');
    else await controller.start();
    await cameras();
    if (controller.session && selected !== window.HlasSettings.get('cameraDevice'))
      await controller.start();
  };
  for (const id of ['cameraEnabled', 'cameraDevice', 'cameraConfidence'])
    el(id).addEventListener('change', sync);
  el('cameraRetry').addEventListener('click', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('hlas:resource-state', sync);
  window.addEventListener('hlas:ui-language', () => {
    render();
    cameras();
  });
  window.navigator.mediaDevices?.addEventListener('devicechange', cameras);
  window.addEventListener('pagehide', () => controller.stop());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) sync();
  });
  window.addEventListener('hlas:ready', sync);
  render();
  cameras();
  return controller;
}

if (typeof window !== 'undefined') mountCameraPresence(document, window);
