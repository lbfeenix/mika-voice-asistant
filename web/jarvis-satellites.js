(function (root) {
  'use strict';

  const isWorker = typeof importScripts === 'function';
  if (isWorker) importScripts('/jarvis-scene.js', '/vendor/satellite.min.js');
  const { focal, occlusionRadius, planetRadius, project, satelliteOpacity, transform } =
    root.JarvisMath;
  const earthRadiusKm = 6371;
  const sceneUnitsPerKm = planetRadius / earthRadiusKm;
  const step = 2000;
  const refreshInterval = 2 * 60 * 60 * 1000;
  const maxCacheAge = 7 * 24 * 60 * 60 * 1000;
  const retryInterval = 60 * 1000;
  const bands = ['Geo', 'Leo', 'Meo'];
  const nearDepth = focal - 0.05;

  async function loadCatalog(csrf) {
    const response = await fetch('/api/jarvis/satellites', {
      headers: { 'X-Local-Token': csrf },
    });
    if (!response.ok) throw new Error('Could not load the satellite catalog.');
    return response.json();
  }

  function classify(perigee, apogee) {
    if (apogee <= 2000) return 'Leo';
    if (perigee >= 35586 && apogee <= 35986) return 'Geo';
    if (perigee >= 2000 && apogee < 35586) return 'Meo';
    return null;
  }

  function orbitRecord(engine, elements) {
    const rate = Number(elements.MEAN_MOTION);
    const eccentricity = Number(elements.ECCENTRICITY);
    const epoch = elements.EPOCH;
    if (
      !(rate > 0) ||
      !(eccentricity >= 0 && eccentricity < 1) ||
      typeof epoch !== 'string' ||
      !Number.isFinite(Date.parse(epoch.endsWith('Z') ? epoch : epoch + 'Z'))
    )
      return null;
    const semimajor = Math.cbrt(398600.8 / ((rate * 2 * Math.PI) / 86400) ** 2);
    const perigee = semimajor * (1 - eccentricity) - earthRadiusKm;
    const apogee = semimajor * (1 + eccentricity) - earthRadiusKm;
    const band = classify(perigee, apogee);
    if (!band || perigee < 0) return null;
    const record = engine.json2satrec(elements);
    if (
      record.error ||
      ![
        record.no,
        record.ecco,
        record.bstar,
        record.inclo,
        record.nodeo,
        record.argpo,
        record.mo,
      ].every(Number.isFinite)
    )
      return null;
    return { band, record };
  }

  class Catalog {
    constructor(engine, { fetchedAt, fields, elements }) {
      this.engine = engine;
      this.fetchedAt = fetchedAt * 1000;
      this.groups = Object.fromEntries(bands.map((band) => [band, []]));
      this.key = '';
      if (!Number.isFinite(this.fetchedAt) || !Array.isArray(fields) || !Array.isArray(elements))
        throw new Error('Invalid Jarvis satellite catalog.');
      for (const row of elements) {
        const values = Object.fromEntries(fields.map((field, index) => [field, row[index]]));
        if (!values.NORAD_CAT_ID) continue;
        const orbit = orbitRecord(engine, values);
        if (!orbit) continue;
        this.groups[orbit.band].push(orbit.record);
      }
      if (!bands.some((band) => this.groups[band].length))
        throw new Error('The Jarvis satellite catalog has no supported orbits.');
    }

    sample(timestamp) {
      const date = new Date(timestamp);
      const julian = this.engine.jday(date);
      const sidereal = this.engine.gstime(julian);
      const sin = Math.sin(sidereal);
      const cos = Math.cos(sidereal);
      return this.records.map((record) => {
        const result = this.engine.sgp4(record, (julian - record.jdsatepoch) * 1440);
        if (!result?.position) return null;
        const { x, y, z } = result.position;
        // The globe's axes are east, south and Greenwich-up.
        return [
          (-x * sin + y * cos) * sceneUnitsPerKm,
          -z * sceneUnitsPerKm,
          (x * cos + y * sin) * sceneUnitsPerKm,
        ];
      });
    }

    at(timestamp, selected) {
      const key = selected.join('/');
      const start = Math.floor(timestamp / step) * step;
      if (key !== this.key) {
        this.key = key;
        this.records = selected.flatMap((band) => this.groups[band]);
        this.start = null;
      }
      if (this.start !== start) {
        const from = this.start === start - step ? this.end : this.sample(start);
        this.end = this.sample(start + step);
        this.start = start;
        const points = new Float32Array(from.length * 6);
        let length = 0;
        for (let index = 0; index < from.length; index++) {
          if (!from[index] || !this.end[index]) continue;
          points.set(from[index], length);
          points.set(this.end[index], length + 3);
          length += 6;
        }
        this.points = points.subarray(0, length);
      }
      return { points: this.points, start, fetchedAt: this.fetchedAt };
    }
  }

  class CatalogSource {
    nextRequest = 0;
    request = null;
    catalog = null;

    async at(timestamp, selected, csrf) {
      if (!this.request && timestamp >= this.nextRequest) this.request = this.refresh(csrf);
      if (!this.catalog) await this.request;
      if (!this.catalog || timestamp - this.catalog.fetchedAt >= maxCacheAge) return null;
      return this.catalog.at(timestamp, selected);
    }

    async refresh(csrf) {
      const started = Date.now();
      try {
        const data = await loadCatalog(csrf);
        if (this.catalog?.fetchedAt !== data.fetchedAt * 1000)
          this.catalog = new Catalog(root.satellite, data);
        this.nextRequest = Math.max(
          this.catalog.fetchedAt + refreshInterval,
          started + retryInterval,
        );
        this.error = false;
      } catch (error) {
        this.nextRequest = started + retryInterval;
        console.warn('Jarvis satellite data is unavailable.', error);
      } finally {
        this.request = null;
      }
    }
  }

  class Layer {
    worker = null;
    pending = false;
    key = '';
    current = null;
    next = null;
    retryAt = 0;
    error = false;

    at(timestamp, selected) {
      const key = selected.join('/');
      if (key !== this.key) {
        this.key = key;
        this.current = this.next = null;
      }
      if (!key) return null;
      if (this.next && timestamp >= this.next.start) {
        this.current = this.next;
        this.next = null;
      }
      if (this.current && timestamp - this.current.fetchedAt >= maxCacheAge) this.current = null;
      const end = (this.current?.start ?? -Infinity) + step;
      if (!this.next && !this.pending && timestamp >= this.retryAt && timestamp >= end - 500) {
        const sampleTime = Math.max(timestamp, end);
        this.request(sampleTime, selected);
      }
      if (!this.current) return null;
      const blend = Math.max(0, Math.min(1, (timestamp - this.current.start) / step));
      return { ...this.current, blend };
    }

    request(timestamp, selected) {
      try {
        if (!this.worker) {
          this.worker = new Worker('/jarvis-satellites.js');
          this.worker.onmessage = ({ data: { key, frame } }) => {
            this.pending = false;
            if (key !== this.key) return;
            if (!frame) {
              this.error = true;
              this.retryAt = Date.now() + retryInterval;
              return;
            }
            this.error = false;
            if (frame.start <= Date.now()) this.current = frame;
            else this.next = frame;
          };
          this.worker.onerror = (error) => this.workerFailed(error);
        }
        this.pending = true;
        this.worker.postMessage({ timestamp, selected, csrf: root.HlasSettings.csrf });
      } catch (error) {
        this.workerFailed(error);
      }
    }

    workerFailed(error) {
      this.dispose();
      this.error = true;
      this.retryAt = Date.now() + retryInterval;
      console.warn('Jarvis satellite worker is unavailable.', error);
    }

    status(timestamp, frame) {
      if (frame) {
        return timestamp - frame.fetchedAt >= refreshInterval ? 'Using cached satellite data.' : '';
      }
      return this.error ? 'Could not load satellite data.' : 'Loading satellite data…';
    }

    dispose() {
      this.worker?.terminate();
      this.worker = null;
      this.pending = false;
      this.current = this.next = null;
    }
  }

  function paintSatellites(painter, { points, blend }, matrix, size, showEarth) {
    const radius = 0.85 / size;
    painter.beginPath();
    for (let offset = 0; offset < points.length; offset += 6) {
      const position = [0, 1, 2].map((i) => {
        const from = points[offset + i];
        return from + (points[offset + i + 3] - from) * blend;
      });
      const world = transform(matrix, position);
      if (world[2] >= nearDepth) continue;
      const [x, y, depth] = project(world);
      if (showEarth && Math.hypot(x, y) < occlusionRadius(depth)) continue;
      painter.moveTo(x + radius, y);
      painter.arc(x, y, radius, 0, 2 * Math.PI);
    }
    painter.fillStyle = `rgba(170,236,255,${satelliteOpacity})`;
    painter.fill();
  }

  if (isWorker) {
    const source = new CatalogSource();
    root.onmessage = async ({ data: { timestamp, selected, csrf } }) => {
      const frame = await source.at(timestamp, selected, csrf);
      if (frame) frame.points = frame.points.slice();
      root.postMessage({ key: selected.join('/'), frame }, frame ? [frame.points.buffer] : []);
    };
  }
  root.JarvisSatellites = { bands, Layer, paintSatellites };
  if (typeof module !== 'undefined') module.exports = { Catalog, classify };
})(typeof window === 'undefined' ? globalThis : window);
