(() => {
  'use strict';
  const { defaultPlanetMatrix, multiplyMatrices, perspectiveScale, rotationMatrix, transform } =
    window.JarvisMath;
  const defaultView = rotationMatrix(0, 0, 0);
  const avatarStage = document.getElementById('avatarStage'),
    player = document.getElementById('speechPlayer');
  let stage = avatarStage;
  let standalone = false;
  let workspaceSun = false;
  let workspaceMagnetic = true;
  let workspaceSatellites = true;
  let workspaceSolarSystem = true;
  const display = document.getElementById('jarvisDisplayTemplate').content.cloneNode(true);
  const canvas = display.querySelector('canvas');
  const colorMatrix = display.querySelector('feColorMatrix');
  const displayNodes = [...display.children];
  stage.prepend(display);
  const effectsSetting = document.getElementById('jarvisShowEffects');
  const solarSystemSetting = document.getElementById('jarvisShowSolarSystem');
  const showSolarSystem = () =>
    standalone ? workspaceSolarSystem : solarSystemSetting?.checked !== false;
  const showGlobe = () => (standalone || showSolarSystem()) && !sunViewSelected;
  const showEffects = () => !standalone && effectsSetting?.checked !== false;
  const sunSetting = document.getElementById('jarvisSunCentered');
  const astronomyLabels = document.getElementById('jarvisAstronomyLabels');
  const astronomyError = document.getElementById('jarvisAstronomyError');
  const satellites = window.JarvisSatellites;
  const satelliteLayer = satellites && new satellites.Layer();
  const satelliteStatus = document.getElementById('jarvisSatelliteStatus');
  const astronomyView = rotationMatrix(0.52, 0, 0);
  const mapLabels =
    window.JarvisMapLabels &&
    new window.JarvisMapLabels(
      document.getElementById('jarvisMapLabels'),
      document.getElementById('jarvisCountryDialog'),
    );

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
    bordersRequest = null,
    bordersFailed = false,
    magneticRequest = null,
    magneticFailed = false,
    astronomyRequest = null,
    astronomyFailed = false,
    astronomyModel = null,
    earthEngineRequest = null,
    earthEngine = null,
    earthRotationSecond = null,
    earthMatrix = defaultPlanetMatrix,
    sunViewSelected = false,
    alternateView = { viewMatrix: defaultView, zoom: 1, pan: { x: 0, y: 0 } },
    lastAstronomyFrame = null,
    profileLocationRequest = null,
    microphone = null,
    input = null,
    clip = null,
    latestClip = null,
    clipUrl = '',
    clipVersion = 0,
    lastTime = 0,
    phase = 0,
    zoom = 1,
    pan = { x: 0, y: 0 },
    viewMatrix = defaultView,
    drag = null,
    thinking = false,
    listening = false,
    inputLevel = 0,
    outputLevel = 0;
  const scene = new window.JarvisScene();
  const glowAnimation = new window.JarvisGlow();
  let glowIntensity = 1;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const clampZoom = (value) => Math.max(0.1, Math.min(12, value));

  function readMapLines(url) {
    return fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load Jarvis map lines: ${url}`);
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
          throw new Error(`Invalid Jarvis map lines: ${url}`);
        return data.coordinates.map((line) =>
          line.map(([longitude, latitude]) =>
            window.JarvisMath.geographicPoint(longitude, latitude),
          ),
        );
      });
  }

  function loadEarth() {
    earthRequest ||= readMapLines('/assets/jarvis/earth-coastlines.json')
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
    earthDetailRequest ||= readMapLines('/assets/jarvis/earth-coastlines-detail.json')
      .then((lines) => {
        earthDetailLines = lines;
        gpu?.setCoastlines(earthLines, lines);
      })
      .catch(() => {
        // The small map remains usable; retry only when graphics are recreated.
        earthDetailRequest = null;
      });
  }

  function loadBorders(show) {
    if (show) {
      bordersRequest ??= readMapLines('/assets/jarvis/earth-borders.json')
        .then((lines) => {
          scene.borders = lines;
        })
        .catch((error) => {
          bordersFailed = true;
          console.warn('Jarvis country borders are unavailable.', error);
        });
    } else if (bordersFailed) {
      bordersRequest = null;
      bordersFailed = false;
    }
  }

  async function refreshProfileLocation() {
    profileLocationRequest?.abort();
    mapLabels?.setProfileLocation(null);
    if (!mapLabels || canvas.hidden || !showGlobe() || !window.HlasLocation) {
      return;
    }
    const request = new AbortController();
    profileLocationRequest = request;
    try {
      const location = await window.HlasLocation.coordinates(request.signal);
      if (!request.signal.aborted) mapLabels.setProfileLocation(location);
    } catch (error) {
      if (!request.signal.aborted) console.warn('Jarvis profile location is unavailable.', error);
    }
  }

  function loadMagneticLines() {
    magneticRequest ??= fetch('/assets/jarvis/earth-magnetic-field.json')
      .then((response) => {
        if (!response.ok) throw new Error('Could not load Jarvis magnetic field data.');
        return response.json();
      })
      .then(({ coordinates }) => {
        if (
          !Array.isArray(coordinates) ||
          coordinates.some(
            (line) =>
              !Array.isArray(line) ||
              line.length < 2 ||
              line.some(
                (point) =>
                  !Array.isArray(point) ||
                  point.length !== 3 ||
                  !point.every(Number.isFinite) ||
                  Math.hypot(...point) > 2.56,
              ),
          )
        )
          throw new Error('Invalid Jarvis magnetic field data.');
        scene.magneticLines = coordinates;
      })
      .catch((error) => {
        magneticFailed = true;
        console.warn('Jarvis magnetic field is unavailable.', error);
      });
  }

  function loadAstronomy() {
    astronomyRequest ??= window.JarvisAstronomy.JarvisAstronomy.load()
      .then((model) => {
        model.at(Date.now(), sunViewSelected);
        astronomyModel = model;
        wake();
      })
      .catch((error) => {
        astronomyFailed = true;
        console.warn('Jarvis solar system view is unavailable.', error);
      });
  }

  function planetMatrixAt(timestamp) {
    const astronomy = window.JarvisAstronomy;
    if (!astronomy) return defaultPlanetMatrix;
    earthEngineRequest ??= astronomy
      .loadEngine()
      .then((engine) => {
        earthEngine = engine;
      })
      .catch((error) => console.warn('Jarvis Earth orientation is unavailable.', error));
    const second = Math.floor(timestamp / 1000);
    if (earthEngine && earthRotationSecond !== second) {
      earthMatrix = multiplyMatrices(
        astronomyView,
        astronomy.earthRotation(earthEngine, new Date(second * 1000)),
      );
      earthRotationSecond = second;
    }
    return earthMatrix;
  }

  function paintAstronomyLabels(options) {
    const { astronomy, width, height, size, viewMatrix, showEarth } = options;
    const { bodyRadius, bodyVisible, projectBody } = window.JarvisAstronomy;
    const locale = window.HlasI18n?.language;
    const previous = lastAstronomyFrame;
    if (
      !astronomyLabels.children.length ||
      !previous ||
      previous.locale !== locale ||
      previous.astronomy.sunCentered !== astronomy.sunCentered
    ) {
      astronomyLabels.replaceChildren(
        ...astronomy.markers.map(({ name }) => {
          const label = document.createElement('span');
          label.className = 'jarvis-celestial-label';
          label.textContent = window.HlasI18n?.t(name) || name;
          return label;
        }),
      );
    }
    astronomyLabels.hidden = false;
    const labels = Array.from(astronomyLabels.children);
    const dimensions = labels.map((label) => [label.offsetWidth, label.offsetHeight]);
    const markers = astronomy.markers.map((body) => {
      const projected = projectBody(body.point, viewMatrix, size, astronomy);
      if (!projected) return null;
      const [x, y, depth] = projected;
      const cx = x + width / 2 + pan.x;
      const cy = y + height / 2 + pan.y;
      const radius = bodyRadius(body, size, depth, astronomy.sunCentered);
      const visible =
        cx + radius >= 0 &&
        cx - radius <= width &&
        cy + radius >= 0 &&
        cy - radius <= height &&
        bodyVisible(x, y, depth, size, showEarth);
      return visible ? [cx, cy, radius] : null;
    });
    const occupied = markers.filter(Boolean).map(([x, y, radius]) => {
      const padding = radius + 2;
      return [x - padding, y - padding, x + padding, y + padding];
    });
    if (showEarth) {
      const x = width / 2 + pan.x;
      const y = height / 2 + pan.y;
      const limb = window.JarvisMath.planetLimbRadius * size;
      occupied.push([x - limb, y - limb, x + limb, y + limb]);
    }
    markers.forEach((marker, index) => {
      const label = labels[index];
      if (!marker) {
        label.style.visibility = 'hidden';
        return;
      }
      const [cx, cy, radius] = marker;
      const [labelWidth, labelHeight] = dimensions[index];
      const gap = radius + 4;
      const candidates = [
        [cx + gap, cy - labelHeight / 2],
        [cx - gap - labelWidth, cy - labelHeight / 2],
        [cx - labelWidth / 2, cy + gap],
        [cx - labelWidth / 2, cy - gap - labelHeight],
      ];
      const position = candidates.find(
        ([left, top]) =>
          left >= 0 &&
          top >= 0 &&
          left + labelWidth <= width &&
          top + labelHeight <= height &&
          !occupied.some(
            ([l, t, r, b]) => left < r && left + labelWidth > l && top < b && top + labelHeight > t,
          ),
      );
      label.style.visibility = position ? '' : 'hidden';
      if (position) {
        const [left, top] = position;
        label.style.transform = `translate(${left}px, ${top}px)`;
        occupied.push([left - 3, top - 2, left + labelWidth + 3, top + labelHeight + 2]);
      }
    });
  }

  function updateAstronomyFrame(options) {
    const { astronomy, width, height, ratio, size, showEarth, showEffects } = options;
    const next = {
      astronomy,
      width,
      height,
      ratio,
      size,
      showEarth,
      showEffects,
      view: viewMatrix,
      x: pan.x,
      y: pan.y,
      locale: window.HlasI18n?.language,
    };
    if (Object.keys(next).every((key) => lastAstronomyFrame?.[key] === next[key])) return false;
    paintAstronomyLabels(options);
    lastAstronomyFrame = next;
    return true;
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
    const defaultSize = Math.min(width, height) * 0.94;
    const show = showSolarSystem() || sunViewSelected;
    const showEarth = showGlobe();
    const effects = showEffects();
    if (show && window.JarvisAstronomy) loadAstronomy();
    const timestamp = Date.now();
    const astronomy = show ? astronomyModel?.at(timestamp, sunViewSelected) : null;
    const selected =
      showEarth && (!standalone || workspaceSatellites) ? (satellites?.bands ?? []) : [];
    const satelliteFrame = satelliteLayer?.at(timestamp, selected);
    if (satelliteStatus) {
      const message = selected.length ? satelliteLayer.status(timestamp, satelliteFrame) : '';
      const text = window.HlasI18n?.t(message) || message;
      if (satelliteStatus.textContent !== text) satelliteStatus.textContent = text;
      satelliteStatus.hidden = !message;
    }
    const size = defaultSize * zoom;
    if (astronomyError) astronomyError.hidden = !show || !astronomyFailed;
    let sky, astronomyChanged;
    if (astronomy) {
      sky = {
        astronomy,
        width,
        height,
        ratio,
        size,
        pan,
        viewMatrix: multiplyMatrices(viewMatrix, astronomyView),
        showEarth,
        showEffects: effects,
      };
      astronomyChanged = updateAstronomyFrame(sky);
    } else {
      lastAstronomyFrame = null;
      if (astronomyLabels) astronomyLabels.hidden = true;
    }
    if (!astronomy?.sunCentered || effects || astronomyChanged) {
      paintScene(width, height, ratio, size, sky, timestamp, satelliteFrame);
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
    if (label && !standalone) {
      const text = window.HlasI18n?.t(state) || state;
      if (label.textContent !== text) label.textContent = text;
    }
  }
  function paintScene(width, height, ratio, size, sky, timestamp, satelliteFrame) {
    const showEarth = showGlobe();
    const effects = showEffects();
    const showBorders = showEarth && zoom >= 2;
    const magneticOpacity =
      showEarth && (!standalone || workspaceMagnetic) ? clamp((2 - zoom) / 0.8) : 0;
    const planetMatrix = showEarth ? planetMatrixAt(timestamp) : defaultPlanetMatrix;
    loadBorders(showBorders);
    if (magneticOpacity > 0) loadMagneticLines();
    lastOptions = {
      phase,
      planetMatrix,
      viewMatrix,
      inputLevel,
      outputLevel,
      pixelScale: size,
      showEarth,
      showEffects: effects,
      showBorders,
      magneticOpacity,
      satelliteFrame,
    };
    if (gpu) {
      if (showBorders && scene.borders) gpu.setBorders(scene.borders);
      if (magneticOpacity > 0 && scene.magneticLines) gpu.setMagneticLines(scene.magneticLines);
      gpu.render({
        width,
        height,
        ratio,
        size,
        pan,
        phase,
        planetMatrix,
        viewMatrix,
        inputLevel,
        outputLevel,
        glow: glowIntensity,
        voice: glowAnimation.voice,
        showEarth,
        showEffects: effects,
        showBorders,
        magneticOpacity,
        satelliteFrame,
        astronomy: sky?.astronomy,
        astronomyMatrix: sky?.viewMatrix,
      });
    } else {
      paintCanvas(width, height, ratio, size, sky);
    }
    const showMapDetails = showEarth && interactive() && zoom >= 2;
    mapLabels?.paint({
      width,
      height,
      size,
      zoom,
      pan,
      viewMatrix,
      planetMatrix,
      showMapDetails,
      showLabels: showEarth,
      showEarth,
    });
  }
  function paintCanvas(width, height, ratio, size, sky) {
    if (sky) window.JarvisAstronomy.paintAstronomy(painter, sky);
    painter.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!sky) painter.clearRect(0, 0, width, height);
    painter.translate(width / 2 + pan.x, height / 2 + pan.y);
    painter.scale(size, size);
    if (lastOptions.showEffects) paintCanvasGlow();
    scene.render(painter, lastOptions);
    if (lastOptions.satelliteFrame) {
      satellites.paintSatellites(
        painter,
        lastOptions.satelliteFrame,
        multiplyMatrices(lastOptions.viewMatrix, lastOptions.planetMatrix),
        size,
        lastOptions.showEarth,
      );
    }
  }
  function paintCanvasGlow() {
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
  }
  function running() {
    return (
      enabled &&
      visible &&
      !disposed &&
      !contextLost &&
      !document.hidden &&
      (standalone || document.getElementById('avatarEnabled')?.checked !== false) &&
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
      if (!sunViewSelected || showEffects()) animateGlobe(dt);
      paint();
    }
    frame = requestAnimationFrame(tick);
  }
  function animateGlobe(dt) {
    const smoothing = 1 - Math.exp(-dt * 16);
    if (showEffects()) {
      inputLevel += (microphoneLevel() - inputLevel) * smoothing;
      outputLevel += (speechLevel() - outputLevel) * smoothing;
      glowIntensity = glowAnimation.sample(
        dt,
        Math.max(inputLevel, outputLevel),
        reducedMotion?.matches,
      );
    } else inputLevel = outputLevel = 0;
    const effectSpeed = 0.38 + inputLevel * 0.65 + outputLevel * 0.65;
    if (!reducedMotion?.matches) phase += dt * effectSpeed;
  }
  function wake() {
    if (!interactive()) mapLabels?.hide();
    if (canvas.hidden || disposed) mapLabels?.close();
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
      lastAstronomyFrame = null;
      if (astronomyLabels) astronomyLabels.hidden = true;
      if (astronomyError) astronomyError.hidden = true;
      if (satelliteStatus) satelliteStatus.hidden = true;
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
        if (showGlobe()) loadEarthDetail();
        gpuContext = gpu.gl;
        contextControl = gpuContext.getExtension('WEBGL_lose_context');
      } else painter = canvas.getContext('2d');
    }
    if (!gpu && !painter) return;
    if (showEffects()) connect();
    else disconnect();
    if (frame === null) {
      lastTime = performance.now() - 1000 / 30;
      frame = requestAnimationFrame(tick);
    }
  }
  function releaseGraphics() {
    gpu?.dispose();
    gpu = null;
    satelliteLayer?.dispose();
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
    mount(container, mode, layers) {
      standalone = true;
      if (stage !== container) {
        stage = container;
        stage.append(...displayNodes);
      }
      visible = true;
      this.setMode(mode, layers);
      this.setActive(true);
    },
    zoomBy(factor) {
      zoom = clampZoom(zoom * factor);
      wake();
    },
    setMode(mode, layers = {}) {
      workspaceSun = mode === 'solar';
      workspaceMagnetic = layers.magnetic ?? mode === 'magnetic';
      workspaceSatellites = layers.satellites ?? mode === 'satellites';
      workspaceSolarSystem = layers.solarSystem ?? true;
      if (!workspaceSatellites || workspaceSun) satelliteLayer?.dispose();
      updateSolarSystemSettings();
    },
    snapshot() {
      return structuredClone({ viewMatrix, pan, zoom, alternateView, sunViewSelected });
    },
    restore(snapshot) {
      ({ viewMatrix, pan, zoom, alternateView } = structuredClone(snapshot));
      if (snapshot.sunViewSelected !== sunViewSelected) {
        const previous = { viewMatrix, pan, zoom };
        ({ viewMatrix, pan, zoom } = alternateView);
        alternateView = previous;
      }
      wake();
    },
    setActive(value) {
      if (enabled === value) return;
      enabled = value;
      if (value && !earthEngine) earthEngineRequest = null;
      canvas.hidden =
        !value || (!standalone && document.getElementById('avatarEnabled')?.checked === false);
      void refreshProfileLocation();
      if (!value) release({});
      inputLevel = outputLevel = 0;
      glowAnimation.reset();
      glowIntensity = 1;
      if (value && showGlobe()) loadEarth();
      if (latestClip) void loadClip(latestClip);
      wake();
    },
    reset() {
      release({});
      viewMatrix = defaultView;
      zoom = 1;
      pan = { x: 0, y: 0 };
      drag = null;
      wake();
    },
    hitTest(x, y) {
      if (!running()) return false;
      const rect = canvas.getBoundingClientRect();
      const size = Math.min(rect.width, rect.height) * 0.94 * zoom;
      if (lastAstronomyFrame) {
        const { astronomy, showEarth } = lastAstronomyFrame;
        const { bodyRadius, bodyVisible, projectBody } = window.JarvisAstronomy;
        const matrix = multiplyMatrices(viewMatrix, astronomyView);
        const px = x - rect.left - rect.width / 2 - pan.x;
        const py = y - rect.top - rect.height / 2 - pan.y;
        const hit = astronomy.markers.some((body) => {
          const projected = projectBody(body.point, matrix, size, astronomy);
          if (!projected) return false;
          const [bx, by, depth] = projected;
          return (
            bodyVisible(bx, by, depth, size, showEarth) &&
            Math.hypot(px - bx, py - by) <=
              Math.max(8, bodyRadius(body, size, depth, astronomy.sunCentered))
          );
        });
        if (hit) return true;
      }
      const dx = (x - rect.left - rect.width / 2 - pan.x) / size,
        dy = (y - rect.top - rect.height / 2 - pan.y) / size;
      const distance = Math.hypot(dx, dy);
      const showEarth = showGlobe();
      const effects = showEffects();
      if (
        gpu &&
        lastOptions &&
        effects &&
        (!showEarth || distance > window.JarvisMath.planetLimbRadius) &&
        distance <= 0.65
      ) {
        const now = performance.now();
        // Build CPU picking geometry only on pointer queries, never in the render loop.
        if (now - lastHitFrame > 100) {
          const { phase, inputLevel, outputLevel, pixelScale } = lastOptions;
          scene.buildEffects(lastOptions.viewMatrix, phase, inputLevel, outputLevel, pixelScale);
          lastHitFrame = now;
        }
      }
      return scene.hitTest(dx, dy, showEarth, effects);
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
  for (const id of ['browserLocation', 'staticLocation']) {
    document.getElementById(id)?.addEventListener('change', refreshProfileLocation);
  }
  effectsSetting?.addEventListener('change', () => {
    lastHitFrame = -Infinity;
    wake();
  });
  let globeVisible = showGlobe();
  function updateSolarSystemSettings() {
    const sun = standalone ? workspaceSun : Boolean(sunSetting?.checked);
    if (sun !== sunViewSelected) {
      sunViewSelected = sun;
      release({});
      const previous = { viewMatrix, pan, zoom };
      ({ viewMatrix, pan, zoom } = alternateView);
      alternateView = previous;
      lastHitFrame = -Infinity;
      lastAstronomyFrame = null;
    }
    const show = showGlobe();
    if (show !== globeVisible) {
      globeVisible = show;
      void refreshProfileLocation();
      lastHitFrame = -Infinity;
      lastAstronomyFrame = null;
      if (!show) {
        mapLabels?.close();
        mapLabels?.hide();
      }
      if (show && enabled) {
        loadEarth();
        if (gpu) loadEarthDetail();
      }
      if (magneticFailed) {
        magneticRequest = null;
        magneticFailed = false;
      }
    }
    if (!showSolarSystem() && !sun && astronomyFailed) {
      astronomyRequest = null;
      astronomyFailed = false;
    }
    wake();
  }
  solarSystemSetting?.addEventListener('change', updateSolarSystemSettings);
  sunSetting?.addEventListener('change', updateSolarSystemSettings);
  window.addEventListener('hlas:display-settings', updateSolarSystemSettings);
  updateSolarSystemSettings();
  function startDrag(event) {
    if (!interactive() || ![0, 2].includes(event.button) || drag) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pan: event.button === 2 };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  }
  canvas.addEventListener('pointerdown', startDrag);
  mapLabels?.layer.addEventListener('pointerdown', (event) => {
    if (event.button === 2) startDrag(event);
  });
  function rotateView(x, y, z) {
    // Apply each gesture around the screen axes, even when the globe is facing away.
    viewMatrix = multiplyMatrices(rotationMatrix(x, y, z), viewMatrix);
  }
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (drag.pan) {
      pan.x += dx;
      pan.y += dy;
    } else if (event.shiftKey) rotateView(0, 0, dx * 0.008);
    else rotateView(-dy * 0.008, dx * 0.008, 0);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function release(event) {
    if (!drag || (event.pointerId !== undefined && drag.id !== event.pointerId)) return;
    const id = drag.id;
    drag = null;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(name, release);
  function preventContextMenu(event) {
    if (interactive()) event.preventDefault();
  }
  canvas.addEventListener('contextmenu', preventContextMenu);
  mapLabels?.layer.addEventListener('contextmenu', preventContextMenu);
  window.addEventListener('blur', release);
  function zoomWithWheel(event) {
    if (!interactive()) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    const nextZoom = clampZoom(zoom * Math.exp(-delta * 0.001));
    const change = 1 - nextZoom / zoom;
    const rect = canvas.getBoundingClientRect();
    pan.x += (event.clientX - rect.left - rect.width / 2 - pan.x) * change;
    pan.y += (event.clientY - rect.top - rect.height / 2 - pan.y) * change;
    zoom = nextZoom;
  }
  canvas.addEventListener('wheel', zoomWithWheel, { passive: false });
  mapLabels?.layer.addEventListener('wheel', zoomWithWheel, { passive: false });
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
      return;
    }
    if (event.key === 'Home') (window.HlasAstronomy ?? window.HlasJarvis).reset();
    else if (event.key === 'ArrowLeft') rotateView(0, -0.1, 0);
    else if (event.key === 'ArrowRight') rotateView(0, 0.1, 0);
    else if (event.key === 'ArrowUp') rotateView(-0.1, 0, 0);
    else if (event.key === 'ArrowDown') rotateView(0.1, 0, 0);
    else zoom = clampZoom(zoom * (event.key === '-' ? 0.9 : 1.1));
  });
  document.getElementById('avatarEnabled')?.addEventListener('change', () => {
    canvas.hidden = !enabled || (!standalone && !document.getElementById('avatarEnabled').checked);
    void refreshProfileLocation();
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
      if (standalone) return;
      visible = entry.isIntersecting;
      wake();
    }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('hlas:resource-state', wake);
  window.addEventListener('hlas:desktop-mode', wake);
  window.addEventListener('pagehide', () => {
    disposed = true;
    profileLocationRequest?.abort();
    microphone = null;
    colorObserver.disconnect();
    wake();
  });
})();
