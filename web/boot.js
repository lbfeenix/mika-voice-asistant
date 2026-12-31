(async () => {
  'use strict';
  const startup = document.getElementById('appStartup'),
    message = document.getElementById('appStartupMessage'),
    reload = document.getElementById('appStartupReload');
  reload.addEventListener('click', () => window.location.reload());
  function script(src, module = false) {
    return new Promise((resolve, reject) => {
      const node = document.createElement('script');
      node.src = src;
      if (module) node.type = 'module';
      node.onload = resolve;
      node.onerror = () => reject(new Error('Unable to load ' + src));
      document.body.append(node);
    });
  }
  try {
    await script('/library-order.mjs', true);
    await script('/i18n.js');
    const [settingsResponse] = await Promise.all([fetch('/settings.html'), window.HlasI18n?.ready]);
    if (!settingsResponse.ok) throw new Error('Unable to load /settings.html');
    document.getElementById('sharedSettings').innerHTML = await settingsResponse.text();
    await script('/message-format.js');
    await script('/settings.js');
    await window.HlasSettings.ready;
    await script('/quest-ice.js');
    await Promise.all([script('/quest-desktop.js'), script('/mobile-desktop.js')]);
    await script('/quest-link.js');
    await script('/resources.js');
    await window.HlasResources?.ready;
    await script('/vendor/markdown.bundle.js');
    for (const name of [
      'dialogs',
      'conversation',
      'components',
      'jarvis-scene',
      'jarvis-astronomy',
      'jarvis-satellites',
      'jarvis-webgl',
      'jarvis-map-labels',
      'location',
      'jarvis',
      'jarvis-assistant',
      'display',
      'microphone-indicator',
      'google-agenda',
      'home-assistant',
      'help',
      'time',
      'weather',
      'attachments',
      'expressions',
      'voice-routing',
      'speech-chunks',
      'speech-stream',
      'voice-readiness',
      'elevenlabs',
      'gemini',
      'app',
      'listen',
      'speech',
      'voice-library',
      'conversation-vocals',
      'remarks-scheduler',
      'remarks',
      'memory',
      'daily-briefing',
      'chat',
      'library',
      'lip-sync',
    ])
      await script('/' + name + '.js');
    await script('/emoji-editor.js', true);
    await script('/vocal-library.js', true);
    await script('/reactions.mjs', true);
    await script('/codex-limits.mjs', true);
    await script('/elevenlabs-limits.mjs', true);
    await script('/development-tasks.mjs', true);
    await script('/message-translation.js');
    await script('/states.mjs', true);
    await script('/camera-presence.mjs', true);
    await script('/camera-photo.mjs', true);
    await script('/notifications.js');
    await script('/reminders.js', true);
    await script('/topics.js');
    await script('/knowledge.js');
    await script('/music-player.mjs', true);
    await script('/music-ui.mjs', true);
    await script('/vendor/avatar.bundle.js', true);
    await window.HlasAvatarReady;
    await script('/desktop.js');
    await script('/visual-workspace.mjs', true);
    await script('/knowledge-map.mjs', true);
    await script('/world-map.mjs', true);
    await script('/astronomy-workspace.mjs', true);
    document.documentElement.dataset.appState = 'ready';
    document.querySelector('main').removeAttribute('inert');
    startup.hidden = true;
    window.dispatchEvent(new CustomEvent('hlas:ready'));
  } catch (error) {
    document.documentElement.dataset.appState = 'error';
    const text = `The app did not start: ${error.message} Check the server and reload the page.`;
    message.textContent = window.HlasI18n?.t(text) ?? text;
    reload.hidden = false;
  }
})();
