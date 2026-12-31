(() => {
  const element = (id) => document.getElementById(id);
  const panel = element('mobilePanel');
  const status = element('mobileStatus');
  const address = element('mobileAddress');
  const image = element('mobileQr');
  const translate = (text) => window.HlasI18n.t(text);
  let expiry;

  async function request(path, data) {
    const response = await fetch('/api/mobile/' + path, {
      method: data ? 'POST' : 'GET',
      cache: 'no-store',
      headers: {
        'X-Local-Token': window.HlasSettings.csrf,
        'Content-Type': 'application/json',
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  function run(action) {
    return async () => {
      try {
        await action();
      } catch (error) {
        status.textContent = translate(error.message);
      }
    };
  }

  function clearPairing() {
    clearTimeout(expiry);
    image.hidden = true;
    image.removeAttribute('src');
    status.textContent = '';
  }

  async function devices(pair = false) {
    clearPairing();
    const vpn = element('mobileVpn');
    const params = new URLSearchParams({ address: address.value });
    if (vpn.value) params.set('vpn', vpn.value);
    const query = pair ? '?' + params : '';
    const data = await request('pairing' + query);
    element('mobileMusic').checked = data.music === true;
    const choices = data.addresses.length
      ? data.addresses
      : [data.listener.address].filter(Boolean);
    address.replaceChildren(...choices.map((ip) => new Option(ip, ip)));
    if (data.listener.address) address.value = data.listener.address;
    vpn.replaceChildren(new Option('—', ''), ...choices.map((ip) => new Option(ip, ip)));
    if (data.listener.vpn) vpn.value = new URL(data.listener.vpn).hostname;
    element('mobilePair').disabled = !address.value;
    element('mobileStop').hidden = !data.listener.running;
    status.textContent = [data.listener.url, data.listener.vpn].filter(Boolean).join(' · ');
    if (pair && data.qrImage) {
      image.src = data.qrImage;
      image.hidden = false;
      const until = new Date(data.qr.expiresAt);
      status.textContent += ' · ' + translate('Valid until') + ' ' + until.toLocaleTimeString();
      expiry = setTimeout(clearPairing, Math.max(0, until.getTime() - Date.now()));
    }
    const list = element('mobileDevices');
    list.replaceChildren();
    for (const device of data.devices.filter((item) => !item.revokedAt)) {
      const row = document.createElement('p');
      row.textContent = device.name + ' · ' + new Date(device.createdAt).toLocaleString() + ' ';
      const revoke = document.createElement('button');
      revoke.type = 'button';
      revoke.className = 'secondary';
      revoke.textContent = translate('Revoke access');
      revoke.onclick = run(async () => {
        await request('revoke', { deviceId: device.id });
        await devices();
      });
      row.append(revoke);
      list.append(row);
    }
  }

  async function inbox() {
    const data = await request('inbox');
    const notes = element('mobileNotes');
    notes.replaceChildren();
    for (const { id, payload, createdAt } of data.notes.slice().reverse()) {
      const row = document.createElement('p');
      row.textContent = new Date(createdAt).toLocaleString() + ' · ' + (payload.text || '');
      if (payload.attachment?.name) row.append(' · ' + payload.attachment.name);
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'secondary';
      use.textContent = translate('Use in chat');
      use.onclick = run(async () => {
        const input = element('question');
        if (payload.attachment) {
          const { attachment: file } = await request('inbox?id=' + encodeURIComponent(id));
          const content = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
          window.HlasAttachments.add(new File([content], file.name, { type: file.mime }));
        }
        input.value = [input.value, payload.text].filter(Boolean).join('\n');
        input.dispatchEvent(new Event('input'));
        input.focus();
      });
      row.append(' ', use);
      notes.append(row);
    }
    if (!data.notes.length) notes.textContent = translate('No mobile notes yet.');
  }

  const watch = element('todayWatch');
  function showWatch(days) {
    const locale = window.HlasI18n.locale;
    const date = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const format = (number, unit) =>
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: 2,
        ...(unit ? { style: 'unit', unit, unitDisplay: 'short' } : {}),
      }).format(number);
    const metrics = [
      ['steps', 'Step count', (value) => format(value)],
      [
        'sleepMinutes',
        'Sleep duration',
        (value) => format(Math.floor(value / 60), 'hour') + ' ' + format(value % 60, 'minute'),
      ],
      ['distanceKm', 'Distance travelled', (value) => format(value, 'kilometer')],
      ['workouts', 'Workout count', (value) => format(value)],
    ];
    const rows = element('todayWatchDays');
    rows.replaceChildren();
    watch.hidden = !days.length;
    for (const day of days) {
      const time = document.createElement('time');
      time.dateTime = day.date;
      time.textContent = date.format(new Date(day.date + 'T12:00:00'));
      const list = document.createElement('dl');
      const highlights = [];
      for (const [key, title, display] of metrics) {
        if (!Number.isFinite(day[key])) continue;
        const field = document.createElement('div');
        const term = document.createElement('dt');
        const value = document.createElement('dd');
        term.textContent = translate(title);
        value.textContent = display(day[key]);
        field.append(term, value);
        list.append(field);
        if (key === 'steps' || key === 'sleepMinutes')
          highlights.push(term.textContent + ' ' + value.textContent);
      }
      if (day === days[0])
        element('todayWatchSummary').textContent = [time.textContent, ...highlights].join(' · ');
      rows.append(time, list);
    }
  }

  if (watch) {
    async function refreshWatch() {
      if (document.hidden) return;
      try {
        const { days } = await request('watch');
        showWatch(days);
      } catch (error) {
        watch.hidden = true;
        console.warn('Could not load watch summaries.', error);
      }
    }
    window.addEventListener('hlas:ready', refreshWatch);
    window.addEventListener('hlas:ui-language', refreshWatch);
    document.addEventListener('visibilitychange', refreshWatch);
    window.setInterval(refreshWatch, 60000);
  }

  panel.addEventListener(
    'toggle',
    run(async () => {
      if (!panel.open) return clearPairing();
      await devices();
      await inbox();
    }),
  );
  element('mobileMusic').onchange = run(async () => {
    const checkbox = element('mobileMusic');
    const enabled = checkbox.checked;
    checkbox.checked = !enabled;
    const result = await request('music', { enabled });
    checkbox.checked = result.enabled;
  });
  element('mobilePair').onclick = run(() => devices(true));
  element('mobileStop').onclick = run(async () => {
    await request('stop');
    await devices();
  });
  element('mobileRefresh').onclick = run(async () => {
    await devices();
    await inbox();
  });
})();
