(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const FOCAL = 2.4;
  const PLANET_RADIUS = 0.155 * 0.75;
  const LIMB_DEPTH = (PLANET_RADIUS * PLANET_RADIUS) / FOCAL;
  const LIMB_RADIUS = PLANET_RADIUS / Math.sqrt(1 - (PLANET_RADIUS / FOCAL) ** 2);
  const MAGNETIC_LINE_OPACITY = 0.125;
  const DEFAULT_LONGITUDE = (14.42076 * Math.PI) / 180;
  const DEPTH_STEP = 0.012;
  const clamp = (value) => Math.max(0, Math.min(1, value));

  function noiseValue(cell, step, seed) {
    let value = Math.imul(cell + 1, 0x9e3779b1) ^ Math.imul(step + 101, 0x85ebca6b) ^ seed;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }
  function angularNoise(angle, time, seed, sectors = 47) {
    const position = (angle / TAU) * sectors;
    const first = Math.floor(position),
      blend = position - first;
    const sample = (index) => {
      const cell = ((index % sectors) + sectors) % sectors;
      const clock = time * 9 + noiseValue(cell, 0, seed) * 2;
      const step = Math.floor(clock);
      const transition = clamp((clock - step - 0.12) / 0.36);
      const a = noiseValue(cell, step, seed),
        b = noiseValue(cell, step + 1, seed);
      return (a + (b - a) * transition) * 2 - 1;
    };
    return sample(first) * (1 - blend) + sample(first + 1) * blend;
  }
  function ringWave(angle, time, ribbon, voiceBlend) {
    const quiet =
      voiceBlend < 1
        ? Math.sin(angle * 3 + time * 0.85 + ribbon * 0.6) * 0.5 +
          Math.sin(angle * 5 - time * 0.6 + ribbon * 0.95) * 0.28 +
          Math.sin(angle * 8 + time * 0.4 + ribbon * 0.35) * 0.18
        : 0;
    const speaking =
      voiceBlend > 0
        ? Math.sin(angle * 29 + time * 0.85 + ribbon * 0.6) * 0.5 +
          Math.sin(angle * 47 - time * 0.6 + ribbon * 0.95) * 0.28 +
          Math.sin(angle * 73 + time * 0.4 + ribbon * 0.35) * 0.18
        : 0;
    return quiet * (1 - voiceBlend) + speaking * voiceBlend;
  }

  function rotationMatrix(x, y, z) {
    const sx = Math.sin(x),
      cx = Math.cos(x),
      sy = Math.sin(y),
      cy = Math.cos(y),
      sz = Math.sin(z),
      cz = Math.cos(z);
    return [
      cz * cy,
      cz * sy * sx - sz * cx,
      cz * sy * cx + sz * sx,
      sz * cy,
      sz * sy * sx + cz * cx,
      sz * sy * cx - cz * sx,
      -sy,
      cy * sx,
      cy * cx,
    ];
  }
  function transform(matrix, point) {
    const [x, y, z] = point;
    return [
      matrix[0] * x + matrix[1] * y + matrix[2] * z,
      matrix[3] * x + matrix[4] * y + matrix[5] * z,
      matrix[6] * x + matrix[7] * y + matrix[8] * z,
    ];
  }
  function multiplyMatrices(left, right) {
    return right.map((_, index) => {
      const row = index - (index % 3);
      const column = index % 3;
      return (
        left[row] * right[column] +
        left[row + 1] * right[column + 3] +
        left[row + 2] * right[column + 6]
      );
    });
  }
  function perspectiveScale(depth) {
    return FOCAL / (FOCAL - depth);
  }
  const defaultPlanetMatrix = rotationMatrix(0, -DEFAULT_LONGITUDE, 0);
  function geographicPoint(longitude, latitude) {
    const lon = (longitude * Math.PI) / 180;
    const lat = (latitude * Math.PI) / 180;
    return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  }
  function project(point) {
    const factor = perspectiveScale(point[2]);
    return [point[0] * factor, point[1] * factor, point[2]];
  }
  function occlusionRadius(depth) {
    if (depth >= PLANET_RADIUS) return 0;
    if (depth <= LIMB_DEPTH) return LIMB_RADIUS;
    return (Math.sqrt(PLANET_RADIUS ** 2 - depth ** 2) * FOCAL) / (FOCAL - depth);
  }
  function circumferenceLight(angle, time) {
    return (
      0.42 +
      Math.max(0, Math.cos(angle - time * 0.85 - 0.4)) ** 24 * 1.65 +
      Math.max(0, Math.cos(angle + time * 0.63 - 2.7)) ** 12 * 1.2 +
      Math.max(0, Math.cos(angle - time * 0.47 - 4.8)) ** 18 * 1.45
    );
  }

  const guides = [
    { radius: 0.205, depth: 0.012, speed: 0.045, alpha: 0.3, interval: 64, visible: 58 },
    { radius: 0.245, depth: -0.018, speed: -0.028, alpha: 0.24, interval: 192, visible: 192 },
    { radius: 0.365, depth: 0.018, speed: 0.018, alpha: 0.32, interval: 96, visible: 84 },
    { radius: 0.465, depth: -0.014, speed: -0.016, alpha: 0.26, interval: 48, visible: 45 },
  ];
  // Keep the microphone, speech, guides and cube ring in separate planes around the planet.
  const ringPlanes = [
    [0.66, 0, 0],
    [-0.88, 0.44, 0.98],
    [0.42, 0.91, -0.2],
    [-0.74, -0.83, 0.42],
    [1.05, 0.21, 0.5],
    [-0.3, 1.1, -0.58],
    [-0.26, 0.28, 0.1],
  ].map(([x, y, z]) => rotationMatrix(x, y, z));
  const cubePlane = ringPlanes.length - 1;

  class JarvisGlow {
    constructor(random = Math.random) {
      this.random = random;
      this.idle = this.from = 1;
      this.target = 0.9 + random() * 0.2;
      this.duration = 7 + random() * 7;
      this.elapsed = 0;
      this.voice = 0;
    }
    reset() {
      this.voice = 0;
    }
    sample(dt, activity, reducedMotion = false) {
      if (!reducedMotion) {
        this.elapsed += dt;
        const progress = clamp(this.elapsed / this.duration);
        const blend = progress * progress * (3 - 2 * progress);
        this.idle = this.from + (this.target - this.from) * blend;
        if (progress === 1) {
          this.from = this.idle;
          this.target = 0.9 + this.random() * 0.2;
          this.duration = 7 + this.random() * 7;
          this.elapsed = 0;
        }
      }
      const target = clamp(activity) ** 1.3;
      const duration = target > this.voice ? 0.14 : 0.5;
      this.voice += (target - this.voice) * (1 - Math.exp(-dt / duration));
      return this.idle + this.voice * 2.2;
    }
  }

  class JarvisScene {
    constructor(random = Math.random) {
      this.coastlines = null;
      this.borders = null;
      this.magneticLines = null;
      this.hits = [];
      this.angles = Array.from({ length: 180 }, (_, index) => {
        const angle = (index / 180) * TAU;
        return { angle, sin: Math.sin(angle), cos: Math.cos(angle) };
      });
      this.speechAngles = Array.from({ length: 384 }, (_, index) => {
        const angle = (index / 384) * TAU;
        return { angle, sin: Math.sin(angle), cos: Math.cos(angle) };
      });
      this.sphere = Array.from({ length: 15 }, (_, row) =>
        Array.from({ length: 29 }, (_, column) => {
          const latitude = (row / 14) * Math.PI,
            longitude = (column / 28) * TAU;
          return [
            Math.sin(latitude) * Math.sin(longitude),
            -Math.cos(latitude),
            Math.sin(latitude) * Math.cos(longitude),
          ];
        }),
      );
      this.particles = Array.from({ length: 1300 }, () => {
        const outer = random() < 0.8;
        return {
          outer,
          angle: random() * TAU,
          radius: (outer ? 0.405 : 0.285) + (random() + random() + random() - 1.2) * 0.055,
          depth: (random() + random() - 1) * 0.13,
          size: 0.001 + random() ** 2 * 0.0023,
          brightness: 0.14 + random() ** 2 * 0.5,
          speed: (random() - 0.5) * 0.1,
          flicker: 0.6 + random() * 1.5,
          offset: random() * TAU,
        };
      });
      this.noiseSeed = Math.floor(random() * 2 ** 32);
      const bands = [0.285, 0.405];
      this.particles.push(
        ...Array.from({ length: 1300 }, () => {
          const radius = bands[Math.floor(random() * bands.length)];
          return {
            outer: radius >= 0.335,
            angle: random() * TAU,
            radius: radius + (random() + random() + random() - 1.5) * 0.012,
            depth: (random() + random() - 1) * 0.035,
            size: 0.001 + random() ** 2 * 0.0023,
            brightness: 0.14 + random() ** 2 * 0.5,
            speed: (random() - 0.5) * 0.07,
            flicker: 0.6 + random() * 1.5,
            offset: random() * TAU,
          };
        }),
      );
    }
    setCoastlines(lines) {
      this.coastlines = lines;
    }
    buildEffects(matrix, phase, inputLevel, outputLevel, pixelScale) {
      const buckets = new Map();
      const hits = [];
      const orient = (plane, point) => transform(matrix, transform(ringPlanes[plane], point));
      const place = (plane, point) => project(orient(plane, point));
      const bucketFor = (depth) => {
        const index = Math.floor(depth / DEPTH_STEP);
        if (!buckets.has(index))
          buckets.set(index, { depth: index * DEPTH_STEP, lines: new Map(), faces: [], dots: [] });
        return buckets.get(index);
      };
      const line = (a, b, color, alpha, width, interactive = false) => {
        const depth = (a[2] + b[2]) / 2;
        const level = Math.max(1, Math.min(32, Math.round(clamp(alpha) * 32)));
        const key = `${color}/${level}/${width}`;
        const bucket = bucketFor(depth);
        if (!bucket.lines.has(key))
          bucket.lines.set(key, { color, alpha: level / 32, width, segments: [] });
        const segment = [a, b];
        bucket.lines.get(key).segments.push(segment);
        if (width >= 0.0011 || interactive) hits.push(segment);
      };
      const ring = (plane, radius, amount, time, layers, color) => {
        const ribbons = 3;
        const agitation = Math.max(0, (amount - 0.08) / 0.92) ** 0.75;
        const voiceBlend = Math.min(1, agitation * 4);
        const angles = agitation > 0 ? this.speechAngles : this.angles;
        // Spend the extra speech samples around the circumference rather than across the width.
        const steps = agitation > 0 ? 3 : Math.ceil(layers / ribbons);
        for (let ribbon = 0; ribbon < ribbons; ribbon++) {
          const vertices = [];
          const offset = ribbon - (ribbons - 1) / 2;
          const lighting = angles.map(({ angle }) =>
            circumferenceLight(angle, time + ribbon * 0.6),
          );
          const waves = angles.map(({ angle }) => ringWave(angle, time, ribbon, voiceBlend));
          const turbulence =
            agitation > 0
              ? angles.map(({ angle }) => ({
                  radial: angularNoise(angle, time * 1.15, this.noiseSeed + ribbon * 157, 79),
                  depth: angularNoise(
                    angle,
                    -time * 0.85,
                    this.noiseSeed + ribbon * 293 + 7109,
                    53,
                  ),
                }))
              : null;
          for (let layer = 0; layer < steps; layer++) {
            const across = layer / (steps - 1) - 0.5;
            vertices.push(
              angles.map(({ angle, sin, cos }, index) => {
                const noise = turbulence?.[index];
                const wave = waves[index];
                const width = 0.012 + Math.sin(angle * 4 - time * 0.3 + ribbon) * 0.003;
                const ripple =
                  ((1 - voiceBlend) * Math.sin(angle * 15 - time * 1.1 + ribbon * 1.5 + across) +
                    voiceBlend * Math.sin(angle * 61 - time * 1.1 + ribbon * 1.5 + across)) *
                  (0.0008 + amount * 0.002);
                const tremble =
                  (noise?.radial || 0) * (1 + across * 0.5) +
                  (noise?.depth || 0) * across * 0.3 +
                  Math.sin(angle * 31 + time * 26 + ribbon * 0.8 - across * 2.2) * 0.12;
                const r =
                  radius +
                  offset * (0.012 + agitation * 0.016) +
                  wave * (0.016 + amount * 0.034) +
                  across * width +
                  ripple +
                  tremble * agitation * 0.018;
                const z =
                  offset * 0.018 +
                  ((1 - voiceBlend) * Math.sin(angle * 3 + time * 0.7 + ribbon * 1.4) +
                    voiceBlend * Math.sin(angle * 23 + time * 0.7 + ribbon * 1.4)) *
                    (0.013 + amount * 0.025) +
                  across * 0.008 * Math.sin(angle * 4 - time * 0.4 + ribbon) +
                  Math.sin(angle * 10 - time + ribbon) * 0.002 +
                  ((noise?.depth || 0) * (1 - across * 0.4) +
                    Math.sin(angle * 23 + time * 21 + ribbon + across * 1.8) * 0.12) *
                    agitation *
                    0.018;
                return place(plane, [cos * r, sin * r, z]);
              }),
            );
          }
          for (let layer = 0; layer < steps; layer++) {
            const current = vertices[layer];
            const next = vertices[layer + 1];
            const boundary = layer === 0 || layer === steps - 1;
            for (let index = 0; index < angles.length; index++) {
              const end = (index + 1) % current.length;
              const light = lighting[index];
              const noise = turbulence?.[index];
              const fracture = noise ? clamp(0.45 + noise.radial * 0.85 + noise.depth * 0.35) : 0;
              const cohesion = 1 - agitation * fracture ** 2;
              const depthLight = 0.78 + clamp((current[index][2] + 0.45) / 0.9) * 0.32;
              line(
                current[index],
                current[end],
                boundary && light > 1.05 ? '112,240,255' : color,
                (boundary ? 0.78 + amount * 0.2 : 0.28 + amount * 0.1) *
                  light *
                  depthLight *
                  cohesion,
                boundary ? 0.0012 : 0.0008,
              );
              if (next && index % 2 === 0 && agitation * fracture < 0.48) {
                line(
                  current[index],
                  next[index],
                  color,
                  (0.22 + amount * 0.06) * light * depthLight,
                  0.0007,
                );
                line(
                  current[index],
                  next[end],
                  color,
                  (0.16 + amount * 0.04) * light * depthLight,
                  0.0006,
                );
              }
            }
          }
        }
      };
      ring(0, 0.405, inputLevel, phase, 14, '24,200,230');
      ring(1, 0.285, outputLevel, -phase * 1.2, 10, '52,219,244');

      for (let index = 0; index < guides.length; index++) {
        const guide = guides[index];
        const start = phase * guide.speed + index * 0.7;
        for (let segment = 0; segment < 192; segment++) {
          if (segment % guide.interval >= guide.visible) continue;
          const angle = (segment / 192) * TAU + start;
          const end = ((segment + 1) / 192) * TAU + start;
          const light = circumferenceLight(angle, phase * 0.4 + index);
          line(
            place(index + 2, [
              Math.cos(angle) * guide.radius,
              Math.sin(angle) * guide.radius,
              guide.depth,
            ]),
            place(index + 2, [
              Math.cos(end) * guide.radius,
              Math.sin(end) * guide.radius,
              guide.depth,
            ]),
            '105,214,245',
            guide.alpha * (0.8 + light * 0.25),
            1 / Math.max(1, pixelScale),
            true,
          );
        }
      }

      const cubeFaces = [
        { indices: [0, 3, 2, 1], normal: [0, 0, -1] },
        { indices: [4, 5, 6, 7], normal: [0, 0, 1] },
        { indices: [0, 1, 5, 4], normal: [0, -1, 0] },
        { indices: [3, 7, 6, 2], normal: [0, 1, 0] },
        { indices: [0, 4, 7, 3], normal: [-1, 0, 0] },
        { indices: [1, 2, 6, 5], normal: [1, 0, 0] },
      ];
      for (let index = 0; index < 96; index++) {
        const angle = (index / 96) * TAU + phase * 0.035;
        const cos = Math.cos(angle),
          sin = Math.sin(angle);
        const local = rotationMatrix(0, 0, angle);
        const center = [cos * 0.335, sin * 0.335, 0];
        const worldCenter = orient(cubePlane, center);
        const corners = [
          [-1, -1, -1],
          [1, -1, -1],
          [1, 1, -1],
          [-1, 1, -1],
          [-1, -1, 1],
          [1, -1, 1],
          [1, 1, 1],
          [-1, 1, 1],
        ].map((point) => {
          const offset = transform(
            local,
            point.map((value) => value * 0.0075),
          );
          return place(
            cubePlane,
            offset.map((value, axis) => value + center[axis]),
          );
        });
        const light = circumferenceLight(angle, phase * 0.7 + 1.9);
        const edges = new Set();
        for (const face of cubeFaces) {
          const normal = orient(cubePlane, transform(local, face.normal));
          const facing =
            normal[2] * FOCAL -
            normal.reduce((sum, value, axis) => sum + value * worldCenter[axis], 0);
          if (facing <= 1e-8) continue;
          const shade =
            0.3 + 0.7 * Math.max(0, normal[0] * -0.4 + normal[1] * -0.6 + normal[2] * 0.69);
          const points = face.indices.map((vertex) => corners[vertex]);
          const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
          bucketFor(depth).faces.push({
            points,
            depth,
            shade,
            alpha: clamp((0.2 + outputLevel * 0.1) * light),
          });
          for (let edge = 0; edge < 4; edge++) {
            const a = face.indices[edge],
              b = face.indices[(edge + 1) % 4];
            const key = [a, b].sort((left, right) => left - right).join('/');
            if (edges.has(key)) continue;
            edges.add(key);
            line(
              corners[a],
              corners[b],
              '74,213,244',
              (0.16 + outputLevel * 0.09) * light * shade,
              0.0013,
            );
          }
        }
      }
      for (const particle of this.particles) {
        const activity = particle.outer ? inputLevel : outputLevel;
        const angle = particle.angle + phase * particle.speed;
        const radius =
          particle.radius + Math.sin(phase * 0.7 + particle.offset) * 0.004 + activity * 0.012;
        const point = place(particle.outer ? 0 : 1, [
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          particle.depth + Math.sin(phase * 0.35 + particle.offset) * 0.006,
        ]);
        const shimmer = 0.65 + 0.35 * Math.sin(phase * particle.flicker + particle.offset);
        const light = circumferenceLight(angle, particle.outer ? phase : -phase * 1.2);
        const alpha = clamp(particle.brightness * shimmer * (0.75 + light * 0.4 + activity * 0.4));
        bucketFor(point[2]).dots.push({
          point,
          size: (particle.size * FOCAL) / (FOCAL - point[2]),
          alpha,
        });
      }
      this.hits = hits;
      return [...buckets.values()].sort((a, b) => a.depth - b.depth);
    }
    buildFrame({
      phase = 0,
      planetMatrix = defaultPlanetMatrix,
      rotation = { x: 0, y: 0, z: 0 },
      viewMatrix = rotationMatrix(rotation.x, rotation.y, rotation.z),
      inputLevel = 0,
      outputLevel = 0,
      pixelScale = 480,
      showEarth = true,
      showEffects = true,
      showBorders = false,
      magneticOpacity = 0,
    } = {}) {
      const matrix = viewMatrix;
      const planetView = multiplyMatrices(matrix, planetMatrix);
      const planet = (point) => transform(planetView, point).map((value) => value * PLANET_RADIUS);
      if (!showEffects) this.hits = [];
      return {
        buckets: showEffects
          ? this.buildEffects(matrix, phase, inputLevel, outputLevel, pixelScale)
          : [],
        sphere: showEarth ? this.sphere.map((row) => row.map(planet)) : null,
        coastlines: showEarth ? this.coastlines?.map((coast) => coast.map(planet)) : null,
        borders: showEarth && showBorders ? this.borders?.map((line) => line.map(planet)) : null,
        magneticLines:
          magneticOpacity > 0 ? this.magneticLines?.map((line) => line.map(planet)) : null,
      };
    }
    drawMapLines(painter, lines, front, color, width) {
      painter.beginPath();
      for (const line of lines) {
        let drawing = false;
        for (let index = 1; index < line.length; index++) {
          const a = line[index - 1];
          const b = line[index];
          const aVisible = a[2] >= LIMB_DEPTH === front;
          const bVisible = b[2] >= LIMB_DEPTH === front;
          if (!aVisible && !bVisible) {
            drawing = false;
            continue;
          }
          let start = a;
          let end = b;
          if (aVisible !== bVisible) {
            const blend = (LIMB_DEPTH - a[2]) / (b[2] - a[2]);
            const crossing = a.map((value, axis) => value + (b[axis] - value) * blend);
            if (aVisible) end = crossing;
            else start = crossing;
          }
          if (!drawing) {
            const [x, y] = project(start);
            painter.moveTo(x, y);
          }
          const [x, y] = project(end);
          painter.lineTo(x, y);
          drawing = bVisible;
        }
      }
      painter.strokeStyle = color;
      painter.lineWidth = width;
      painter.lineJoin = 'round';
      painter.stroke();
    }

    drawPlanet(painter, frame, scale) {
      for (let row = 0; row < 14; row++) {
        for (let column = 0; column < 28; column++) {
          const points = [
            frame.sphere[row][column],
            frame.sphere[row + 1][column],
            frame.sphere[row + 1][column + 1],
          ];
          const front = points[0][2] >= LIMB_DEPTH;
          const alpha = frame.coastlines ? (front ? 0.29 : 0.055) : front ? 0.88 : 0.22;
          painter.beginPath();
          points.forEach((point, index) => {
            const projected = project(point);
            if (index === 0) painter.moveTo(projected[0], projected[1]);
            else painter.lineTo(projected[0], projected[1]);
          });
          painter.closePath();
          painter.strokeStyle = `rgba(151,239,255,${alpha})`;
          painter.lineWidth = 0.0014;
          painter.stroke();
        }
      }
      if (frame.borders)
        this.drawMapLines(painter, frame.borders, true, 'rgba(112,205,225,0.55)', 0.9 / scale);
      if (frame.coastlines) {
        this.drawMapLines(painter, frame.coastlines, false, 'rgba(72,189,209,0.18)', 0.0015);
        this.drawMapLines(painter, frame.coastlines, true, 'rgba(156,243,255,1)', 0.0034);
      }
      painter.lineJoin = 'miter';
      painter.beginPath();
      painter.arc(0, 0, LIMB_RADIUS, 0, TAU);
      painter.strokeStyle = 'rgba(190,248,255,1)';
      painter.lineWidth = 0.0027;
      painter.stroke();
    }
    drawMagneticLines(painter, lines, showEarth, opacity, scale) {
      const clearance = (point) => Math.hypot(point[0], point[1]) - occlusionRadius(point[2]);
      painter.beginPath();
      for (const line of lines) {
        let start = project(line[0]);
        let startClearance = showEarth ? clearance(start) : 1;
        for (let index = 1; index < line.length; index++) {
          const end = project(line[index]);
          const endClearance = showEarth ? clearance(end) : 1;
          if (startClearance >= 0 || endClearance >= 0) {
            let from = start;
            let to = end;
            if (startClearance < 0 || endClearance < 0) {
              const fraction = startClearance / (startClearance - endClearance);
              const crossing = start.map((value, axis) => value + (end[axis] - value) * fraction);
              if (startClearance < 0) from = crossing;
              else to = crossing;
            }
            painter.moveTo(from[0], from[1]);
            painter.lineTo(to[0], to[1]);
          }
          start = end;
          startClearance = endClearance;
        }
      }
      painter.save();
      painter.globalCompositeOperation = 'screen';
      painter.strokeStyle = `rgba(132,240,178,${MAGNETIC_LINE_OPACITY * opacity})`;
      painter.lineWidth = 1.15 / scale;
      painter.lineCap = 'round';
      painter.stroke();
      painter.restore();
    }
    render(painter, options = {}) {
      const frame = this.buildFrame(options);
      const showEarth = Boolean(frame.sphere);
      if (showEarth) this.drawPlanet(painter, frame, options.pixelScale ?? 480);
      if (frame.magneticLines)
        this.drawMagneticLines(
          painter,
          frame.magneticLines,
          showEarth,
          options.magneticOpacity,
          options.pixelScale ?? 480,
        );
      for (const bucket of frame.buckets) {
        painter.save();
        const hidden = showEarth ? occlusionRadius(bucket.depth + DEPTH_STEP / 2) : 0;
        if (hidden > 0) {
          painter.beginPath();
          painter.rect(-10, -10, 20, 20);
          painter.moveTo(hidden, 0);
          painter.arc(0, 0, hidden, 0, TAU);
          painter.clip('evenodd');
        }
        for (const face of bucket.faces.sort((a, b) => a.depth - b.depth)) {
          painter.beginPath();
          face.points.forEach((point, index) => {
            if (index === 0) painter.moveTo(point[0], point[1]);
            else painter.lineTo(point[0], point[1]);
          });
          painter.closePath();
          painter.fillStyle = `rgba(12,${Math.round(58 + face.shade * 48)},${Math.round(77 + face.shade * 53)},${face.alpha})`;
          painter.fill();
        }
        painter.globalCompositeOperation = 'screen';
        for (const group of bucket.lines.values()) {
          painter.beginPath();
          for (const [a, b] of group.segments) {
            painter.moveTo(a[0], a[1]);
            painter.lineTo(b[0], b[1]);
          }
          painter.strokeStyle = `rgba(${group.color},${group.alpha})`;
          painter.lineWidth = group.width;
          painter.stroke();
        }
        for (const dot of bucket.dots) {
          painter.fillStyle = `rgba(90,222,248,${dot.alpha})`;
          painter.fillRect(
            dot.point[0] - dot.size / 2,
            dot.point[1] - dot.size / 2,
            dot.size,
            dot.size,
          );
        }
        painter.restore();
      }
    }
    hitTest(x, y, showEarth = true, showEffects = true) {
      const distance = Math.hypot(x, y);
      if (distance > 0.65) return false;
      if (showEarth && distance <= LIMB_RADIUS) return true;
      if (!showEffects) return false;
      for (const [a, b] of this.hits) {
        const dx = b[0] - a[0],
          dy = b[1] - a[1];
        const length = dx * dx + dy * dy;
        const amount = length ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / length) : 0;
        if (Math.hypot(x - a[0] - dx * amount, y - a[1] - dy * amount) < 0.009) return true;
      }
      return false;
    }
  }
  root.JarvisScene = JarvisScene;
  root.JarvisGlow = JarvisGlow;
  root.JarvisMath = {
    geographicPoint,
    defaultPlanetMatrix,
    rotationMatrix,
    multiplyMatrices,
    transform,
    project,
    perspectiveScale,
    occlusionRadius,
    guides,
    ringPlanes,
    focal: FOCAL,
    magneticLineOpacity: MAGNETIC_LINE_OPACITY,
    planetRadius: PLANET_RADIUS,
    planetLimbDepth: LIMB_DEPTH,
    planetLimbRadius: LIMB_RADIUS,
    satelliteOpacity: 0.65 / 3,
  };
  if (typeof module !== 'undefined')
    module.exports = {
      JarvisScene,
      JarvisGlow,
      angularNoise,
      ringWave,
      rotationMatrix,
      transform,
      project,
      occlusionRadius,
    };
})(typeof window === 'undefined' ? globalThis : window);
