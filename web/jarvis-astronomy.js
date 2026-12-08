(function (root) {
  'use strict';

  const { focal, occlusionRadius, perspectiveScale, planetLimbRadius, planetRadius, transform } =
    root.JarvisMath;
  const DAY = 86_400_000;
  const MINUTE = 60_000;
  const DEGREE = Math.PI / 180;
  const ORBIT_SEGMENTS = 128;
  const LUNAR_ORBIT_DAYS = 27.322;
  const EARTH_ORBIT_MINUTES = [-360, -30, 0, 30, 360];
  const EARTH_RADIUS_KM = 6371;
  const KM_PER_AU = 149_597_870.7;
  const EARTH_VIEW_UNITS_PER_AU = (planetRadius * KM_PER_AU) / EARTH_RADIUS_KM;
  const SUN_VIEW_UNITS_PER_AU = 0.0145;
  const nearDepth = 0.05;
  const minBodyRadius = 1.35;
  const orbitOpacity = 0.13;
  const orbitWidth = 0.65;
  const planets = [
    { name: 'Mercury', period: 87.97, radius: 2.8, radiusKm: 2439.4 },
    { name: 'Venus', period: 224.7, radius: 4.1, radiusKm: 6051.8 },
    { name: 'Earth', period: 365.26, radius: 4.4, radiusKm: EARTH_RADIUS_KM },
    { name: 'Mars', period: 686.98, radius: 3.4, radiusKm: 3389.5 },
    { name: 'Jupiter', period: 4332.59, radius: 7.3, radiusKm: 69911 },
    { name: 'Saturn', period: 10759.22, radius: 6.2, radiusKm: 58232 },
    { name: 'Uranus', period: 30688.5, radius: 4.8, radiusKm: 25362 },
    { name: 'Neptune', period: 60182, radius: 4.7, radiusKm: 24622 },
  ];

  let engineRequest;
  function loadEngine() {
    if (root.Astronomy) return Promise.resolve(root.Astronomy);
    engineRequest ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/astronomy.browser.min.js';
      script.onload = () => {
        script.remove();
        if (root.Astronomy) resolve(root.Astronomy);
        else reject(new Error('Astronomy Engine is unavailable.'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load Astronomy Engine.'));
      };
      document.head.append(script);
    }).catch((error) => {
      engineRequest = null;
      throw error;
    });
    return engineRequest;
  }

  function earthRotation(engine, date) {
    const greenwich = new engine.Observer(0, 0, 0);
    const rotation = engine.Rotation_HOR_ECL(date, greenwich);
    // The Earth mesh uses east, south and Greenwich-up. HOR uses north, west and up.
    const [east, south, up] = [
      { x: 0, y: -1, z: 0 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
    ].map((axis) => engine.RotateVector(rotation, axis));
    return [east.x, south.x, up.x, -east.y, -south.y, -up.y, east.z, south.z, up.z];
  }

  class JarvisAstronomy {
    static async load() {
      const [engine, catalog] = await Promise.all([
        loadEngine(),
        fetch('/assets/jarvis/bright-stars.json').then((response) => {
          if (!response.ok) throw new Error('Could not load the Jarvis star catalog.');
          return response.json();
        }),
      ]);
      return new JarvisAstronomy(engine, catalog.stars);
    }

    constructor(engine, stars) {
      if (
        !Array.isArray(stars) ||
        !stars.length ||
        stars.some(
          (star) =>
            !Array.isArray(star) ||
            star.length !== 3 ||
            !star.every(Number.isFinite) ||
            star[0] < 0 ||
            star[0] >= 360 ||
            Math.abs(star[1]) > 90,
        )
      )
        throw new Error('Invalid Jarvis star catalog.');
      this.engine = engine;
      this.ecliptic = engine.Rotation_EQJ_ECL();
      this.stars = stars.map(([ra, dec, magnitude]) => {
        const latitude = dec * DEGREE;
        const longitude = ra * DEGREE;
        const vector = {
          x: Math.cos(latitude) * Math.cos(longitude),
          y: Math.cos(latitude) * Math.sin(longitude),
          z: Math.sin(latitude),
        };
        const light = Math.min(1, 0.45 * 10 ** (-0.16 * magnitude));
        return {
          point: this.coordinates(vector, 1.07),
          radius: 0.75 + 1.2 * light,
          opacity: 0.28 + 0.65 * light,
        };
      });
    }

    coordinates(vector, scale) {
      const { x, y, z } = this.engine.RotateVector(this.ecliptic, vector);
      return [x * scale, -y * scale, z * scale];
    }

    planetPoint(name, date) {
      return this.coordinates(this.engine.HelioVector(name, date), 1);
    }

    moonOffset(date) {
      return this.coordinates(this.engine.GeoMoon(date), 1);
    }

    at(timestamp, sunCentered = true) {
      const minute = Math.floor(timestamp / MINUTE);
      if (this.minute !== minute) this.updateSystem(minute);
      const key = sunCentered ? 'sun' : 'earth';
      return (this.views[key] ??= this.cameraView(sunCentered));
    }

    updateSystem(minute) {
      const date = new Date(minute * MINUTE);
      const sun = { name: 'Sun', point: [0, 0, 0], radius: 11, radiusKm: 695700 };
      const bodies = [sun];
      for (const { name, radius, radiusKm } of planets) {
        bodies.push({ name, point: this.planetPoint(name, date), radius, radiusKm });
      }
      const earth = bodies.find(({ name }) => name === 'Earth');
      const aroundEarth = (offset) => earth.point.map((value, i) => value + offset[i]);
      const moon = {
        name: 'Moon',
        point: aroundEarth(this.moonOffset(date)),
        radius: 3.8,
        radiusKm: 1737.4,
      };
      bodies.push(moon);

      // Reuse the sampled paths across minute updates.
      const day = Math.floor(+date / DAY);
      const lunarStep = (LUNAR_ORBIT_DAYS * DAY) / ORBIT_SEGMENTS;
      const lunarStart = day * DAY - lunarStep * (ORBIT_SEGMENTS / 2);
      if (this.day !== day) {
        this.lunarOffsets = Array.from({ length: ORBIT_SEGMENTS + 1 }, (_, step) =>
          this.moonOffset(new Date(lunarStart + step * lunarStep)),
        );
        this.orbits = planets.map(({ name, period }) => {
          const duration = period * DAY;
          const start = day * DAY - duration / 2;
          if (name === 'Earth') {
            this.earthOrbit = Array.from({ length: ORBIT_SEGMENTS + 1 }, (_, step) => {
              const time = start + (duration * step) / ORBIT_SEGMENTS;
              return [time, this.planetPoint(name, new Date(time))];
            });
            return null;
          }
          return Array.from({ length: ORBIT_SEGMENTS + 1 }, (_, step) =>
            this.planetPoint(name, new Date(start + (duration * step) / ORBIT_SEGMENTS)),
          );
        });
        this.day = day;
      }
      // Include the rendered Earth position exactly and resolve the nearby curve for its close camera.
      const local = EARTH_ORBIT_MINUTES.map((offset) => {
        const time = +date + offset * MINUTE;
        return [time, offset === 0 ? earth.point : this.planetPoint('Earth', new Date(time))];
      });
      const closeOrbit = [...this.earthOrbit, ...local]
        .sort(([a], [b]) => a - b)
        .filter(([time], index, path) => time !== path[index + 1]?.[0])
        .map(([, point]) => point);

      // Anchor every lunar sample to the current Earth, and put the marker exactly on the path.
      const moonIndex = Math.round((+date - lunarStart) / lunarStep);
      const lunarOrbit = this.lunarOffsets.map((offset, index) =>
        index === moonIndex ? moon.point : aroundEarth(offset),
      );
      const orbits = this.orbits.map((orbit) => orbit ?? closeOrbit);
      orbits.push(lunarOrbit);
      this.system = { bodies, sun, earth, orbits };
      this.minute = minute;
      this.views = {};
    }

    cameraView(sunCentered) {
      const { bodies, earth, sun, orbits } = this.system;
      const origin = (sunCentered ? sun : earth).point;
      const unitsPerAu = sunCentered ? SUN_VIEW_UNITS_PER_AU : EARTH_VIEW_UNITS_PER_AU;
      const markers = bodies
        .filter((body) => sunCentered || body !== earth)
        .map(({ name, point, radius, radiusKm }) => ({
          name,
          point,
          radius: sunCentered ? radius * 0.38 : (planetRadius * radiusKm) / EARTH_RADIUS_KM,
        }));
      return {
        bodies,
        markers,
        origin,
        unitsPerAu,
        orbits,
        stars: this.stars,
        sunCentered,
      };
    }
  }

  function cameraPoint(point, viewMatrix, { origin, sunCentered, unitsPerAu }) {
    const [x, y, z] = transform(
      viewMatrix,
      point.map((value, i) => value - origin[i]),
    );
    return [x * unitsPerAu, y * unitsPerAu, sunCentered ? 0 : z * unitsPerAu];
  }

  function projectBody(point, viewMatrix, size, astronomy) {
    const [x, y, z] = cameraPoint(point, viewMatrix, astronomy);
    if (focal - z < nearDepth) return null;
    const scale = size * perspectiveScale(z);
    return [x * scale, y * scale, z];
  }

  function bodyRadius(body, size, depth, sunCentered) {
    return sunCentered
      ? body.radius * Math.max(0.3, Math.min(2.4, size / 420))
      : Math.max(minBodyRadius, body.radius * size * perspectiveScale(depth));
  }

  function bodyVisible(x, y, depth, size, showEarth) {
    const hidden = showEarth ? occlusionRadius(depth) * size : 0;
    return hidden === 0 || Math.hypot(x, y) > hidden;
  }

  function traceOrbit(painter, orbit, viewMatrix, size, astronomy) {
    const limit = focal - nearDepth;
    let previous = cameraPoint(orbit[0], viewMatrix, astronomy);
    const clip = (a, b) => {
      const t = (limit - a[2]) / (b[2] - a[2]);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, limit];
    };
    const toScreen = ([x, y, z]) => {
      const scale = size * perspectiveScale(z);
      return [x * scale, y * scale];
    };
    for (let i = 1; i < orbit.length; i++) {
      const next = cameraPoint(orbit[i], viewMatrix, astronomy);
      if (previous[2] <= limit || next[2] <= limit) {
        painter.moveTo(...toScreen(previous[2] > limit ? clip(previous, next) : previous));
        painter.lineTo(...toScreen(next[2] > limit ? clip(next, previous) : next));
      }
      previous = next;
    }
  }

  function paintAstronomy(
    painter,
    { width, height, size, ratio, pan, viewMatrix, astronomy, showEarth },
  ) {
    painter.setTransform(ratio, 0, 0, ratio, (width * ratio) / 2, (height * ratio) / 2);
    painter.clearRect(-width / 2, -height / 2, width, height);
    const perspective = !astronomy.sunCentered;
    const starScale = perspective ? size : Math.min(width, height) * 0.94;
    if (perspective) painter.translate(pan.x, pan.y);
    if (showEarth) {
      painter.save();
      painter.beginPath();
      painter.rect(-width / 2 - pan.x, -height / 2 - pan.y, width, height);
      const limb = planetLimbRadius * size;
      painter.moveTo(limb, 0);
      painter.arc(0, 0, limb, 0, 2 * Math.PI);
      painter.clip('evenodd');
    }
    for (let i = 0; i < astronomy.stars.length; i += 3) {
      const { point, radius, opacity } = astronomy.stars[i];
      const [x, y, depth] = transform(viewMatrix, point);
      const z = perspective ? focal + depth : depth;
      if (focal - z < nearDepth) continue;
      const scale = starScale * perspectiveScale(z);
      painter.beginPath();
      painter.arc(x * scale, y * scale, radius, 0, 2 * Math.PI);
      painter.fillStyle = `rgba(145,222,255,${opacity})`;
      painter.fill();
    }
    if (!perspective) painter.translate(pan.x, pan.y);
    painter.beginPath();
    for (const orbit of astronomy.orbits) traceOrbit(painter, orbit, viewMatrix, size, astronomy);
    painter.lineWidth = orbitWidth;
    painter.strokeStyle = `rgba(94,205,234,${orbitOpacity})`;
    painter.stroke();
    if (showEarth) painter.restore();
    for (const body of astronomy.markers) {
      const projected = projectBody(body.point, viewMatrix, size, astronomy);
      if (!projected) continue;
      const [x, y, depth] = projected;
      if (!bodyVisible(x, y, depth, size, showEarth)) continue;
      painter.beginPath();
      painter.arc(x, y, bodyRadius(body, size, depth, astronomy.sunCentered), 0, 2 * Math.PI);
      painter.fillStyle = body.name === 'Sun' ? '#dcfaff' : '#80e7fb';
      painter.fill();
    }
  }

  root.JarvisAstronomy = {
    JarvisAstronomy,
    bodyRadius,
    bodyVisible,
    earthRotation,
    loadEngine,
    minBodyRadius,
    nearDepth,
    orbitOpacity,
    orbitWidth,
    paintAstronomy,
    projectBody,
  };
  if (typeof module !== 'undefined') module.exports = root.JarvisAstronomy;
})(typeof window === 'undefined' ? globalThis : window);
