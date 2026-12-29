import {
  CAMERA_HEAD_HOLD_MS,
  CameraPresenceState,
  PIXY_IMAGE_PLANE_WIDTH,
} from './camera-state.mjs';
import { sortLibraryItems } from './library-order.mjs';
import { cameraStreams } from './camera-stream.mjs';
import { isPhysicalPixyVideo, isPixyVideo, mountPixyCamera } from './camera-pixy.mjs';

const unavailableMessage = 'Camera detection is unavailable. Run npm run setup:camera.';

function createCameraWorker(window, options, resultKey) {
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
      try {
        worker.postMessage(message, transfer);
      } catch (error) {
        window.clearTimeout(timer);
        pending = null;
        reject(error);
      }
    });
  const fail = () => {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pending.reject(new Error(unavailableMessage));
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
    ready: request({ type: 'init', ...options }).then((response) => {
      if (options.mode === 'face' && response.mode !== 'face') throw new Error(unavailableMessage);
    }),
    async detect(video, options) {
      const frame = await window.createImageBitmap(video);
      try {
        const result = await request({ type: 'frame', frame, ...options }, [frame]);
        return resultKey ? result[resultKey] : result;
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

export function createCameraDetector(window, confidence) {
  return createCameraWorker(window, { confidence }, 'present');
}

function createFaceDetector(window) {
  return createCameraWorker(window, { mode: 'face' });
}

class CameraCapture {
  constructor({ window, video, settings, detector, onStatus, onStream, interval, staleAfter }) {
    Object.assign(this, {
      window,
      video,
      settings,
      detector,
      onStatus,
      onStream,
      interval,
      staleAfter,
    });
  }

  stop(status = 'off') {
    const session = this.session;
    this.session = null;
    if (session) {
      this.window.clearTimeout(session.timer);
      session.track?.removeEventListener?.('ended', session.onEnded);
      session.lease?.release();
      session.detector?.close();
    }
    if (this.video.srcObject) this.video.pause();
    this.video.srcObject = null;
    this.onStream?.(null);
    this.unavailable();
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
      this.video.srcObject = stream;
      this.onStream?.(stream);
      const track = stream.getVideoTracks()[0];
      session.track = track;
      session.onEnded = () => {
        if (active()) this.stop('unavailable');
      };
      track.addEventListener('ended', session.onEnded);
      await this.video.play();
      if (!active()) return;
      let lastTime = -1,
        lastFrame = this.window.performance.now();
      const poll = async () => {
        if (!active()) return;
        try {
          const now = this.window.performance.now();
          if (track.readyState === 'ended') return this.stop('unavailable');
          if (track.muted || this.video.readyState < 2 || this.video.currentTime === lastTime) {
            if (now - lastFrame >= this.staleAfter) this.unavailable();
          } else {
            lastTime = this.video.currentTime;
            lastFrame = now;
            const result = await this.detect(session);
            if (!active()) return;
            this.observe(result, this.window.performance.now());
          }
          if (active()) session.timer = this.window.setTimeout(poll, this.interval);
        } catch (error) {
          if (active()) this.stop(error.message || 'unavailable');
        }
      };
      poll();
    } catch (error) {
      if (active()) this.stop(error.name === 'NotAllowedError' ? 'denied' : error.message);
    }
  }

  detect(session) {
    return session.detector.detect(this.video);
  }
}

export class CameraPresence extends CameraCapture {
  constructor({ settings, detector = createCameraDetector, onStatus, onEvent, ...options }) {
    super({ ...options, settings, detector, onStatus, interval: 1000, staleAfter: 2000 });
    this.presence = new CameraPresenceState({
      arrivalSeconds: settings('cameraArrivalSeconds'),
      departureSeconds: settings('cameraDepartureSeconds'),
      onChange: onStatus,
      onEvent,
    });
  }

  unavailable() {
    this.presence.unavailable();
  }

  observe(present, now) {
    this.presence.arrivalSeconds = this.settings('cameraArrivalSeconds');
    this.presence.departureSeconds = this.settings('cameraDepartureSeconds');
    this.presence.observe(present, now);
  }
}

class CameraHeadTracking extends CameraCapture {
  constructor({ onOffset, onMotion, onMotorFace, onFaceBox, useMotion, ...options }) {
    super({ ...options, interval: 65, staleAfter: CAMERA_HEAD_HOLD_MS });
    Object.assign(this, { onOffset, onMotion, onMotorFace, onFaceBox, useMotion });
  }

  resetCenter() {
    if (!this.session) return;
    this.session.centerRevision = (this.session.centerRevision ?? 0) + 1;
    this.session.resetMotion = true;
    this.session.neutral = null;
    this.onMotion(null);
    this.onMotorFace(null);
    this.onOffset(null);
  }

  async detect(session) {
    const revision = session.centerRevision;
    const pixy = this.useMotion() && isPixyVideo(session.track.label);
    const motorFace = pixy && isPhysicalPixyVideo(session.track.label);
    const motion = pixy && !motorFace;
    const frameAt = this.window.performance.now();
    const result = await session.detector.detect(this.video, {
      motion,
      resetMotion: session.resetMotion,
    });
    if (revision !== session.centerRevision) return null;
    session.resetMotion = false;
    return { ...result, trackMotion: motion, motorFace, frameAt };
  }

  unavailable(now = this.window.performance.now(), motorSample = null) {
    this.onFaceBox(null);
    this.onMotorFace(motorSample);
    const lastFaceAt = this.session?.lastFaceAt;
    if (lastFaceAt !== undefined && now - lastFaceAt < CAMERA_HEAD_HOLD_MS) return;
    this.onOffset(null);
    this.onMotion(null);
    if (this.session) this.onStatus('waiting');
  }

  observe(result, now) {
    const faceX = result?.faceX;
    if (!Number.isFinite(faceX) || faceX < 0 || faceX > 1) {
      const emptyFrame = result?.motorFace && result.faceCount === 0;
      return this.unavailable(now, emptyFrame ? { missing: true, at: result.frameAt } : null);
    }
    const box = result.faceBox;
    this.onFaceBox(box);
    // Measure both axes in units of image width.
    const heightToWidth = this.video.videoWidth
      ? this.video.videoHeight / this.video.videoWidth
      : 0;
    const frameY = box ? 0.5 - Math.max(0, Math.min(1, box.y + box.height / 2)) : 0;
    const faceY = box ? -frameY * heightToWidth : null;
    const neutral = (this.session.neutral ??= { x: faceX, y: faceY });
    neutral.y ??= faceY;
    this.session.lastFaceAt = now;
    // Increasing image coordinates point left and down from the viewer's perspective.
    this.onOffset({ x: neutral.x - faceX, y: faceY === null ? 0 : neutral.y - faceY });
    if (result.trackMotion || result.motorFace) {
      const zoom = result.motorFace ? this.settings('cameraPixyZoom') || 100 : 100;
      const ray = (position) => Math.atan((position * PIXY_IMAGE_PLANE_WIDTH * 100) / zoom);
      if (result.motorFace) {
        this.onMotorFace({
          faceYaw: ray(0.5 - faceX),
          facePitch: ray(frameY * heightToWidth),
          at: result.frameAt,
        });
      } else {
        this.onMotion({
          ...result.motion,
          faceYaw: ray(neutral.x - 0.5) - ray(faceX - 0.5),
          facePitch: faceY === null ? 0 : ray(neutral.y) - ray(faceY),
        });
      }
    }
    this.onStatus('tracking');
  }
}

export function mountCameraPresence(
  document,
  window,
  { detector = createCameraDetector, faceDetector = createFaceDetector } = {},
) {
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
  const headToggle = el('cameraHeadTracking');
  const pixyToggle = el('cameraPixyTracking');
  const pixyStreams = new Set();
  let pixyFinding = false;
  const pixyRequested = () => (pixyToggle.checked || pixyFinding) && pixyStreams.size > 0;
  const headStatus = el('cameraHeadStatus');
  const headMessages = {
    starting: 'Starting head tracking…',
    waiting: 'Head tracking is waiting for one visible face.',
    tracking: 'Head tracking is active.',
    unavailable: 'The camera is unavailable.',
    denied: messages.denied,
    paused: 'Head tracking is paused while the page is hidden or saving resources.',
  };
  let headState = 'off';
  const renderHead = () => {
    headStatus.hidden = headState === 'off';
    const message = headMessages[headState] || headState;
    headStatus.textContent = headState === 'off' ? '' : window.HlasI18n?.t(message) || message;
  };
  const preview = el('cameraPreview');
  const controller = new CameraPresence({
    window,
    video: preview,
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
      if (window.HlasQuest?.active) {
        window.HlasQuest.reaction('camera', window.HlasReactions.definition(event));
        return;
      }
      window.HlasReactions?.run(event, {
        automatic: true,
        valid: () =>
          !!session &&
          controller.session === session &&
          controller.presence.state === (event === 'person-present' ? 'present' : 'absent'),
      });
    },
  });
  const headVideo = el('cameraHeadPreview');
  const faceFrame = el('cameraFaceFrame');
  const faceOffsetReading = el('cameraFaceOffset');
  const facePercentFormat = () =>
    new Intl.NumberFormat(document.documentElement.lang || 'en', {
      style: 'percent',
      maximumFractionDigits: 1,
      signDisplay: 'exceptZero',
    });
  let facePercent = facePercentFormat();
  function showFaceOffset(box) {
    const axis = (start, size) => 0.5 - Math.max(0, Math.min(1, start + size / 2));
    const value = box
      ? `X ${facePercent.format(axis(box.x, box.width))} · Y ${facePercent.format(axis(box.y, box.height))}`
      : '—';
    if (faceOffsetReading.textContent !== value) faceOffsetReading.textContent = value;
  }
  const headTracking = new CameraHeadTracking({
    window,
    video: headVideo,
    detector: faceDetector,
    settings: (key) => window.HlasSettings.get(key),
    useMotion: pixyRequested,
    onStream(stream) {
      preview.hidden = Boolean(stream);
      headVideo.hidden = !stream;
    },
    onFaceBox(box) {
      faceFrame.hidden = !box;
      showFaceOffset(box);
      if (!box) return;
      const { x, y, width, height } = box;
      Object.assign(faceFrame.style, {
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: `${width * 100}%`,
        height: `${height * 100}%`,
      });
    },
    onStatus(value) {
      if (headState === value) return;
      headState = value;
      renderHead();
    },
    onOffset(offset) {
      window.dispatchEvent(new window.CustomEvent('hlas:camera-head-offset', { detail: offset }));
    },
    onMotion(motion) {
      window.dispatchEvent(new window.CustomEvent('hlas:camera-image-motion', { detail: motion }));
    },
    onMotorFace(face) {
      window.dispatchEvent(new window.CustomEvent('hlas:camera-pixy-face', { detail: face }));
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
  let pageActive = true;
  const sync = async () => {
    await cameras();
    if (!pageActive) return;
    const selected = window.HlasSettings.get('cameraDevice');
    if (!el('cameraEnabled').checked) controller.stop();
    else if (document.hidden || window.HlasResources?.active) controller.stop('paused');
    else await controller.start();
    await cameras();
    if (controller.session && selected !== window.HlasSettings.get('cameraDevice'))
      await controller.start();
  };
  const syncHead = async () => {
    if (!pageActive) return;
    if (!headToggle.checked && !pixyRequested()) {
      if (headState !== 'off') headTracking.stop();
    } else if (document.hidden || window.HlasResources?.active) {
      if (headState !== 'paused') headTracking.stop('paused');
    } else {
      const selected = window.HlasSettings.get('cameraDevice');
      const started = headTracking.start();
      const session = headTracking.session;
      await started;
      if (headTracking.session !== session) return;
      await cameras();
      if (headTracking.session === session && selected !== window.HlasSettings.get('cameraDevice'))
        await headTracking.start();
    }
  };
  headToggle.addEventListener('change', syncHead);
  const syncPixyHead = () => {
    if (headToggle.checked && headTracking.session) headTracking.resetCenter();
    else syncHead();
  };
  pixyToggle.addEventListener('change', syncPixyHead);
  window.addEventListener('hlas:camera-pixy-find', ({ detail }) => {
    pixyFinding = detail;
    syncHead();
  });
  if (/^Win/i.test(window.navigator.platform)) {
    window.addEventListener('hlas:camera-stream', ({ detail: { stream, active } }) => {
      if (!isPixyVideo(stream.getVideoTracks()[0]?.label)) return;
      const before = pixyRequested();
      if (active) pixyStreams.add(stream);
      else pixyStreams.delete(stream);
      if (before !== pixyRequested()) syncPixyHead();
    });
  }
  window.addEventListener('hlas:camera-pixy-center', () => headTracking.resetCenter());
  const syncBoth = () => {
    sync();
    syncHead();
  };
  for (const id of ['cameraEnabled', 'cameraConfidence']) el(id).addEventListener('change', sync);
  el('cameraDevice').addEventListener('change', syncBoth);
  el('cameraRetry').addEventListener('click', syncBoth);
  document.addEventListener('visibilitychange', syncBoth);
  window.addEventListener('hlas:resource-state', syncBoth);
  window.addEventListener('hlas:ui-language', () => {
    facePercent = facePercentFormat();
    render();
    renderHead();
    cameras();
  });
  window.navigator.mediaDevices?.addEventListener('devicechange', cameras);
  window.addEventListener('pagehide', () => {
    pageActive = false;
    controller.stop();
    if (headState !== 'off') headTracking.stop();
  });
  window.addEventListener('pageshow', (event) => {
    pageActive = true;
    if (event.persisted) syncBoth();
  });
  window.addEventListener('hlas:ready', () => cameras().then(syncBoth));
  render();
  cameras();
  mountPixyCamera(document, window);
  return controller;
}

if (typeof window !== 'undefined') mountCameraPresence(document, window);
