import { cameraStreams } from './camera-stream.mjs';
import { CAMERA_HEAD_HOLD_MS } from './camera-state.mjs';

export const isPhysicalPixyVideo = (label) =>
  /^EMEET PIXY(?:\s*\(328f:00c0\))?$/i.test(label?.trim() || '');
export const isPixyVideo = (label) =>
  isPhysicalPixyVideo(label) || /^EMEET STUDIO Virtual Camera$/i.test(label?.trim() || '');

const DEGREES_PER_RADIAN = 180 / Math.PI;
const CENTER_TOLERANCE = 2 / DEGREES_PER_RADIAN;
const FACE_SEARCH_DELAY_MS = 300;
const FACE_SEARCH_MAX_STEPS = 12;
const FIND_TIMEOUT_MS = 12000;
const MODE_CHECK_MS = 2000;
const IDLE_MODE_CHECK_MS = 60000;
const limit = (value, min, max) => Math.max(min, Math.min(max, value));
// Keep tracking away from the lower travel limit where PIXY can enter privacy mode.
const limitTilt = (target, current) => limit(target, Math.min(-60, current), Math.max(75, current));

function searchTargets(position, center, face) {
  const { pan, tilt } = position;
  const towardEdge = (angle, distance) =>
    Math.abs(angle) * DEGREES_PER_RADIAN >= 5 ? Math.sign(angle) * distance : 0;
  const panStep = towardEdge(face.faceYaw, 16);
  const tiltStep = towardEdge(face.facePitch, 8);
  const home = {
    pan: limit(limit(center.pan, pan - 24, pan + 24), -150, 150),
    tilt: limitTilt(limit(center.tilt, tilt - 12, tilt + 12), tilt),
  };
  if (!panStep && !tiltStep) {
    const side = Math.sign(face.faceYaw) || 1;
    return [
      { pan: limit(pan + side * 12, -150, 150), tilt },
      { pan: limit(pan - side * 12, -150, 150), tilt },
      home,
    ];
  }
  return [
    {
      pan: limit(pan + panStep, -150, 150),
      tilt: limitTilt(tilt + tiltStep, tilt),
    },
    home,
  ];
}

function nextSearchStep(search, { pan, tilt }) {
  if (search.steps >= search.maxSteps) return null;
  while (search.targets[0]?.pan === pan && search.targets[0]?.tilt === tilt) search.targets.shift();
  const target = search.targets[0];
  if (!target) return null;
  search.steps++;
  return {
    pan: pan + limit(target.pan - pan, -6, 6),
    tilt: tilt + limit(target.tilt - tilt, -4, 4),
  };
}

function findTargets({ pan, tilt }) {
  return [
    { pan: pan + 12, tilt: tilt + 8 },
    { pan: pan - 12, tilt: tilt + 8 },
    { pan: pan - 12, tilt: tilt - 8 },
    { pan: pan + 12, tilt: tilt - 8 },
    { pan, tilt },
  ].map((target) => ({
    pan: limit(target.pan, -150, 150),
    tilt: limitTilt(target.tilt, tilt),
  }));
}

function trackingCorrection(error) {
  if (Math.abs(error) < CENTER_TOLERANCE) return 0;
  return Math.sign(error) * Math.round(Math.abs(error) * DEGREES_PER_RADIAN);
}

export function mountPixyCamera(
  document,
  window,
  { windows = /^Win/i.test(window.navigator.platform), streams = cameraStreams(window) } = {},
) {
  const el = (id) => document.getElementById(id);
  const controls = el('cameraPixyControls');
  if (!windows || !controls) return;

  const zoom = el('cameraPixyZoom');
  const zoomValue = el('cameraPixyZoomValue');
  const tracking = el('cameraPixyTracking');
  const findButton = el('cameraPixyFind');
  const centerButton = el('cameraPixyCenter');
  const status = el('cameraPixyStatus');
  const rotationReading = el('cameraPixyRotation');
  const relativeRotation = el('cameraPixyRelativeRotation');
  const openStreams = new Set();
  let ready = false;
  let pageActive = true;
  let timer;
  let busy = false;
  let position = null;
  let nativeMode = null;
  let motorControl = false;
  let lastModeCheck = -Infinity;
  let statusMessage = '';
  let lease = null;
  let opening = false;
  let blockedDevice = null;
  let videoIssue = '';
  let revision = 0;
  let center = null;
  let centerRequested = false;
  let savingCenter = false;
  let find = null;
  let pendingZoom = false;
  let pendingTracking = null;
  let sentOffset = null;
  let face;
  let lastVisibleFace;
  let missingFace;
  let search;
  let settledAt = 0;
  let viewPosition;
  let viewMove;

  const settings = () => window.HlasSettings;
  const available = () => pageActive && !document.hidden && !window.HlasResources?.active;
  const device = () => settings().get('cameraDevice') || '';
  const selectedLabel = () => el('cameraDevice').selectedOptions[0]?.dataset.deviceLabel;
  const activePixy = () => openStreams.size > 0;
  const physicalVideo = () =>
    [...openStreams].some((stream) => isPhysicalPixyVideo(stream.getVideoTracks()[0]?.label));
  const mikaDriving = () => isPhysicalPixyVideo(lease?.stream.getVideoTracks()[0]?.label);
  const motorsRequested = () => tracking.checked || !!find;
  const savedCenter = () => settings().get('cameraPixyCenter');
  const drivingView = () =>
    lease &&
    motorsRequested() &&
    (mikaDriving() ? motorControl && nativeMode === 'manual' : nativeMode === 'tracking');
  const holdingMotorView = () => mikaDriving() && motorsRequested() && sentOffset?.motorControlled;
  const canSaveRotation = () =>
    physicalVideo() &&
    motorControl &&
    nativeMode === 'manual' &&
    Number.isInteger(position?.pan) &&
    Number.isInteger(position?.tilt) &&
    (!find || find.centered) &&
    !search &&
    window.performance.now() >= settledAt;

  function updateButtons() {
    findButton.disabled =
      !available() ||
      !motorControl ||
      nativeMode === 'privacy' ||
      Boolean(selectedLabel() && !isPhysicalPixyVideo(selectedLabel())) ||
      Boolean(find && !find.centered) ||
      savingCenter ||
      centerRequested;
    centerButton.disabled =
      !available() ||
      savingCenter ||
      centerRequested ||
      (!canSaveRotation() && !(drivingView() && !mikaDriving()));
  }

  function setStatus(message = '', refresh = false) {
    if (message === statusMessage && !refresh) return;
    statusMessage = message;
    status.hidden = !message;
    status.textContent = window.HlasI18n?.t(message) || message;
  }

  function showZoom() {
    zoomValue.value = `${zoom.value} %`;
  }

  function showRotation(reading) {
    const signedDegrees = (angle) => `${angle > 0 ? '+' : ''}${angle}°`;
    const format = (pan, tilt) => `Pan ${signedDegrees(pan)} · Tilt ${signedDegrees(tilt)}`;
    const valid = Number.isFinite(reading?.pan) && Number.isFinite(reading?.tilt);
    const saved = valid && physicalVideo() && savedCenter();
    const raw = valid ? format(reading.pan, reading.tilt) : '—';
    const relative = saved ? format(reading.pan - saved.pan, reading.tilt - saved.tilt) : '—';
    if (rotationReading.textContent !== raw) rotationReading.textContent = raw;
    if (relativeRotation.textContent !== relative) relativeRotation.textContent = relative;
  }

  function publish(offset = null) {
    if (offset === sentOffset) return;
    sentOffset = offset;
    window.dispatchEvent(new window.CustomEvent('hlas:camera-pixy-offset', { detail: offset }));
  }

  function publishFaceView(sample) {
    if (!viewPosition || !holdingMotorView()) return;
    const reference = savedCenter() || center;
    const { at, faceYaw, facePitch } = sample;
    let pan = viewPosition.pan - reference.pan;
    let tilt = viewPosition.tilt - reference.tilt;

    if (viewMove && at < viewMove.until) {
      // The driver can report the target before the camera reaches it. Only move
      // the avatar if the face cannot be explained by that motor travel alone.
      const axisAt = (axis, faceAngle, previousFaceAngle) => {
        const from = viewMove.from[axis] - reference[axis];
        if (at < viewMove.started) return from;
        const to = viewMove.to[axis] - reference[axis];
        const previous =
          (sentOffset[axis] ?? from) + (previousFaceAngle - faceAngle) * DEGREES_PER_RADIAN;
        return limit(previous, Math.min(from, to), Math.max(from, to));
      };
      pan = axisAt('pan', faceYaw, sentOffset.faceYaw ?? faceYaw);
      tilt = axisAt('tilt', facePitch, sentOffset.facePitch ?? facePitch);

      const unchanged = (axis, current, previous, next) =>
        Math.abs(current - sentOffset[axis] + (next - previous) * DEGREES_PER_RADIAN) < 1e-6;
      if (
        unchanged('pan', pan, sentOffset.faceYaw, faceYaw) &&
        unchanged('tilt', tilt, sentOffset.facePitch, facePitch)
      )
        return;
    } else if (at < settledAt) return;

    publish({ pan, tilt, faceYaw, facePitch, motorControlled: true });
  }

  async function request(command, mode = false) {
    const response = await window.fetch(`/api/camera/pixy${mode ? '?mode=1' : ''}`, {
      ...(command && { method: 'POST', body: JSON.stringify(command) }),
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': settings().csrf },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'EMEET PIXY controls are unavailable.');
    return result;
  }

  function release() {
    const previous = lease;
    lease = null;
    previous?.release();
  }

  function stopFind(message) {
    if (!find) return;
    find = null;
    if (!tracking.checked) {
      release();
      publish();
    }
    window.dispatchEvent(new window.CustomEvent('hlas:camera-pixy-find', { detail: false }));
    if (message) setStatus(message);
  }

  function resetFaceSample() {
    face = null;
    lastVisibleFace = null;
    missingFace = null;
    search = null;
    settledAt = 0;
    viewPosition = viewMove = null;
  }

  async function ensureStream() {
    const currentDevice = device();
    if (lease || opening || blockedDevice === currentDevice) return;
    const inputMatches = find ? isPhysicalPixyVideo : isPixyVideo;
    if (currentDevice && selectedLabel() && !inputMatches(selectedLabel())) {
      blockedDevice = currentDevice;
      videoIssue = 'Select EMEET PIXY to use its video in Mika.';
      return;
    }
    const settingRevision = revision;
    opening = true;
    try {
      const acquired = await streams.acquire(currentDevice);
      if (settingRevision !== revision || !available() || !motorsRequested()) {
        acquired.release();
        return;
      }
      if (!inputMatches(acquired.stream.getVideoTracks()[0]?.label)) {
        acquired.release();
        blockedDevice = currentDevice;
        videoIssue = 'Select EMEET PIXY to use its video in Mika.';
        return;
      }
      lease = acquired;
    } catch (error) {
      if (settingRevision === revision) {
        blockedDevice = currentDevice;
        videoIssue = 'PIXY auto-tracking is active, but its video is unavailable.';
        window.console.warn('Could not open PIXY video:', error);
      }
    } finally {
      opening = false;
      wake();
    }
  }

  function wake(delay = 0) {
    window.clearTimeout(timer);
    if (ready && available() && !busy) timer = window.setTimeout(tick, delay);
  }

  function canSearch(now) {
    return (
      !find?.centered &&
      (find || lastVisibleFace) &&
      missingFace?.at >= settledAt &&
      now - missingFace.at < CAMERA_HEAD_HOLD_MS &&
      missingFace.at - missingFace.since >= FACE_SEARCH_DELAY_MS
    );
  }

  function needsModeCheck(now) {
    const age = now - lastModeCheck;
    if (!position || age >= IDLE_MODE_CHECK_MS) return true;
    if (age < MODE_CHECK_MS) return false;
    if (find || !nativeMode || nativeMode === 'privacy') return true;
    if (el('cameraSettings').open && controls.getClientRects().length) return true;
    if (!mikaDriving()) return false;
    if (face && now - face.at < CAMERA_HEAD_HOLD_MS)
      return !!(trackingCorrection(face.faceYaw) || trackingCorrection(face.facePitch));
    return !search && canSearch(now);
  }

  async function tick() {
    if (!available() || busy) return;
    busy = true;
    let delay = 0;
    const iteration = revision;
    const current = () => iteration === revision && available();
    try {
      const now = window.performance.now();
      const checkMode = needsModeCheck(now);
      // Reuse the last reading or command reply across local tracking and preview ticks.
      if (checkMode || centerRequested) {
        const result = await request(null, checkMode);
        if (!current()) return;
        position = result;
        motorControl = result.motorControl === true;
        controls.hidden = false;
        if (checkMode) {
          nativeMode = result.mode;
          lastModeCheck = now;
        }
      }
      if (motorsRequested()) await ensureStream();
      if (!current()) return;

      const ownMotors = mikaDriving();
      const changeMode =
        motorsRequested() &&
        lease &&
        (!ownMotors || motorControl) &&
        nativeMode === (ownMotors ? 'tracking' : 'manual');
      if (pendingTracking !== null || changeMode) {
        const enable = pendingTracking ?? !ownMotors;
        pendingTracking = null;
        const result = await request({ tracking: enable });
        if (!current()) return;
        nativeMode = result.mode;
        position = result;
        if (ownMotors && nativeMode === 'manual') {
          viewPosition = viewMove = null;
          settledAt = window.performance.now() + 200;
        }
      }
      const desiredZoom = Number(zoom.value);
      if (pendingZoom || ((activePixy() || drivingView()) && position.zoom !== desiredZoom)) {
        pendingZoom = false;
        const result = await request({ zoom: desiredZoom });
        if (!current()) return;
        position = result;
        if (ownMotors) {
          resetFaceSample();
          settledAt = window.performance.now() + 200;
        }
      }
      showRotation(activePixy() ? position : null);
      if (find) {
        if (blockedDevice !== null) stopFind(videoIssue);
        else if (!motorControl || nativeMode === 'privacy')
          stopFind('PIXY motor control is unavailable.');
        else if (!find.centered && window.performance.now() >= find.deadline)
          stopFind('PIXY could not center a face.');
      }
      if (centerRequested) {
        centerRequested = false;
        if (canSaveRotation()) {
          savingCenter = true;
          updateButtons();
          try {
            await settings().savePixyCenter({ pan: position.pan, tilt: position.tilt });
            if (!current()) return;
            stopFind();
            showRotation(activePixy() ? position : null);
            setStatus('Camera rotation saved as zero.');
          } catch (error) {
            if (current()) {
              window.console.warn('Could not save camera rotation:', error);
              setStatus('Could not save camera rotation.');
            }
          } finally {
            savingCenter = false;
          }
          updateButtons();
          delay = tracking.checked ? 85 : activePixy() ? 600 : 0;
          return;
        }
        if (drivingView() && !ownMotors) {
          center = { pan: position.pan, tilt: position.tilt };
          window.dispatchEvent(new window.Event('hlas:camera-pixy-center'));
          setStatus('Camera center set.');
        }
      }
      if (drivingView()) {
        center ??= { pan: position.pan, tilt: position.tilt };
        const reference = (ownMotors && savedCenter()) || center;
        if (ownMotors) {
          viewPosition = position;
          if (!holdingMotorView()) publish({ motorControlled: true });
        }
        const now = window.performance.now();
        const freshFace = ownMotors && face?.at >= settledAt && now - face.at < CAMERA_HEAD_HOLD_MS;
        let target;
        if (freshFace) {
          const { faceYaw, facePitch } = face;
          publishFaceView(face);
          if (find && !find.centered) {
            if (Math.abs(faceYaw) < CENTER_TOLERANCE && Math.abs(facePitch) < CENTER_TOLERANCE) {
              find.firstCenteredAt ??= face.at;
              find.centered = face.at > find.firstCenteredAt;
            } else {
              find.firstCenteredAt = null;
            }
          }
          if (!find?.centered) {
            target = {
              pan: limit(position.pan + trackingCorrection(faceYaw), -150, 150),
              tilt: limitTilt(position.tilt + trackingCorrection(facePitch), position.tilt),
            };
          }
        } else {
          if (ownMotors && canSearch(now)) {
            if (!search) {
              search = {
                targets: find
                  ? findTargets(position)
                  : searchTargets(position, reference, lastVisibleFace),
                steps: 0,
                maxSteps: find ? 16 : FACE_SEARCH_MAX_STEPS,
              };
            }
            target = nextSearchStep(search, position);
            search.done = !target;
          }
          if (!ownMotors)
            publish({ pan: reference.pan - position.pan, tilt: position.tilt - reference.tilt });
        }
        if (target && (target.pan !== position.pan || target.tilt !== position.tilt)) {
          const travel = Math.max(
            Math.abs(target.pan - position.pan),
            Math.abs(target.tilt - position.tilt),
          );
          const move = {
            from: position,
            to: target,
            started: window.performance.now(),
            until: Infinity,
          };
          viewMove = move;
          centerButton.disabled = true;
          const result = await request(target);
          if (!current()) return;
          position = result;
          // Wait for a settled frame before sending another motor command.
          settledAt = window.performance.now() + 120 + 20 * travel;
          if (viewMove === move) {
            viewPosition = result;
            move.to = result;
            move.until = settledAt;
          }
          showRotation(position);
        }
        if (find?.centered) {
          if (statusMessage !== 'Could not save camera rotation.')
            setStatus('The face is centered.');
        } else if (find && search?.done) {
          stopFind('PIXY could not center a face.');
        } else if (find) {
          setStatus('PIXY is looking for the face.');
        } else if (search) {
          setStatus(
            search.done
              ? 'PIXY is waiting for the face to return.'
              : 'PIXY is looking for the face.',
          );
        } else if (videoIssue) setStatus(videoIssue);
        else if (!['Camera center set.', 'Camera rotation saved as zero.'].includes(statusMessage))
          setStatus(ownMotors ? 'Mika is controlling PIXY.' : 'PIXY auto-tracking is active.');
      } else {
        if (!(motorControl && nativeMode === null && holdingMotorView())) publish();
        if (tracking.checked && ownMotors && !motorControl)
          setStatus('Restart Mika to enable PIXY motor control.');
        else if (tracking.checked && nativeMode === 'privacy')
          setStatus('PIXY is in privacy mode.');
        else if (tracking.checked && nativeMode === null)
          setStatus('PIXY tracking state is unavailable.');
      }
      updateButtons();
      if (tracking.checked || (find && !find.centered)) delay = 85;
      else if (activePixy()) delay = 600;
    } catch (error) {
      if (current()) {
        centerRequested = false;
        centerButton.disabled = true;
        position = null;
        resetFaceSample();
        showRotation(null);
        stopFind();
        if (!holdingMotorView()) publish();
        lastModeCheck = -Infinity;
        if (!controls.hidden || tracking.checked) {
          controls.hidden = false;
          setStatus(error.message);
        }
        updateButtons();
        if (tracking.checked || activePixy() || pendingZoom || pendingTracking !== null)
          delay = 2000;
      }
    } finally {
      busy = false;
      if (iteration !== revision || pendingZoom || pendingTracking !== null || centerRequested) {
        wake(delay || 0);
      } else if (delay) wake(delay);
    }
  }

  window.addEventListener('hlas:camera-pixy-face', ({ detail }) => {
    if (![detail?.faceYaw, detail?.facePitch, detail?.at].every(Number.isFinite)) {
      face = null;
      if (find) find.firstCenteredAt = null;
      if (detail?.missing && Number.isFinite(detail.at)) {
        missingFace = { at: detail.at, since: missingFace?.since ?? detail.at };
      } else {
        lastVisibleFace = missingFace = search = null;
      }
      return;
    }
    face = detail;
    lastVisibleFace = face;
    missingFace = search = null;
    if (drivingView() && window.performance.now() - detail.at < CAMERA_HEAD_HOLD_MS)
      publishFaceView(detail);
  });
  window.addEventListener('hlas:camera-stream', ({ detail: { stream, active } }) => {
    if (!isPixyVideo(stream.getVideoTracks()[0]?.label)) return;
    if (active) {
      openStreams.add(stream);
      lastModeCheck = -Infinity;
      if (settings().has?.('cameraPixyTracking') && !motorsRequested()) pendingTracking = false;
    } else {
      openStreams.delete(stream);
      if (!activePixy()) showRotation(null);
      if (lease?.stream === stream) {
        resetFaceSample();
        release();
        publish();
        stopFind('PIXY video is unavailable.');
      }
    }
    if (!activePixy() && !tracking.checked) publish();
    wake();
  });
  zoom.addEventListener('input', showZoom);
  zoom.addEventListener('change', () => {
    pendingZoom = true;
    showZoom();
    wake();
  });
  tracking.addEventListener('change', () => {
    revision++;
    stopFind();
    lastModeCheck = -Infinity;
    blockedDevice = null;
    videoIssue = '';
    center = null;
    centerRequested = false;
    resetFaceSample();
    pendingTracking = tracking.checked ? null : false;
    setStatus();
    if (!tracking.checked) {
      release();
      publish();
    }
    updateButtons();
    wake();
  });
  centerButton.addEventListener('click', () => {
    centerRequested = true;
    updateButtons();
    wake();
  });
  findButton.addEventListener('click', () => {
    if (tracking.checked) {
      tracking.checked = false;
      tracking.dispatchEvent(new window.Event('change'));
    }
    if (find) stopFind();
    revision++;
    resetFaceSample();
    blockedDevice = null;
    videoIssue = '';
    lastModeCheck = -Infinity;
    centerRequested = false;
    pendingTracking = null;
    const now = window.performance.now();
    settledAt = now + 200;
    find = { deadline: now + FIND_TIMEOUT_MS, firstCenteredAt: null, centered: false };
    window.dispatchEvent(new window.CustomEvent('hlas:camera-pixy-find', { detail: true }));
    setStatus('PIXY is looking for the face.');
    updateButtons();
    wake();
  });
  function resume() {
    revision++;
    blockedDevice = null;
    videoIssue = '';
    lastModeCheck = -Infinity;
    resetFaceSample();
    if (!available()) {
      centerRequested = false;
      stopFind();
      release();
      publish();
      showRotation(null);
    }
    updateButtons();
    wake();
  }
  el('cameraDevice').addEventListener('change', () => {
    center = null;
    centerRequested = false;
    stopFind();
    setStatus();
    showRotation(null);
    release();
    publish();
    resume();
  });
  el('cameraRetry').addEventListener('click', resume);
  window.navigator.mediaDevices?.addEventListener('devicechange', resume);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('hlas:resource-state', resume);
  window.addEventListener('hlas:ui-language', () => setStatus(statusMessage, true));
  window.addEventListener('pagehide', () => {
    pageActive = false;
    resume();
  });
  window.addEventListener('pageshow', (event) => {
    pageActive = true;
    if (event.persisted) resume();
  });
  window.addEventListener('hlas:ready', () => {
    ready = true;
    showZoom();
    resume();
  });
}
