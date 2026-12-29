(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let library = window.HlasSettings.get('remarkLibrary'),
    saving = false;
  let chatBusy = false,
    manualBusy = false,
    listenerBusy = false,
    previewing = false,
    lastId = null,
    automaticPlaying = false,
    editingId = null,
    musicBusy = false,
    lastTick = null,
    resourceRemaining = null,
    resourcePaused = false;
  const scheduler = new window.RemarkScheduler(),
    recentKey = 'hlas.remarks.recent.v1';
  function readRecent() {
    try {
      const recent = JSON.parse(localStorage.getItem(recentKey) || 'null');
      if (recent && typeof recent.played === 'object' && recent.played) {
        for (const item of library) {
          const time = recent.played[item.id];
          if (Number.isFinite(time) && time >= 0 && time <= Date.now())
            scheduler.played.set(item.id, Math.max(time, scheduler.played.get(item.id) || 0));
        }
        if (typeof recent.lastId === 'string') scheduler.lastId = recent.lastId;
      }
    } catch {
      /* Recent selection metadata is optional; no audio is stored. */
    }
  }
  function markPlayed(id) {
    readRecent();
    scheduler.mark(id, Date.now());
    try {
      localStorage.setItem(
        recentKey,
        JSON.stringify({
          lastId: id,
          played: Object.fromEntries(
            library
              .filter((item) => scheduler.played.has(item.id))
              .map((item) => [item.id, scheduler.played.get(item.id)]),
          ),
        }),
      );
    } catch {}
  }
  readRecent();
  const language = () => (el('communicationLanguage').value === 'en' ? 'en' : 'cs');
  const format = (text) => window.HlasMessageFormat?.format(text) ?? text;
  function editorLanguage() {
    for (const [code, id] of [
      ['cs', 'newRemarkCs'],
      ['en', 'newRemarkEn'],
    ]) {
      el(id).hidden = code !== language();
      el(id).previousElementSibling.hidden = code !== language();
      el(id).required = false;
      el(id).dispatchEvent(new Event('hlas:template-update'));
    }
  }
  editorLanguage();
  for (const id of ['newRemarkCs', 'newRemarkEn']) window.HlasMessageFormat?.bindEditor(el(id));
  const selected = () => library.find((item) => item.id === el('remarkChoice').value);
  const busy = (automatic = false) =>
    window.HlasSpeech?.enabled === false ||
    window.HlasResources?.active ||
    chatBusy ||
    manualBusy ||
    listenerBusy ||
    window.HlasListener?.occupied ||
    window.HlasSpeech?.busy ||
    (automatic
      ? (window.HlasAvatarRemarks?.initiativeBusy ?? window.HlasAvatarRemarks?.busy)
      : window.HlasAvatarRemarks?.busy);
  const status = (text, error = false) => {
    el('remarkStatus').textContent = text;
    el('remarkStatus').classList.toggle('error', error);
  };
  const minute = (value) => {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
  };
  function quiet(now) {
    const date = new Date(now);
    return (
      el('remarkQuietHours').checked &&
      window.RemarkScheduler.quiet(
        date.getHours() * 60 + date.getMinutes(),
        minute(el('remarkQuietStart').value),
        minute(el('remarkQuietEnd').value),
      )
    );
  }
  window.addEventListener('hlas:companion-state', () => {
    if (automaticPlaying && window.HlasStates?.active?.disableRemarks) stop();
  });
  function resetTiming() {
    resourceRemaining = null;
    scheduler.reset();
    if (automaticPlaying) stop();
  }
  const validTiming = () =>
    [
      'remarkIntervalMin',
      'remarkIntervalMax',
      'remarkRepeatMinutes',
      ...(el('remarkQuietHours').checked ? ['remarkQuietStart', 'remarkQuietEnd'] : []),
    ].every((id) => el(id).value !== '' && el(id).checkValidity());
  const automaticEnvironment = (now = Date.now()) =>
    !window.HlasStates?.active?.disableRemarks &&
    validTiming() &&
    !saving &&
    !chatBusy &&
    !manualBusy &&
    !listenerBusy &&
    !musicBusy &&
    !window.HlasListener?.occupied &&
    !quiet(now);
  function tick(now = Date.now()) {
    const remote = window.HlasQuest?.active;

    if (window.HlasResources?.active) {
      refresh();
      return;
    }
    if (lastTick !== null && now < lastTick) scheduler.reset();
    lastTick = now;
    const available = automaticEnvironment(now) && (!remote || window.HlasQuest.available);
    if (automaticPlaying && !available) stop();
    readRecent();
    const item = scheduler.tick(
      now,
      {
        enabled: el('remarksAutomatic').checked,
        allowed:
          available &&
          !previewing &&
          (remote
            ? window.HlasSpeech?.enabled !== false && !window.HlasSpeech?.busy
            : !busy(true)) &&
          !!el('speechVoice').value &&
          !!window.HlasAvatarRemarks,
        minMinutes: Number(el('remarkIntervalMin').value) / 60,
        maxMinutes: Number(el('remarkIntervalMax').value) / 60,
        repeatMinutes: Number(el('remarkRepeatMinutes').value) / 60,
      },
      library.filter((item) => format(item.text[language()]).trim()),
    );
    if (item && remote) {
      previewing = true;
      window.HlasQuest.send({
        kind: 'remark',
        text: format(item.text[language()]),
        emotion: item.emotion,
        gesture: el('remarkGestures').checked ? item.gesture : null,
        volume: Number(el('remarkVolume').value) / 100,
      })
        .then((played) => {
          if (played) markPlayed(item.id);
        })
        .finally(() => {
          previewing = false;
          scheduler.reset();
          refresh();
        });
    } else if (item) preview(item, true);
    refresh();
  }
  function refresh() {
    el('previewRemark').disabled =
      saving ||
      !selected() ||
      !format(selected()?.text[language()] || '').trim() ||
      previewing ||
      !!busy() ||
      !el('speechVoice').value;
    el('removeRemark').disabled = saving || !selected();
    el('editRemark').disabled = saving || !selected();
    el('addRemark').disabled = saving || (!editingId && library.length >= 500);
    for (const id of [
      'newRemarkCs',
      'newRemarkEn',
      'newRemarkMood',
      'newRemarkEmotion',
      'newRemarkGesture',
    ])
      el(id).disabled = saving;
    el('randomRemark').disabled = !el('remarkChoice').options.length;
    el('stopRemark').disabled = !previewing;
    const automaticText = !el('remarksAutomatic').checked
      ? 'Automatic remarks are off.'
      : quiet(Date.now())
        ? 'Quiet hours are active.'
        : scheduler.nextAt === null
          ? 'Waiting for an idle moment.'
          : `Next remark in about ${Math.max(1, Math.ceil((scheduler.nextAt - Date.now()) / 60000))} min.`;
    const translated = window.HlasI18n?.t(automaticText) || automaticText;
    if (el('remarkAutomaticStatus').textContent !== translated)
      el('remarkAutomaticStatus').textContent = automaticText;
  }
  function show() {
    try {
      el('remarkText').textContent = format(selected()?.text[language()] || '');
    } catch (error) {
      el('remarkText').textContent = error.message;
    }
    refresh();
  }
  function populate() {
    const choice = el('remarkChoice'),
      previous = choice.value,
      mood = el('remarkMood').value;
    const locale = language();
    const options = { sensitivity: 'base', numeric: true };
    const compare =
      window.HlasNameOrder?.(locale, options) ?? new Intl.Collator(locale, options).compare;
    choice.replaceChildren(
      ...library
        .filter((item) => !mood || item.mood === mood)
        .sort(
          (a, b) =>
            compare(format(a.text[locale] || ''), format(b.text[locale] || '')) ||
            compare(a.id, b.id),
        )
        .map((item) => new Option(format(item.text[language()]), item.id)),
    );
    if ([...choice.options].some((option) => option.value === previous)) choice.value = previous;
    show();
  }
  function stop() {
    resourceRemaining = null;
    scheduler.reset();
    if (previewing) window.HlasSpeech?.stopRemark();
  }
  function cancelEdit() {
    editingId = null;
    el('newRemarkCs').value = '';
    el('newRemarkEn').value = '';
    for (const id of ['newRemarkCs', 'newRemarkEn'])
      el(id).dispatchEvent(new Event('hlas:template-update'));
    el('addRemark').textContent = 'Add remark';
    el('cancelRemarkEdit').hidden = true;
    refresh();
  }
  el('editRemark').onclick = () => {
    if (saving) return;
    const item = selected();
    if (!item) return;
    editingId = item.id;
    el('newRemarkCs').value = item.text.cs;
    el('newRemarkEn').value = item.text.en;
    el('newRemarkMood').value = item.mood;
    el('newRemarkEmotion').value = item.emotion || '';
    el('newRemarkGesture').value = item.gesture || '';
    // Keep less common configured gestures available without silently changing them.
    if (
      ![...el('newRemarkGesture').options].some((option) => option.value === item.gesture) &&
      item.gesture
    )
      el('newRemarkGesture').add(new Option(item.gesture, item.gesture));
    el('remarkEditor').open = true;
    el('addRemark').textContent = 'Save remark changes';
    el('cancelRemarkEdit').hidden = false;
    for (const id of ['newRemarkCs', 'newRemarkEn'])
      el(id).dispatchEvent(new Event('hlas:template-update'));
    el(language() === 'cs' ? 'newRemarkCs' : 'newRemarkEn').focus();
  };
  el('cancelRemarkEdit').onclick = () => {
    if (!saving) cancelEdit();
  };
  async function saveLibrary(next, identifier = null) {
    if (saving) return false;
    stop();
    saving = true;
    status('Saving remark library…');
    refresh();
    try {
      library = await window.HlasSettings.saveRemarkLibrary(next);
      populate();
      if (identifier) {
        el('remarkMood').value = '';
        populate();
        el('remarkChoice').value = identifier;
        show();
      }
      status('Remark library saved.');
      return true;
    } catch (error) {
      status(error.message || 'The remark library could not be saved.', true);
      return false;
    } finally {
      saving = false;
      refresh();
    }
  }
  el('addRemark').onclick = async () => {
    if (saving || (!editingId && library.length >= 500)) return;
    const cs = el('newRemarkCs'),
      en = el('newRemarkEn');
    if (!cs.value.trim() && !en.value.trim()) {
      status('Enter text in the current conversation language.', true);
      (language() === 'cs' ? cs : en).focus();
      return;
    }
    if (!cs.reportValidity() || !en.reportValidity()) return;
    const item = {
      id: editingId || 'remark-' + window.crypto.randomUUID(),
      mood: el('newRemarkMood').value,
      emotion: el('newRemarkEmotion').value || null,
      gesture: el('newRemarkGesture').value || null,
      text: {
        cs: cs.value.replace(/\s+/gu, ' ').trim(),
        en: en.value.replace(/\s+/gu, ' ').trim(),
      },
    };
    const next = editingId
      ? library.map((existing) => (existing.id === editingId ? item : existing))
      : [...library, item];
    if (await saveLibrary(next, item.id)) cancelEdit();
  };
  el('removeRemark').onclick = async () => {
    if (saving) return;
    const item = selected();
    if (!item) return;
    if (
      (await saveLibrary(library.filter((candidate) => candidate.id !== item.id))) &&
      editingId === item.id
    )
      cancelEdit();
  };
  function preview(item = selected(), automatic = false) {
    // DOM onclick supplies an event rather than a library entry.
    if (!item?.text) item = selected();
    if (saving) return;
    if (busy(automatic) || !el('speechVoice').value) {
      status('Finish the current conversation or activity before trying a remark.');
      refresh();
      return;
    }
    if (!item || !format(item.text[language()]).trim()) return;
    if (automatic && (!automaticEnvironment() || window.HlasAvatarRemarks?.prepare?.() === false))
      return;
    previewing = true;
    automaticPlaying = automatic;
    status('Preparing remark…');
    refresh();
    const accepted = window.HlasSpeech?.previewRemark({
      text: format(item.text[language()]),
      cacheAudio: true,
      emotion: item.emotion,
      canPlay: () => !automatic || (el('remarksAutomatic').checked && automaticEnvironment()),
      onPlay() {
        markPlayed(item.id);
        if (el('remarkGestures').checked) window.HlasAvatarRemarks?.play(item.gesture);
        status('Playing remark.');
      },
      onEnd(error) {
        previewing = false;
        automaticPlaying = false;
        scheduler.reset();
        window.HlasAvatarRemarks?.stop();
        status(error?.message || 'Remark preview ended.');
        refresh();
      },
    });
    if (!accepted) {
      previewing = false;
      automaticPlaying = false;
      status('Select an available voice in settings first.');
      refresh();
    } else lastId = item.id;
  }
  el('remarkMood').addEventListener('change', populate);
  for (const id of [
    'remarksAutomatic',
    'remarkIntervalMin',
    'remarkIntervalMax',
    'remarkRepeatMinutes',
    'remarkQuietHours',
    'remarkQuietStart',
    'remarkQuietEnd',
  ])
    el(id).addEventListener('change', () => {
      resetTiming();
      refresh();
    });
  el('remarkChoice').addEventListener('change', show);
  el('previewRemark').onclick = preview;
  el('stopRemark').onclick = stop;
  el('randomRemark').onclick = () => {
    const options = [...el('remarkChoice').options],
      alternatives = options.filter(
        (option) => option.value !== lastId && option.value !== el('remarkChoice').value,
      );
    const choices = alternatives.length ? alternatives : options;
    if (choices.length)
      el('remarkChoice').value = choices[Math.floor(Math.random() * choices.length)].value;
    show();
  };
  for (const [name, set] of [
    [
      'hlas:chat-state',
      (value) => {
        chatBusy = value;
      },
    ],
    [
      'hlas:manual-audio-state',
      (value) => {
        manualBusy = value;
      },
    ],
    [
      'hlas:listener-activity',
      (value) => {
        listenerBusy = value;
      },
    ],
  ]) {
    window.addEventListener(name, (event) => {
      set(!!event.detail.busy);
      if (event.detail.busy) stop();
      refresh();
    });
  }
  for (const name of ['hlas:interrupt', 'hlas:conversation-changing', 'hlas:listener-start'])
    window.addEventListener(name, stop);
  window.addEventListener('hlas:stop-all', stop);
  window.addEventListener('hlas:resource-state', () => {
    const paused = !!window.HlasResources?.active;
    if (paused === resourcePaused) return;
    resourcePaused = paused;
    if (paused) {
      resourceRemaining =
        scheduler.nextAt === null ? null : Math.max(0, scheduler.nextAt - Date.now());
    } else {
      if (resourceRemaining !== null) scheduler.nextAt = Date.now() + resourceRemaining;
      resourceRemaining = null;
      lastTick = null;
    }
    refresh();
  });
  window.addEventListener('hlas:music-state', (event) => {
    musicBusy = !!event.detail.running;
    if (musicBusy) stop();
  });
  window.addEventListener('hlas:communication-language', () => {
    stop();
    editorLanguage();
    populate();
  });
  window.addEventListener('hlas:texts-updated', () => {
    stop();
    library = window.HlasSettings.get('remarkLibrary');
    cancelEdit();
    populate();
  });
  for (const id of ['assistantGender', 'profileGender'])
    el(id)?.addEventListener('change', () => {
      stop();
      populate();
    });
  window.addEventListener('hlas:speech-state', refresh);
  window.addEventListener('hlas:microphone-state', refresh);
  el('speechVoice').addEventListener('change', refresh);
  // Activity can expire or an avatar animation can finish without a DOM event.
  const timer = setInterval(tick, 500);
  window.addEventListener('beforeunload', () => {
    clearInterval(timer);
    stop();
  });
  window.HlasRemarks = {
    get library() {
      return library;
    },
    tick,
  };
  populate();
  if (!library.length) status('The remark library is empty. Use Add remark to create one.');
})();
