const { readTemplates } = require('./page-fixture.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

(async () => {
  const dom = new JSDOM(
    '<div id="avatarStage"></div><audio id="speechPlayer"></audio>' +
      '<input id="avatarEnabled" type="checkbox" checked>',
    {
      url: 'http://localhost/',
      runScripts: 'outside-only',
    },
  );
  const w = dom.window,
    stage = w.document.getElementById('avatarStage'),
    player = w.document.getElementById('speechPlayer');
  Object.defineProperty(w.document, 'hidden', { value: false, configurable: true });
  Object.defineProperties(stage, {
    clientWidth: { value: 500 },
    clientHeight: { value: 600 },
  });
  let callback = null,
    paints = 0,
    reads = 0,
    connections = 0,
    disconnections = 0,
    coastlineRequests = 0,
    sampleArgs;
  const coastStrokes = [];
  const glowAlpha = [];
  const scales = [],
    renderOptions = [];
  let pathPoints = [],
    bubbleMesh = [];
  w.fetch = async (url) => {
    assert.ok(
      [
        '/assets/jarvis/earth-borders.json',
        '/assets/jarvis/earth-coastlines.json',
        '/assets/jarvis/earth-magnetic-field.json',
      ].includes(url),
    );
    if (url.endsWith('earth-coastlines.json')) coastlineRequests++;
    return {
      ok: true,
      json: async () => JSON.parse(fs.readFileSync('web' + url, 'utf8')),
    };
  };
  const painter = new Proxy(
    {},
    {
      get: (target, key) =>
        key === 'scale'
          ? (...values) => scales.push(values)
          : key === 'beginPath'
            ? () => (pathPoints = [])
            : key === 'moveTo' || key === 'lineTo'
              ? (x, y) => {
                  assert.ok(Number.isFinite(x) && Number.isFinite(y));
                  pathPoints.push([x, y]);
                }
              : key === 'stroke'
                ? () => {
                    if (
                      ['rgba(156,243,255,1)', 'rgba(72,189,209,0.18)'].includes(target.strokeStyle)
                    ) {
                      coastStrokes.push({ style: target.strokeStyle, points: [...pathPoints] });
                    } else if (target.lineWidth === 0.8 && pathPoints.length > 0) {
                      bubbleMesh = [...pathPoints];
                    }
                  }
                : key === 'createRadialGradient'
                  ? () => ({
                      addColorStop(offset, color) {
                        if (offset === 0)
                          glowAlpha.push(Number(color.slice(color.lastIndexOf(',') + 1, -1)));
                      },
                    })
                  : key === 'clearRect'
                    ? () => paints++
                    : () => {},
    },
  );
  w.HTMLCanvasElement.prototype.getContext = () => painter;
  w.requestAnimationFrame = (next) => {
    assert.equal(callback, null, 'Only one animation loop may run');
    callback = next;
    return 1;
  };
  w.cancelAnimationFrame = () => (callback = null);
  const advance = (now) => {
    const next = callback;
    callback = null;
    next(now);
  };
  w.HlasResources = { active: false };
  const themeStyle = w.document.createElement('style');
  themeStyle.textContent = fs.readFileSync('web/styles/theme.css', 'utf8');
  w.document.head.append(themeStyle);
  w.eval(fs.readFileSync('web/theme.js', 'utf8'));
  w.AvatarLipSync = {
    envelope: () => ({ duration: 1 }),
    sample: (...args) => {
      sampleArgs = args;
      return 0.7;
    },
  };
  w.eval(fs.readFileSync('web/jarvis-scene.js', 'utf8'));
  const renderScene = w.JarvisScene.prototype.render;
  w.JarvisScene.prototype.render = function (painter, options) {
    renderOptions.push(JSON.parse(JSON.stringify(options)));
    return renderScene.call(this, painter, options);
  };
  w.document.body.insertAdjacentHTML('beforeend', readTemplates('jarvisDisplayTemplate'));
  w.eval(fs.readFileSync('web/jarvis.js', 'utf8'));
  const api = w.HlasJarvis;
  w.structuredClone = structuredClone;
  const microphoneContext = {
    state: 'running',
    createMediaStreamSource: () => ({
      connect: () => connections++,
      disconnect: () => disconnections++,
    }),
    createAnalyser: () => ({
      getFloatTimeDomainData(samples) {
        reads++;
        samples.fill(0.1);
      },
      disconnect() {},
    }),
  };
  const stream = {};
  api.attachMicrophone(microphoneContext, stream);
  assert.equal(connections, 0, 'Inactive avatars do not analyse microphone audio');
  api.setActive(true);
  await new Promise((resolve) => setImmediate(resolve));
  const canvas = stage.firstElementChild;
  assert.equal(canvas.hidden, false);
  assert.equal(canvas.getAttribute('role'), 'img');
  assert.equal(canvas.tabIndex, 0);
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 600 });
  let captured = null;
  canvas.setPointerCapture = (id) => {
    captured = id;
  };
  canvas.hasPointerCapture = (id) => captured === id;
  canvas.releasePointerCapture = () => {
    captured = null;
  };
  assert.equal(connections, 1);
  advance(1000);
  assert.equal(coastlineRequests, 1);
  assert.equal(coastStrokes.length, 2, 'The globe separates front and back coastlines');
  for (const stroke of coastStrokes) {
    assert.ok(stroke.points.length > 0);
    assert.ok(stroke.points.every(([x, y]) => Math.hypot(x, y) <= 0.117));
  }
  assert.equal(reads, 1);
  assert.equal(paints, 1);
  const colorMatrix = w.document.querySelector('#jarvisColorFilter feColorMatrix');
  const blueContribution = () => {
    const coefficients = colorMatrix.getAttribute('values').split(' ').map(Number);
    return [coefficients[2], coefficients[7], coefficients[12]];
  };
  const [greenRed, greenGreen, greenBlue] = blueContribution();
  assert.ok(greenGreen > greenRed && greenRed > greenBlue, 'The initial tint follows green');
  w.HlasTheme.apply('dark', 'rose');
  await Promise.resolve();
  const [roseRed, roseGreen, roseBlue] = blueContribution();
  assert.ok(roseRed > roseBlue && roseBlue > roseGreen, 'Changing themes updates the tint');
  assert.equal(paints, 1, 'The tint update does not redraw the hologram');
  assert.ok(glowAlpha.at(-1) > 0.065, 'Microphone audio brightens the background glow');
  assert.equal(canvas.width, 500);
  assert.equal(sampleArgs, undefined, 'Microphone input does not drive the speech envelope');

  player.src = 'http://localhost/voice.wav';
  Object.defineProperties(player, {
    paused: { value: false, configurable: true },
    ended: { value: false },
    readyState: { value: 4 },
  });
  player.currentTime = 0.25;
  w.dispatchEvent(
    new w.CustomEvent('hlas:speech-clip', {
      detail: { url: player.src, blob: { arrayBuffer: async () => new ArrayBuffer(0) } },
    }),
  );
  await new Promise((resolve) => setImmediate(resolve));
  advance(1100);
  assert.equal(sampleArgs[0].duration, 1);
  assert.equal(sampleArgs[1], 0.25);
  assert.equal(sampleArgs[2], true);
  const streamedClip = {};
  w.HlasSpeech = {
    streamFrame: () => ({ clip: streamedClip, time: 0.6, playing: true }),
  };
  advance(1200);
  assert.equal(sampleArgs[0], streamedClip);
  assert.equal(sampleArgs[1], 0.6, 'Streaming follows the currently scheduled audio buffer');
  Object.defineProperty(player, 'paused', { value: true });
  sampleArgs = undefined;
  advance(1300);
  assert.equal(sampleArgs, undefined, 'Paused speech cannot animate the inner waves');

  api.detachMicrophone({});
  assert.equal(disconnections, 0, 'An old microphone cannot detach the current input');
  api.detachMicrophone(stream);
  assert.equal(disconnections, 1);
  advance(1400);
  assert.equal(reads, 4, 'Released microphone audio is no longer sampled');
  w.HlasResources.active = true;
  w.dispatchEvent(new w.Event('hlas:resource-state'));
  assert.equal(callback, null);
  w.HlasResources.active = false;
  w.dispatchEvent(new w.Event('hlas:resource-state'));
  assert.ok(callback);
  Object.defineProperty(w.document, 'hidden', { value: true });
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(callback, null);
  Object.defineProperty(w.document, 'hidden', { value: false });
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.ok(callback);
  w.document.documentElement.dataset.desktop = 'companion';
  w.dispatchEvent(new w.Event('hlas:desktop-mode'));
  assert.ok(callback, 'Jarvis remains visible as the desktop companion');
  assert.equal(api.hitTest(250, 300), true);
  assert.equal(api.hitTest(0, 0), false);
  const pointer = (name, values) => {
    const event = new w.Event(name, { cancelable: true });
    Object.assign(event, { pointerId: 1, button: 0, ...values });
    canvas.dispatchEvent(event);
  };
  const { rotationMatrix, transform } = w.JarvisMath;
  pointer('pointerdown', { clientX: 200, clientY: 200 });
  assert.equal(captured, 1);
  pointer('pointermove', { clientX: 270, clientY: 240 });
  advance(2000);
  assert.deepEqual(
    renderOptions.at(-1).viewMatrix,
    JSON.parse(JSON.stringify(rotationMatrix(-0.32, 0.56, 0))),
    'Dragging right and down rotates the hologram with the pointer',
  );
  const held = coastStrokes.at(-1).points;
  advance(2100);
  assert.deepEqual(coastStrokes.at(-1).points, held, 'Planet auto-rotation pauses while dragging');
  pointer('pointerup', {});
  assert.equal(captured, null);
  const beforeZoom = scales.at(-1)[0];
  const wheel = new w.WheelEvent('wheel', {
    deltaY: -120,
    clientX: 250,
    clientY: 300,
    cancelable: true,
  });
  canvas.dispatchEvent(wheel);
  assert.equal(wheel.defaultPrevented, true);
  advance(2200);
  assert.ok(scales.at(-1)[0] > beforeZoom, 'Zoom scales the entire hologram');
  const savedView = api.snapshot();
  api.zoomBy(1.5);
  api.restore(savedView);
  assert.deepEqual(api.snapshot(), savedView, 'Restoring a workspace recovers its previous camera');
  pointer('pointerdown', { button: 2, clientX: 200, clientY: 210 });
  pointer('pointermove', { clientX: 230, clientY: 170 });
  pointer('pointerup', {});
  advance(2250);
  assert.equal(api.hitTest(280, 260), true, 'Picking follows the panned center');
  api.reset();
  const halfTurnX = 200 + Math.PI / 0.008;
  pointer('pointerdown', { clientX: 200, clientY: 200 });
  pointer('pointermove', { clientX: halfTurnX, clientY: 200 });
  advance(2284);
  const backPoint = [0, 0, -1];
  const [, beforeY, beforeDepth] = transform(renderOptions.at(-1).viewMatrix, backPoint);
  assert.ok(beforeDepth > 0.99);
  pointer('pointermove', { clientX: halfTurnX, clientY: 240 });
  advance(2318);
  const [, afterY] = transform(renderOptions.at(-1).viewMatrix, backPoint);
  assert.ok(afterY > beforeY, 'Dragging down moves the facing surface down after a half turn');
  pointer('pointerup', {});
  api.reset();
  advance(2352);
  assert.equal(scales.at(-1)[0], 470);
  assert.deepEqual(renderOptions.at(-1).viewMatrix, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const show = w.document.getElementById('avatarEnabled');
  show.checked = false;
  show.dispatchEvent(new w.Event('change'));
  assert.equal(canvas.hidden, true);
  assert.equal(callback, null);
  show.checked = true;
  show.dispatchEvent(new w.Event('change'));
  assert.equal(canvas.hidden, false);
  assert.ok(callback);
  api.setActive(false);
  assert.equal(canvas.hidden, true);
  api.setActive(true);
  assert.equal(coastlineRequests, 1, 'Coastline data is cached across display mode changes');
  advance(4000);
  const quietGlow = glowAlpha.at(-1);
  Object.defineProperty(player, 'paused', { value: false });
  advance(4100);
  assert.ok(
    glowAlpha.at(-1) > quietGlow + 0.05,
    'TTS brightens the glow with the microphone disconnected',
  );
  api.setActive(false);
  dom.window.close();
  console.log('OK: Jarvis microphone and speech sources, playback timing and resource lifecycle.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
