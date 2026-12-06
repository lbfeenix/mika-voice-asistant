(() => {
  'use strict';
  const stage = document.getElementById('avatarStage'),
    player = document.getElementById('speechPlayer');
  const display = document.getElementById('jarvisDisplayTemplate').content.cloneNode(true);
  const canvas = display.querySelector('canvas');
  const colorMatrix = display.querySelector('feColorMatrix');
  stage.prepend(display);

  const themeRoot = document.documentElement;
  function updateColorFilter() {
    const hue = Number(getComputedStyle(themeRoot).getPropertyValue('--hue'));
    const sector = (((hue % 360) + 360) % 360) / 60;
    const middle = 1 - Math.abs((sector % 2) - 1);
    const channels = [
      [1, middle, 0],
      [middle, 1, 0],
      [0, 1, middle],
      [0, middle, 1],
      [middle, 0, 1],
      [1, 0, middle],
    ][Math.floor(sector)];
    // The original hologram has red as its dimmest channel and blue as its brightest.
    // Keep that range and the alpha channel while moving the hue to the theme's hue.
    const rows = channels.map((channel) => `${1 - channel} 0 ${channel} 0 0`);
    colorMatrix.setAttribute('values', [...rows, '0 0 0 1 0'].join(' '));
  }
  updateColorFilter();
  const colorObserver = new MutationObserver(updateColorFilter);
  colorObserver.observe(themeRoot, { attributeFilter: ['data-color'] });

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let enabled = false,
    visible = true,
    disposed = false,
    frame = null,
    painter = null,
    gpu = null,
    gpuContext = null,
    contextControl = null,
    contextLost = false,
    forcedLoss = false,
    restoring = false,
    lossObserved = false,
    lastOptions = null,
    lastHitFrame = -Infinity,
    earthLines = null,
    earthRequest = null,
    earthDetailLines = null,
    earthDetailRequest = null,
    microphone = null,
    input = null,
    clip = null,
    latestClip = null,
    clipUrl = '',
    clipVersion = 0,
    lastTime = 0,
    phase = 0,
    spin = 0,
    spinBlend = 1,
    zoom = 1,
    pan = { x: 0, y: 0 },
    rotation = { x: 0, y: 0, z: 0 },
    drag = null,
    resumeAt = 0,
    thinking = false,
    listening = false,
    inputLevel = 0,
    outputLevel = 0;
  const scene = new window.JarvisScene();
  const glowAnimation = new window.JarvisGlow();
  let glowIntensity = 1;
  const clamp = (value) => Math.max(0, Math.min(1, value));

  function readEarth(url) {
    return fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load Jarvis coastline data.');
        return response.json();
      })
      .then((data) => {
        if (
          data.type !== 'MultiLineString' ||
          !Array.isArray(data.coordinates) ||
          data.coordinates.some(
            (line) =>
              !Array.isArray(line) ||
              line.length < 2 ||
              line.some(
                (point) =>
                  !Array.isArray(point) ||
                  point.length !== 2 ||
                  !Number.isFinite(point[0]) ||
                  !Number.isFinite(point[1]) ||
                  Math.abs(point[0]) > 180 ||
                  Math.abs(point[1]) > 90,
              ),
          )
        )
          throw new Error('Invalid Jarvis coastline data.');
        return data.coordinates.map((line) =>
          line.map(([longitude, latitude]) => {
            const lon = (longitude * Math.PI) / 180,
              lat = (latitude * Math.PI) / 180;
            return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
          }),
        );
      });
  }

  function loadEarth() {
    earthRequest ||= readEarth('/assets/jarvis/earth-coastlines.json')
      .then((lines) => {
        earthLines = lines;
        scene.setCoastlines(lines);
        gpu?.setCoastlines(lines, earthDetailLines);
      })
      .catch(() => {
        // Keep the original wire sphere available; retry on the next activation.
        earthRequest = null;
      });
  }

  function loadEarthDetail() {
    earthDetailRequest ||= readEarth('/assets/jarvis/earth-coastlines-detail.json')
      .then((lines) => {
        earthDetailLines = lines;
        gpu?.setCoastlines(earthLines, lines);
      })
      .catch(() => {
        // The small map remains usable; retry only when graphics are recreated.
        earthDetailRequest = null;
      });
  }

  function disconnect() {
    input?.source.disconnect();
    input?.analyser.disconnect();
    input = null;
  }
  function connect() {
    if (!microphone || input || microphone.context.state === 'closed') return;
    try {
      const source = microphone.context.createMediaStreamSource(microphone.stream),
        analyser = microphone.context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      input = { source, analyser, samples: new Float32Array(analyser.fftSize) };
    } catch {
      // A microphone may be released while the display mode is changing.
      disconnect();
    }
  }
  function microphoneLevel() {
    if (!input || microphone?.context.state !== 'running') return 0;
    input.analyser.getFloatTimeDomainData(input.samples);
    const rms = Math.sqrt(
      input.samples.reduce((sum, value) => sum + value * value, 0) / input.samples.length,
    );
    return clamp((20 * Math.log10(Math.max(rms, 0.000001)) + 55) / 45);
  }
  function speechLevel() {
    if (player.paused || player.ended || player.muted) return 0;
    const streamed = window.HlasSpeech?.streamFrame?.();
    const sample = window.AvatarLipSync?.sample;
    if (!sample) return 0;
    const level = streamed
      ? sample(streamed.clip, streamed.time, streamed.playing)
      : sample(clip, player.currentTime, player.src === clipUrl && player.readyState >= 2);
    return level * player.volume;
  }

  function paint() {
    const width = stage.clientWidth,
      height = stage.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const size = Math.min(width, height) * 0.94 * zoom;
    lastOptions = {
      phase,
      spin,
      rotation: { ...rotation },
      inputLevel,
      outputLevel,
      pixelScale: size,
    };
    if (gpu) {
      gpu.render({
        width,
        height,
        ratio,
        size,
        pan,
        phase,
        spin,
        rotation,
        inputLevel,
        outputLevel,
        glow: glowIntensity,
        voice: glowAnimation.voice,
      });
    } else {
      paintCanvas(width, height, ratio, size);
    }
    const orbit = window.HlasProjectOrbit;
    if (orbit?.active) {
      const { rotationMatrix, transform, perspectiveScale } = window.JarvisMath;
      const matrix = rotationMatrix(rotation.x, rotation.y, rotation.z);
      const centerX = width / 2 + pan.x;
      const centerY = height / 2 + pan.y;
      const revision = `${zoom}/${pan.x}/${pan.y}/${rotation.x}/${rotation.y}/${rotation.z}`;
      orbit.paint('jarvis', width, height, revision, (point) => {
        const [x, y, depth] = transform(matrix, point);
        const scale = size * perspectiveScale(depth);
        return { x: centerX + x * scale, y: centerY + y * scale, scale, depth };
      });
    }
    const state =
      !player.paused && !player.ended
        ? 'I am speaking'
        : thinking
          ? 'Preparing response'
          : listening
            ? 'Listening is on'
            : 'I am here';
    const label = document.getElementById('avatarState');
    if (label) {
      const text = window.HlasI18n?.t(state) || state;
      if (label.textContent !== text) label.textContent = text;
    }
  }
  function paintCanvas(width, height, ratio, size) {
    painter.setTransform(ratio, 0, 0, ratio, 0, 0);
    painter.clearRect(0, 0, width, height);
    painter.translate(width / 2 + pan.x, height / 2 + pan.y);
    painter.scale(size, size);
    const glow = painter.createRadialGradient(0, 0, 0.1, 0, 0, 0.54);
    glow.addColorStop(
      0,
      `rgba(0,130,158,${clamp(0.065 * glowIntensity + 0.18 * glowAnimation.voice)})`,
    );
    glow.addColorStop(
      0.65,
      `rgba(0,139,170,${clamp(0.045 * glowIntensity + 0.1 * glowAnimation.voice)})`,
    );
    glow.addColorStop(1, 'rgba(0,31,40,0)');
    painter.fillStyle = glow;
    painter.fillRect(-0.6, -0.6, 1.2, 1.2);
    scene.render(painter, lastOptions);
  }
  function running() {
    return (
      enabled &&
      visible &&
      !disposed &&
      !contextLost &&
      !document.hidden &&
      document.getElementById('avatarEnabled')?.checked !== false &&
      !window.HlasResources?.active
    );
  }
  function tick(now) {
    frame = null;
    if (!running()) return;
    const interval = document.getElementById('avatarLimitFps')?.checked === false ? 0 : 1000 / 30;
    if (now + 0.01 - lastTime >= interval) {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const smoothing = 1 - Math.exp(-dt * 16);
      inputLevel += (microphoneLevel() - inputLevel) * smoothing;
      outputLevel += (speechLevel() - outputLevel) * smoothing;
      glowIntensity = glowAnimation.sample(
        dt,
        Math.max(inputLevel, outputLevel),
        reducedMotion?.matches,
      );
      const speed = 0.38 + inputLevel * 0.65 + outputLevel * 0.65;
      spinBlend += ((drag || now < resumeAt ? 0 : 1) - spinBlend) * smoothing;
      if (!reducedMotion?.matches) {
        phase += dt * speed;
        if (document.getElementById('jarvisIdle')?.checked !== false)
          spin += dt * speed * spinBlend;
      }
      paint();
    }
    frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (
      contextLost &&
      forcedLoss &&
      lossObserved &&
      !window.HlasResources?.active &&
      !restoring &&
      !disposed
    ) {
      if (contextControl) {
        restoring = true;
        // Browsers must finish dispatching the loss event before accepting restoration.
        setTimeout(() => {
          if (!contextLost || !forcedLoss || window.HlasResources?.active || disposed) {
            restoring = false;
            return;
          }
          contextControl.restoreContext();
        }, 0);
      }
    }
    if (!running()) {
      cancelAnimationFrame(frame);
      frame = null;
      disconnect();
      if (!enabled || disposed || window.HlasResources?.active || canvas.hidden) releaseGraphics();
      return;
    }
    if (!gpu && !painter) {
      gpu = window.JarvisWebGL?.create(canvas, scene) || null;
      if (gpu) {
        gpu.setCoastlines(earthLines, earthDetailLines);
        loadEarthDetail();
        gpuContext = gpu.gl;
        contextControl = gpuContext.getExtension('WEBGL_lose_context');
      } else painter = canvas.getContext('2d');
    }
    if (!gpu && !painter) return;
    connect();
    if (frame === null) {
      lastTime = performance.now() - 1000 / 30;
      frame = requestAnimationFrame(tick);
    }
  }
  function releaseGraphics() {
    gpu?.dispose();
    gpu = null;
    lastOptions = null;
    lastHitFrame = -Infinity;
    // Shrink the default framebuffer as well as releasing geometry and shader objects.
    canvas.width = canvas.height = 1;
    if (gpuContext && (window.HlasResources?.active || disposed) && !contextLost) {
      if (contextControl) {
        contextLost = true;
        forcedLoss = true;
        restoring = false;
        lossObserved = false;
        contextControl.loseContext();
      }
    }
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contextLost = true;
    restoring = false;
    lossObserved = true;
    gpu?.dispose();
    gpu = null;
    wake();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    forcedLoss = false;
    restoring = false;
    lossObserved = false;
    lastHitFrame = -Infinity;
    wake();
  });
  window.HlasJarvis = {
    setActive(value) {
      if (enabled === value) return;
      enabled = value;
      canvas.hidden = !value || document.getElementById('avatarEnabled')?.checked === false;
      if (!value) release({});
      inputLevel = outputLevel = 0;
      glowAnimation.reset();
      glowIntensity = 1;
      if (value) loadEarth();
      if (latestClip) void loadClip(latestClip);
      wake();
    },
    reset() {
      release({});
      rotation = { x: 0, y: 0, z: 0 };
      spin = 0;
      zoom = 1;
      pan = { x: 0, y: 0 };
      drag = null;
      resumeAt = performance.now() + 1500;
      wake();
    },
    hitTest(x, y) {
      if (!running()) return false;
      const rect = canvas.getBoundingClientRect();
      const size = Math.min(rect.width, rect.height) * 0.94 * zoom;
      const dx = (x - rect.left - rect.width / 2 - pan.x) / size,
        dy = (y - rect.top - rect.height / 2 - pan.y) / size;
      if (gpu && lastOptions && Math.hypot(dx, dy) > 0.156 && Math.hypot(dx, dy) <= 0.65) {
        const now = performance.now();
        // Build CPU picking geometry only on pointer queries, never in the render loop.
        if (now - lastHitFrame > 100) {
          scene.buildFrame(lastOptions);
          lastHitFrame = now;
        }
      }
      return scene.hitTest(dx, dy);
    },
    attachMicrophone(context, stream) {
      disconnect();
      microphone = { context, stream };
      wake();
    },
    detachMicrophone(stream) {
      if (microphone?.stream !== stream) return;
      disconnect();
      microphone = null;
    },
  };
  function interactive() {
    return running() && !(window.HlasDesktop?.companion && window.HlasDesktop.clickThrough);
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!interactive() || ![0, 2].includes(event.button) || drag) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pan: event.button === 2 };
    spinBlend = 0;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (drag.pan) {
      pan.x += dx;
      pan.y += dy;
    } else if (event.shiftKey) rotation.z += dx * 0.008;
    else {
      rotation.y += dx * 0.008;
      rotation.x += dy * 0.008;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function release(event) {
    if (!drag || (event.pointerId !== undefined && drag.id !== event.pointerId)) return;
    const id = drag.id;
    drag = null;
    resumeAt = performance.now() + 1500;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(name, release);
  canvas.addEventListener('contextmenu', (event) => {
    if (interactive()) event.preventDefault();
  });
  window.addEventListener('blur', release);
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!interactive()) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      zoom = Math.max(0.45, Math.min(5, zoom * Math.exp(-delta * 0.001)));
      resumeAt = performance.now() + 1500;
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (event) => {
    if (!interactive()) return;
    if (
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(
        event.key,
      )
    )
      return;
    event.preventDefault();
    if (event.altKey && event.key.startsWith('Arrow')) {
      if (event.key === 'ArrowLeft') pan.x -= 16;
      if (event.key === 'ArrowRight') pan.x += 16;
      if (event.key === 'ArrowUp') pan.y -= 16;
      if (event.key === 'ArrowDown') pan.y += 16;
      resumeAt = performance.now() + 1500;
      return;
    }
    if (event.key === 'Home') window.HlasJarvis.reset();
    else if (event.key === 'ArrowLeft') rotation.y -= 0.1;
    else if (event.key === 'ArrowRight') rotation.y += 0.1;
    else if (event.key === 'ArrowUp') rotation.x -= 0.1;
    else if (event.key === 'ArrowDown') rotation.x += 0.1;
    else zoom = Math.max(0.45, Math.min(5, zoom * (event.key === '-' ? 0.9 : 1.1)));
    resumeAt = performance.now() + 1500;
  });
  document.getElementById('avatarEnabled')?.addEventListener('change', () => {
    canvas.hidden = !enabled || !document.getElementById('avatarEnabled').checked;
    if (canvas.hidden) release({});
    wake();
  });
  window.addEventListener('hlas:chat-state', ({ detail }) => {
    thinking = !!detail.busy && !detail.localCommand;
  });
  window.addEventListener('hlas:listener-start', () => {
    listening = true;
  });
  window.addEventListener('hlas:listener-stop', () => {
    listening = false;
  });
  async function loadClip(detail) {
    const version = ++clipVersion;
    clip = null;
    clipUrl = detail.url;
    if (!enabled || detail.streaming) return;
    try {
      const decoded = window.AvatarLipSync?.envelope(await detail.blob.arrayBuffer());
      if (version === clipVersion) clip = decoded;
    } catch {
      // An unsupported clip leaves the quiet animation available.
    }
  }
  window.addEventListener('hlas:speech-clip', ({ detail }) => {
    latestClip = detail;
    void loadClip(detail);
  });
  if (window.IntersectionObserver)
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('hlas:resource-state', wake);
  window.addEventListener('hlas:desktop-mode', wake);
  window.addEventListener('pagehide', () => {
    disposed = true;
    microphone = null;
    colorObserver.disconnect();
    wake();
  });
})();
