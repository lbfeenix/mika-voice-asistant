(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  let turn = null,
    timer = null,
    revision = 0,
    pending = false,
    waitingForAudio = false;
  const closed = new Set();
  const t = (text) => window.HlasI18n?.t(text) || text;
  const selections = new Map();
  function selectedGroups(id) {
    if (!selections.has(id)) {
      const saved = window.HlasSettings?.get(id);
      selections.set(id, Array.isArray(saved) ? [...saved] : saved ? [saved] : []);
    }
    return selections.get(id);
  }
  function randomGroup(id) {
    const selected = selectedGroups(id);
    return selected[Math.floor(Math.random() * selected.length)];
  }
  function cancel() {
    if (turn !== null) closed.add(turn);
    if (closed.size > 200) closed.delete(closed.values().next().value);
    turn = null;
    revision++;
    pending = false;
    waitingForAudio = false;
    window.clearTimeout(timer);
    timer = null;
    window.HlasSpeech?.stopWaitingVocal();
  }
  function allowed() {
    return (
      turn !== null &&
      el('waitingVocalEnabled')?.checked &&
      el('speechEnabled')?.checked !== false &&
      selectedGroups('waitingVocalGroup').length > 0 &&
      !window.HlasListener?.capturing &&
      !window.HlasResources?.active
    );
  }
  function arm() {
    if (!allowed() || pending || timer !== null) return;
    const run = revision;
    const delay = Number(el('waitingVocalDelay').value);
    if (!Number.isFinite(delay) || delay < 0.5) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (run !== revision || !allowed()) return;
      if (!window.HlasSpeech?.waitingVocalAvailable) {
        arm();
        return;
      }
      pending = true;
      const accepted = window.HlasSpeech.previewVocalReactionKind({
        kind: randomGroup('waitingVocalGroup'),
        filler: true,
        allowRepeats: true,
        canPlay: () => run === revision && allowed(),
        onEnd: () => {
          if (run !== revision) return;
          pending = false;
          // Speech releases the completed session after invoking onEnd.
          Promise.resolve().then(arm);
        },
      });
      if (!accepted) {
        pending = false;
        arm();
      }
    }, delay * 1000);
  }
  window.addEventListener('hlas:answer-stream', ({ detail }) => {
    if (!detail.own || !['answering', 'done'].includes(detail.phase)) {
      cancel();
      return;
    }
    if (
      detail.phase === 'done' &&
      (!el('autoSpeak')?.checked || !window.SpeechChunks.clean(detail.text || '').trim())
    ) {
      cancel();
      return;
    }
    if (closed.has(detail.turn)) return;
    if (turn !== detail.turn) {
      cancel();
      if (detail.phase === 'done') return;
      turn = detail.turn;
    }
    waitingForAudio = detail.phase === 'done';
    arm();
  });
  window.addEventListener('hlas:speech-target', ({ detail }) => {
    if (detail.active) cancel();
  });
  for (const event of [
    'beforeunload',
    'hlas:interrupt',
    'hlas:listener-start',
    'hlas:listener-stop',
    'hlas:microphone-start',
    'hlas:new-question',
    'hlas:speech-stop',
    'hlas:stop-all',
    'hlas:user-speech-start',
    'hlas:waiting-vocal-stop',
    'hlas:communication-language',
  ])
    window.addEventListener(event, cancel);
  window.addEventListener('hlas:resource-state', () => {
    if (window.HlasResources?.active) cancel();
  });
  for (const id of [
    'speechVoice',
    'assistantGender',
    'speechEnabled',
    'waitingVocalEnabled',
    'waitingVocalDelay',
    'waitingVocalGroup',
  ])
    el(id)?.addEventListener('change', cancel);
  el('autoSpeak')?.addEventListener('change', () => {
    if (waitingForAudio && !el('autoSpeak').checked) cancel();
  });
  function groups() {
    const language = el('uiLanguage')?.value || 'en';
    const label = (item) =>
      item.labels?.[language] || item.labels?.en || item.labels?.cs || item.id;
    const options = { sensitivity: 'base', numeric: true };
    const compare =
      window.HlasNameOrder?.(language, options) ?? new Intl.Collator(language, options).compare;
    const items = [...(window.HlasVocalLibrary?.groups() || [])].sort(
      (a, b) =>
        Number(!!(b.system || b.builtin)) - Number(!!(a.system || a.builtin)) ||
        compare(label(a), label(b)) ||
        compare(a.id, b.id),
    );
    for (const id of ['waitingVocalGroup', 'monologueVocalGroup']) {
      const node = el(id);
      if (!node) continue;
      const selected = selectedGroups(id);
      const choices = [
        ...items,
        ...selected
          .filter((value) => !items.some((item) => item.id === value))
          .map((value) => ({
            id: value,
            labels: { en: `${t('Unavailable saved sound')} · ${value}` },
          })),
      ].sort(
        (a, b) =>
          Number(!!(b.system || b.builtin)) - Number(!!(a.system || a.builtin)) ||
          compare(label(a), label(b)) ||
          compare(a.id, b.id),
      );
      node.replaceChildren();
      for (const item of choices) {
        const row = document
            .getElementById('conversationVocalsCheckboxTemplate')
            .content.firstElementChild.cloneNode(true),
          input = row.children[0],
          name = row.children[1];
        input.value = item.id;
        input.checked = selected.includes(item.id);
        name.dataset.i18nIgnore = '';
        name.textContent = label(item);
        node.append(row);
        input.addEventListener('change', () => {
          const previous = selectedGroups(id);
          const next = Array.from(
            node.querySelectorAll('input:checked'),
            (checkbox) => checkbox.value,
          );
          selections.set(id, next);
          try {
            window.HlasSettings.setVocalGroups(id, next);
          } catch (error) {
            selections.set(id, previous);
            groups();
            window.HlasSettings?.notify?.(error.message, true);
          }
        });
      }
      if (!choices.length) {
        const hint = document
          .getElementById('conversationVocalsHintTemplate')
          .content.firstElementChild.cloneNode(true);
        hint.textContent = t('No vocal reaction groups. Add a group below.');
        node.append(hint);
      }
    }
  }
  for (const event of ['hlas:vocal-library', 'hlas:ui-language'])
    window.addEventListener(event, groups);
  groups();

  let recording = { id: null, active: false, seconds: 0, warning: false },
    monologueTimer = null,
    monologueRevision = 0,
    monologuePending = false,
    monologueStopped = false,
    nextReaction = null;
  const monologueDelay = () => Number(el('monologueVocalDelay')?.value);
  function clearMonologue() {
    monologueRevision++;
    window.clearTimeout(monologueTimer);
    monologueTimer = null;
    const owned = monologuePending;
    monologuePending = false;
    if (owned) window.HlasSpeech?.stopCaptureReaction();
  }
  function monologueAllowed() {
    return (
      recording.active &&
      !recording.warning &&
      !recording.limited &&
      !monologueStopped &&
      el('monologueVocalEnabled')?.checked &&
      el('speechEnabled')?.checked !== false &&
      selectedGroups('monologueVocalGroup').length > 0 &&
      !!window.HlasListener?.capturePlaybackAllowed &&
      !window.HlasResources?.active
    );
  }
  function armMonologue() {
    const delay = monologueDelay();
    if (
      !monologueAllowed() ||
      monologuePending ||
      monologueTimer !== null ||
      !Number.isFinite(delay) ||
      delay < 0.5 ||
      window.HlasSpeech?.busy ||
      window.HlasReactions?.busy
    )
      return;
    nextReaction ??= recording.seconds + delay;
    const run = monologueRevision;
    monologueTimer = window.setTimeout(
      () => {
        monologueTimer = null;
        if (run !== monologueRevision || !monologueAllowed()) return;
        if (
          recording.seconds < nextReaction ||
          window.HlasSpeech?.busy ||
          window.HlasReactions?.busy
        ) {
          armMonologue();
          return;
        }
        monologuePending = true;
        const accepted = window.HlasSpeech.previewVocalReactionKind({
          kind: randomGroup('monologueVocalGroup'),
          allowRepeats: true,
          duringCapture: true,
          canPlay: () => run === monologueRevision && monologueAllowed(),
          onEnd: () => {
            if (run !== monologueRevision) return;
            monologuePending = false;
            nextReaction = recording.seconds + delay;
            Promise.resolve().then(armMonologue);
          },
        });
        if (!accepted) {
          monologuePending = false;
          nextReaction = recording.seconds + delay;
        }
      },
      Math.max(100, (nextReaction - recording.seconds) * 1000),
    );
  }
  window.addEventListener('hlas:recording-state', ({ detail }) => {
    if (detail.id !== recording.id) {
      clearMonologue();
      nextReaction = null;
      monologueStopped = false;
    }
    recording = detail;
    if (!monologueAllowed()) clearMonologue();
    else armMonologue();
  });
  window.addEventListener('hlas:recording-event', () => {
    // The warning owns the rest of this recording; no acknowledgement may overtake it.
    recording.warning = true;
    clearMonologue();
  });
  for (const event of [
    'beforeunload',
    'hlas:interrupt',
    'hlas:listener-stop',
    'hlas:microphone-start',
    'hlas:new-question',
    'hlas:speech-stop',
    'hlas:stop-all',
    'hlas:communication-language',
    'hlas:waiting-vocal-stop',
  ])
    window.addEventListener(event, () => {
      monologueStopped = true;
      clearMonologue();
    });
  for (const id of [
    'assistantGender',
    'speechVoice',
    'speechSpeed',
    'speechEnabled',
    'recordingPlaybackMode',
    'monologueVocalDelay',
    'monologueVocalEnabled',
    'monologueVocalGroup',
  ])
    el(id)?.addEventListener('change', () => {
      clearMonologue();
      nextReaction = null;
      monologueStopped = false;
      armMonologue();
    });
})();
