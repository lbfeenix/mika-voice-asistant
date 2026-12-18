(() => {
  'use strict';

  const MARKER_RADIUS = 9;
  const MARKER_DOT_RADIUS = 4;
  const LABEL_GAP = 3;
  const LABEL_HALF_HEIGHT = 9;
  const COUNTRY_LABEL_OFFSETS = [
    [0, 0],
    [0, -14],
    [0, 14],
    [-16, 0],
    [16, 0],
    [-16, -14],
    [16, -14],
    [-16, 14],
    [16, 14],
    [-20, -14],
    [20, -14],
    [-20, 14],
    [20, 14],
    [-20, -12],
    [20, -12],
    [-20, 12],
    [20, 12],
  ];
  const missing = '—';

  async function readData(filename) {
    const response = await fetch(`/assets/jarvis/${filename}`);
    if (!response.ok) throw new Error(`Could not load Jarvis map labels: ${filename}`);
    return response.json();
  }

  window.JarvisMapLabels = class {
    constructor(layer, dialog) {
      this.layer = layer;
      this.cities = { element: layer.querySelector('#jarvisCapitals') };
      this.countries = { element: layer.querySelector('#jarvisCountries') };
      this.profileMarker = layer.querySelector('#jarvisProfileLocation');
      this.profileLabel = this.profileMarker.firstElementChild;
      this.dialog = dialog;
      this.heading = dialog.querySelector('h2');
      this.details = dialog.querySelector('dl');
      this.fields = Object.fromEntries(
        [...dialog.querySelectorAll('[data-country-field]')].map((element) => [
          element.dataset.countryField,
          element,
        ]),
      );
      this.closeButton = dialog.querySelector('.popup-close');
      this.closeButton.addEventListener('click', () => this.close());
      dialog.addEventListener('close', () => {
        if (!dialog.open) {
          this.activeCountry = null;
          clearInterval(this.clock);
        }
      });
    }

    updateLayer(group, show, load) {
      if (show) {
        group.request ??= load()
          .then((entries) => {
            group.entries = entries;
          })
          .catch((error) => {
            group.failed = true;
            console.warn('Jarvis map labels are unavailable.', error);
          });
      } else if (group.failed) {
        group.failed = false;
        group.request = null;
      }
      const hidden = !show || !group.entries;
      if (group.element.hidden !== hidden) group.element.hidden = hidden;
    }

    loadCapitalData() {
      this.capitalData ??= readData('earth-capitals.json').catch((error) => {
        this.capitalData = null;
        throw error;
      });
      return this.capitalData;
    }

    createCities({ capitals }) {
      const template = document.getElementById('jarvisCapitalMarkerTemplate');
      const markers = document.createDocumentFragment();
      const entries = capitals.map((city) => {
        const marker = template.content.firstElementChild.cloneNode(true);
        const label = marker.firstElementChild;
        label.textContent = city.name;
        markers.append(marker);
        return {
          marker,
          label,
          point: window.JarvisMath.geographicPoint(city.longitude, city.latitude),
          population: city.population ?? 0,
        };
      });
      this.cities.element.append(markers);
      return entries.sort((a, b) => b.population - a.population);
    }

    createCountries({ countries }) {
      const template = document.getElementById('jarvisCountryLabelTemplate');
      const labels = document.createDocumentFragment();
      const entries = countries.map(({ name, region, longitude, latitude, rank }) => {
        const label = template.content.firstElementChild.cloneNode(true);
        window.HlasDialogs.markOpener(label, this.dialog.id);
        labels.append(label);
        const entry = {
          label,
          name,
          region,
          rank,
          point: window.JarvisMath.geographicPoint(longitude, latitude),
        };
        label.addEventListener('click', () => this.showCountry(entry));
        return entry;
      });
      this.countries.element.append(labels);
      return entries.sort((a, b) => a.rank - b.rank);
    }

    setProfileLocation(location) {
      this.profilePoint =
        location && window.JarvisMath.geographicPoint(location.longitude, location.latitude);
      this.revision = null;
      if (!location) this.profileMarker.hidden = true;
    }

    paint({
      width,
      height,
      size,
      zoom,
      pan,
      viewMatrix,
      planetMatrix = window.JarvisMath.defaultPlanetMatrix,
      showMapDetails,
      showLabels,
      showEarth,
    }) {
      if (!showEarth) {
        this.hide();
        return;
      }
      if (this.layer.hidden) this.layer.hidden = false;
      this.updateLayer(this.cities, showMapDetails, () =>
        this.loadCapitalData().then((data) => this.createCities(data)),
      );
      this.updateLayer(this.countries, showMapDetails && showLabels, () =>
        readData('earth-countries.json').then((data) => this.createCountries(data)),
      );
      const cities = this.cities.element.hidden ? [] : this.cities.entries;
      const countries = this.countries.element.hidden ? [] : this.countries.entries;
      const profile = this.profilePoint && { point: this.profilePoint };
      if (!profile && !this.profileMarker.hidden) this.profileMarker.hidden = true;
      if (!profile && !cities.length && !countries.length) {
        this.revision = null;
        return;
      }
      const locale = document.documentElement.lang || 'en';
      const revision = [
        cities.length,
        countries.length,
        showLabels,
        Boolean(profile),
        locale,
        width,
        height,
        size,
        zoom,
        pan.x,
        pan.y,
        ...viewMatrix,
        ...planetMatrix,
      ].join('/');
      if (this.revision === revision) return;
      this.revision = revision;
      if (showLabels && cities.length && !this.cities.measured) {
        for (const { label } of cities) label.hidden = false;
        for (const entry of cities) entry.labelWidth = entry.label.offsetWidth;
        this.cities.measured = true;
      }
      if (countries.length && this.countries.locale !== locale) {
        const names = new Intl.DisplayNames(locale, {
          type: 'region',
          style: 'short',
          fallback: 'none',
        });
        for (const { label, name, region } of countries) {
          label.textContent = (region && names.of(region)) || name;
          label.hidden = false;
        }
        for (const entry of countries) entry.labelWidth = entry.label.offsetWidth;
        this.countries.locale = locale;
      }

      const { planetLimbDepth, planetRadius, multiplyMatrices, perspectiveScale, transform } =
        window.JarvisMath;
      const planetView = multiplyMatrices(viewMatrix, planetMatrix);
      const centerX = width / 2 + pan.x;
      const centerY = height / 2 + pan.y;
      const project = (entry) => {
        const [x, y, z] = transform(planetView, entry.point);
        const depth = z * planetRadius;
        if (depth <= planetLimbDepth) return false;
        const scale = size * planetRadius * perspectiveScale(depth);
        entry.x = centerX + x * scale;
        entry.y = centerY + y * scale;
        return true;
      };
      const visible = [];
      for (const entry of cities) {
        entry.marker.hidden =
          !project(entry) ||
          entry.x < MARKER_RADIUS ||
          entry.y < MARKER_RADIUS ||
          entry.x > width - MARKER_RADIUS ||
          entry.y > height - MARKER_RADIUS;
        if (entry.marker.hidden) continue;
        entry.marker.style.translate = `${entry.x.toFixed(2)}px ${entry.y.toFixed(2)}px`;
        visible.push(entry);
      }

      const profileOnScreen = Boolean(
        profile &&
        project(profile) &&
        profile.x >= 0 &&
        profile.x <= width &&
        profile.y >= 0 &&
        profile.y <= height,
      );
      if (this.profileMarker.hidden === profileOnScreen)
        this.profileMarker.hidden = !profileOnScreen;
      if (profileOnScreen) {
        this.profileMarker.style.translate = `${profile.x.toFixed(2)}px ${profile.y.toFixed(2)}px`;
      }
      if (!showLabels) {
        this.profileLabel.hidden = true;
        for (const { label } of visible) label.hidden = true;
        return;
      }

      const labels = [];
      const markers = profileOnScreen ? [...visible, profile] : visible;
      const labelFits = ({ left, right, y }) =>
        left >= 0 &&
        right <= width &&
        y >= LABEL_HALF_HEIGHT &&
        y <= height - LABEL_HALF_HEIGHT &&
        !labels.some(
          (label) => Math.abs(label.y - y) < 20 && label.left < right && label.right > left,
        );
      const overlapsMarker = ({ left, right, y }, xClearance, yClearance) =>
        markers.some(
          (other) =>
            Math.abs(other.y - y) < yClearance &&
            other.x > left - xClearance &&
            other.x < right + xClearance,
        );
      for (const entry of countries) {
        if (!project(entry)) {
          entry.label.hidden = true;
          continue;
        }
        // Try nearby positions when a city dot or another label occupies the anchor.
        const box = COUNTRY_LABEL_OFFSETS.map(([dx, dy]) => {
          const x = entry.x + dx;
          const y = entry.y + dy;
          return { x, y, left: x - entry.labelWidth / 2, right: x + entry.labelWidth / 2 };
        }).find(
          (candidate) =>
            labelFits(candidate) &&
            !overlapsMarker(candidate, MARKER_DOT_RADIUS, LABEL_HALF_HEIGHT + MARKER_DOT_RADIUS),
        );
        entry.label.hidden = !box;
        if (box) {
          entry.label.style.translate = `${box.x.toFixed(2)}px ${box.y.toFixed(2)}px`;
          labels.push(box);
        }
      }

      const showProfileText = profileOnScreen && zoom >= 2;
      if (showProfileText && this.profileLocale !== locale) {
        this.profileLabel.hidden = false;
        this.profileLabelWidth = this.profileLabel.offsetWidth;
        this.profileLocale = locale;
      }
      const gap = MARKER_RADIUS + LABEL_GAP;
      const profileBox =
        showProfileText &&
        [gap, -gap - this.profileLabelWidth]
          .map((offset) => ({
            offset,
            left: profile.x + offset,
            right: profile.x + offset + this.profileLabelWidth,
            y: profile.y,
          }))
          .find(
            (box) => labelFits(box) && !overlapsMarker(box, MARKER_DOT_RADIUS, LABEL_HALF_HEIGHT),
          );
      this.profileLabel.hidden = !profileBox;
      if (profileBox) {
        this.profileLabel.style.insetInlineStart = `${profileBox.offset}px`;
        labels.push(profileBox);
      }

      for (const entry of visible) {
        const left = entry.x + MARKER_RADIUS + LABEL_GAP;
        const right = left + entry.labelWidth;
        const box = { left, right, y: entry.y };
        entry.label.hidden = !labelFits(box) || overlapsMarker(box, MARKER_RADIUS, 18);
        if (!entry.label.hidden) labels.push(box);
      }
    }

    hide() {
      if (!this.layer.hidden) this.layer.hidden = true;
      this.updateLayer(this.cities, false);
      this.updateLayer(this.countries, false);
      this.profileMarker.hidden = true;
      this.revision = null;
    }

    async showCountry(entry) {
      this.activeCountry = entry;
      this.fillDialog(entry.label.textContent);
      window.HlasDialogs.show(this.dialog, entry.label);
      this.closeButton.focus({ preventScroll: true });

      try {
        const data = await this.loadCapitalData();
        if (this.activeCountry !== entry || !this.dialog.open) return;
        const country = data.countries[entry.region];
        const cities = data.capitals.filter((city) => city.country === entry.region);
        const city = cities.find((city) => city.name === country?.capital) ?? cities[0];
        this.fillDialog(entry.label.textContent, country, city);
      } catch (error) {
        console.warn('Jarvis country details are unavailable.', error);
      }
    }

    fillDialog(name, country, city) {
      const fields = this.fields;
      const locale = document.documentElement.lang || 'en';
      const formatNumber = new Intl.NumberFormat(locale);
      this.heading.textContent = [name, city?.name || country?.capital].filter(Boolean).join(' · ');
      this.details.hidden = !country;
      fields.cityPopulation.textContent = city?.population
        ? formatNumber.format(city.population)
        : missing;
      fields.countryPopulation.textContent = country?.population
        ? formatNumber.format(country.population)
        : missing;
      fields.area.textContent = country?.area
        ? `${formatNumber.format(country.area)} km²`
        : missing;
      fields.currency.textContent =
        [country?.currencyName, country?.currencyCode].filter(Boolean).join(' · ') || missing;
      fields.timeZone.textContent = city?.timeZone || missing;
      clearInterval(this.clock);
      let formatter;
      if (city?.timeZone) {
        try {
          formatter = new Intl.DateTimeFormat(locale, {
            hour: 'numeric',
            minute: '2-digit',
            timeZone: city.timeZone,
          });
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          console.warn('Jarvis could not format a capital city time zone.', city.timeZone);
        }
      }
      const updateTime = () => {
        const time = formatter?.format(new Date()) ?? missing;
        if (fields.localTime.textContent !== time) fields.localTime.textContent = time;
      };
      updateTime();
      if (formatter) this.clock = setInterval(updateTime, 1000);
    }

    close() {
      this.activeCountry = null;
      clearInterval(this.clock);
      if (this.dialog.open) this.dialog.close();
    }
  };
})();
