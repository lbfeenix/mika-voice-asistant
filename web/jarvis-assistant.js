(() => {
  'use strict';
  window.HlasAstronomy = window.HlasJarvis;
  const canvas = document.getElementById('jarvisAssistant');
  const player = document.getElementById('speechPlayer');
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let thinking = false,
    listening = false,
    lastPaint = 0,
    startedAt = null;
  let active = false,
    frame = null,
    microphone,
    input,
    latestClip,
    clip,
    version = 0;
  const bins = 24;
  const microphoneSpectrum = new Uint8Array(256);
  function disconnect() {
    input?.source.disconnect();
    input?.analyser.disconnect();
    input = null;
  }
  function connect() {
    if (!active || !microphone || input) return;
    if (microphone.context.state === 'closed') return;
    const source = microphone.context.createMediaStreamSource(microphone.stream);
    const analyser = microphone.context.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    input = { source, analyser };
  }
  function spectrum() {
    const values = new Array(bins).fill(0);
    if (!input || microphone.context.state !== 'running') return values;
    input.analyser.getByteFrequencyData(microphoneSpectrum);
    for (let i = 0; i < bins; i++) {
      const start = Math.floor(2 ** ((i * 7) / bins));
      const end = Math.floor(2 ** (((i + 1) * 7) / bins)) + 1;
      values[i] = Math.max(...microphoneSpectrum.subarray(start, end)) / 255;
    }
    return values;
  }
  function output() {
    const empty = { level: 0, spectrum: [] };
    if (player.paused || player.ended || player.muted) return empty;
    const streamed = window.HlasSpeech?.streamFrame?.();
    const current = streamed?.clip ?? clip;
    const time = streamed?.time ?? player.currentTime;
    if (!current || (streamed && !streamed.playing)) return empty;
    return {
      level: window.AvatarLipSync.sample(current, time, true) * player.volume,
      spectrum: (window.AvatarLipSync.spectrum?.(current, time) ?? []).map(
        (value) => value * player.volume,
      ),
    };
  }
  const radians = Math.PI / 180;
  const progress = (seconds, start, duration) =>
    Math.max(0, Math.min(1, (seconds - start) / duration));

  let peakLevel = 0;
  let peakTime = 0;
  function speechGlow(level, now) {
    // Hold each peak through short pauses, then fade smoothly in real time.
    const fade = progress(now, peakTime + 120, 1100);
    const remaining = peakLevel * (1 - fade * fade * (3 - 2 * fade));
    if (level < remaining) return remaining;
    peakLevel = level;
    peakTime = now;
    return level;
  }

  const layers = new Map();
  let layerKey;

  function brushes(ctx, hue) {
    const tint = (alpha, light = 68) => `hsla(${hue}, 95%, ${light}%, ${alpha})`;
    function arc(r, start, end, width, opacity, light = 68) {
      ctx.strokeStyle = tint(opacity, light);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(0, 0, r, start * radians, end * radians);
      ctx.stroke();
    }
    function segments(r, start, step, count, width, height, opacity, filled) {
      ctx.save();
      ctx.rotate(start * radians);
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        ctx.rect(r - height / 2, -width / 2, height, width);
        ctx.rotate(step * radians);
      }
      if (filled) {
        ctx.fillStyle = tint(opacity);
        ctx.fill();
      } else {
        ctx.strokeStyle = tint(opacity);
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }
      ctx.restore();
    }

    return { arc, segments, tint };
  }

  function drawDial(seconds, radius, hue, level, ratio) {
    ctx.save();
    // The reference dial has a 448-unit diameter.
    const scale = radius / 224;
    ctx.scale(scale, scale);
    const time = Math.max(0, seconds - 2);
    const live = brushes(ctx, hue);
    const { tint } = live;
    const key = `${radius}:${hue}:${ratio}`;
    if (key !== layerKey) {
      layers.clear();
      layerKey = key;
    }

    // Only the startup sweep changes the geometry. Rotate finished rings as bitmaps.
    function layer(name, extent, angle, opacity, draw) {
      if (!opacity) return;
      ctx.save();
      ctx.rotate(angle);
      ctx.globalAlpha = opacity;
      const blur = radius * (name === 'core' ? 0.038 : 0.024);
      if (seconds < 2) {
        ctx.shadowColor = tint(0.65, 53);
        ctx.shadowBlur = blur;
        draw(live);
      } else {
        let image = layers.get(name);
        if (!image) {
          // Extents include padding for the shadow in dial units.
          const half = Math.ceil(extent * scale * ratio);
          image = new OffscreenCanvas(2 * half, 2 * half);
          const surface = image.getContext('2d');
          surface.translate(half, half);
          surface.scale(scale * ratio, scale * ratio);
          surface.shadowColor = tint(0.65, 53);
          surface.shadowBlur = blur;
          draw(brushes(surface, hue));
          layers.set(name, image);
        }
        const size = image.width / (scale * ratio);
        ctx.drawImage(image, -size / 2, -size / 2, size, size);
      }
      ctx.restore();
    }

    const flash = progress(seconds, 0.25, 0.35) * (1 - progress(seconds, 0.6, 0.32));
    if (flash > 0) {
      const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, 155 * flash);
      flare.addColorStop(0, tint(flash, 99));
      flare.addColorStop(0.1, tint(flash, 88));
      flare.addColorStop(0.33, tint(flash * 0.5, 53));
      flare.addColorStop(1, tint(0, 45));
      ctx.fillStyle = flare;
      ctx.fillRect(-155, -155, 310, 310);
      ctx.save();
      ctx.scale(2.2, 0.04);
      ctx.fillRect(-155, -155, 310, 310);
      ctx.restore();
    }

    const sweep = progress(seconds, 0.78, 0.43);
    layer(
      'rim',
      250,
      (time * 9 - (1 - sweep) * 55) * radians,
      progress(seconds, 0.65, 0.28),
      ({ arc, segments }) => {
        arc(223, 0, 360, 1.4, 0.49);
        arc(223, -43, -43 + 145 * sweep, 7, 0.92);
        arc(223, -97, -84, 7, 0.88);
        arc(223, -141, -129, 6, 0.72);
        segments(223, -64, 5, 3, 17, 7, 0.95, true);
        segments(212, 26, 7, 14, 2, 3, 0.65, true);
      },
    );

    layer('outer', 225, -time * 6 * radians, progress(seconds, 0.87, 0.35), ({ arc, segments }) => {
      arc(202, -69, 130, 1.3, 0.57);
      arc(202, 136, 231, 1.3, 0.5);
      segments(189, 23, 4.7, 10, 7, 6, 0.79, true);
      segments(189, 160, 5, 13, 2, 3, 0.58, true);
      arc(172, 0, 360, 1.1, 0.33);
      arc(172, -97, -69, 9, 0.33, 54);
      arc(172, 116, 144, 9, 0.35, 54);
      arc(172, 277, 364, 2, 0.75);
      arc(172, 118, 181, 2, 0.71);
      segments(159, -13, 5, 16, 2, 3, 0.61, true);
    });

    layer('fixed', 145, 0, progress(seconds, 0.9, 0.23), ({ segments }) => {
      segments(124, 156, 3.8, Math.floor(19 * progress(seconds, 0.86, 0.25)), 6, 10, 0.98, true);
    });

    layer('inner', 165, time * 4 * radians, progress(seconds, 1.08, 0.35), ({ arc, segments }) => {
      arc(144, 0, 360, 1, 0.36);
      arc(144, -47, 7, 3.2, 0.79);
      arc(144, 76, 105, 3.2, 0.97);
      arc(144, 173, 203, 3.2, 0.87);
      segments(124, -90, 6.7, 16, 8, 11, 0.75, false);
      segments(124, 68, 5.2, 14, 5, 7, 0.89, false);
    });
    layer(
      'ticks',
      175,
      -time * 11 * radians,
      progress(seconds, 1.32, 0.45),
      ({ arc, segments }) => {
        arc(153, -130, -40, 1.6, 0.83);
        segments(151, -130, 1.5, 61, 1.3, 4, 0.83, true);
        arc(108, 0, 360, 1.4, 0.92);
        segments(112, 0, 3, 120, 1.4, 4, 0.86, true);
        segments(112, 0, 18, 20, 1.5, 9, 0.94, true);
      },
    );

    const core = progress(seconds, 1.48, 0.45);
    layer('core', 125, time * 19 * radians, core, ({ arc }) => {
      arc(90, -90, -90 + 360 * core, 2.8, 1, 76);
      arc(90, -90, -90 + 58 * core, 6, 1);
      arc(90, 90, 90 + 29 * core, 6, 1);
      arc(90, 160, 160 + 32 * core, 9, 1);
      arc(90, 229, 229 + 31 * core, 5, 1);
    });
    ctx.shadowColor = tint(0.65, 53);
    ctx.shadowBlur = radius * 0.038;
    ctx.globalAlpha = progress(seconds, 1.55, 0.35);
    ctx.fillStyle = tint(1, 81 + level * 14);
    // The wordmark scales with the dial geometry, including in the miniature view.
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const name = document.getElementById('assistantName')?.value.trim();
    if (name) ctx.fillText(Array.from(name.toUpperCase()).join('.'), 0, 2, 106);
    ctx.restore();
  }
  function paint(now) {
    frame = null;
    if (!active || canvas.hidden || document.hidden || window.HlasResources?.active) return;
    if (
      document.getElementById('avatarLimitFps')?.checked !== false &&
      now - lastPaint < 1000 / 30
    ) {
      frame = requestAnimationFrame(paint);
      return;
    }
    lastPaint = now;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) {
      frame = requestAnimationFrame(paint);
      return;
    }
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const color =
      getComputedStyle(document.documentElement).getPropertyValue('--hue').trim() || '188';
    const s = output();
    const glow = speechGlow(s.level, now);
    const user = spectrum();
    const radius = Math.min(width * 0.35, height * 0.27);
    const cx = width / 2,
      cy = height * 0.42;
    startedAt ??= now;
    const seconds = reduced.matches ? 2 : (now - startedAt) / 1000;
    const phase = reduced.matches ? 0 : seconds / 1.8;
    ctx.save();
    ctx.translate(cx, cy);
    if (glow > 0) {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.4);
      gradient.addColorStop(0, `hsla(${color}, 85%, 55%, ${glow * 0.38})`);
      gradient.addColorStop(1, `hsla(${color}, 85%, 55%, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(-radius * 1.4, -radius * 1.4, radius * 2.8, radius * 2.8);
      for (let i = 0; i < 3; i++) {
        const travel = (phase + i / 3) % 1;
        ctx.strokeStyle = `hsla(${color}, 90%, 65%, ${glow * (1 - travel)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (0.25 + 1.15 * travel), 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    drawDial(seconds, radius, color, glow, ratio);
    ctx.restore();
    const axis = height * (5 / 6);
    const spectrumWidth = radius * 0.72;
    const peak = radius * 0.048;
    const barWidth = spectrumWidth / bins;
    ctx.fillStyle = `hsl(${color}, 75%, 65%)`;
    for (let i = 0; i < bins; i++) {
      const x = cx - spectrumWidth / 2 + (i + 0.08) * barWidth;
      const upper = (s.spectrum[i] || 0) * peak;
      const lower = user[i] * peak;
      ctx.fillRect(x, axis - upper, barWidth * 0.84, upper);
      ctx.fillRect(x, axis, barWidth * 0.84, lower);
    }
    const status = document.getElementById('avatarState');
    const text =
      !player.paused && !player.ended
        ? 'I am speaking'
        : thinking
          ? 'Preparing response'
          : listening
            ? 'Listening is on'
            : 'I am here';
    const translated = window.HlasI18n?.t(text) ?? text;
    if (status && status.textContent !== translated) status.textContent = translated;
    frame = requestAnimationFrame(paint);
  }
  function wake() {
    canvas.hidden = !active || !document.getElementById('avatarEnabled').checked;
    if (canvas.hidden || document.hidden || window.HlasResources?.active) {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      layers.clear();
      peakLevel = 0;
      disconnect();
      canvas.width = canvas.height = 1;
    } else {
      connect();
      if (frame === null) frame = requestAnimationFrame(paint);
    }
  }
  async function loadClip(detail) {
    const current = ++version;
    clip = null;
    if (!active || detail?.streaming || !detail?.blob) return;
    try {
      const decoded = window.AvatarLipSync?.envelope(await detail.blob.arrayBuffer());
      if (current === version) clip = decoded;
    } catch (error) {
      console.debug('Speech spectrum unavailable:', error.message);
    }
  }
  window.HlasJarvis = {
    setActive(value) {
      if (value && !active) startedAt = null;
      active = value;
      if (value) void loadClip(latestClip);
      wake();
    },
    reset() {},
    hitTest(x, y) {
      if (canvas.hidden) return false;
      const rect = canvas.getBoundingClientRect();
      return (
        Math.hypot(x - rect.left - rect.width / 2, y - rect.top - rect.height * 0.42) <=
        Math.min(rect.width * 0.35, rect.height * 0.27)
      );
    },
    attachMicrophone(context, stream) {
      disconnect();
      microphone = { context, stream };
      wake();
    },
    detachMicrophone(stream) {
      if (microphone?.stream === stream) {
        disconnect();
        microphone = null;
      }
    },
  };
  window.addEventListener('hlas:chat-state', ({ detail }) => {
    thinking = !!detail.busy && !detail.localCommand;
  });
  window.addEventListener('hlas:listener-start', () => {
    listening = true;
  });
  window.addEventListener('hlas:listener-stop', () => {
    listening = false;
  });
  document.getElementById('avatarEnabled').addEventListener('change', wake);
  window.addEventListener('hlas:resource-state', wake);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('hlas:speech-clip', ({ detail }) => {
    latestClip = detail;
    void loadClip(detail);
  });
})();
