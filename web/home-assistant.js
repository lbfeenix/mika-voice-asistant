(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    t = (text) => window.HlasI18n?.t(text) || text;
  const controls = ['homeSave', 'homeTest', 'homeDelete', 'homeUrl', 'homeToken', 'homeEnabled'];
  let csrf = '',
    saved = false,
    dirty = false;
  function note(message) {
    el('homeStatus').textContent = t(message);
  }
  function apply(value) {
    el('homeUrl').value = value.url || '';
    el('homeEnabled').checked = !!value.enabled;
    saved = !!value.has_token;
    const tokenField = el('homeToken');
    tokenField.value = '';
    tokenField.placeholder = saved ? '••••••••' : '';
    dirty = false;
    note(
      saved
        ? 'Home Assistant token saved. Test the connection before use.'
        : 'Home Assistant is not configured.',
    );
  }
  async function request(path, body) {
    const response = await fetch(
      '/api/home-assistant' + path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
            body: JSON.stringify(body),
          },
    );
    const value = await response.json();
    if (!response.ok)
      throw new Error(value.error || 'Could not update the Home Assistant connection.');
    return value;
  }
  function busy(value) {
    for (const id of controls) el(id).disabled = value;
    el('homeTest').disabled = value || !saved || dirty;
  }
  async function action(work) {
    busy(true);
    try {
      await work();
    } catch (error) {
      note(error.message);
    } finally {
      busy(false);
    }
  }
  el('homeSave').onclick = () =>
    action(async () => {
      const body = {
        url: el('homeUrl').value.trim(),
        token: el('homeToken').value.trim(),
        enabled: el('homeEnabled').checked,
      };
      try {
        apply(await request('', body));
      } finally {
        el('homeToken').value = '';
      }
    });
  el('homeTest').onclick = () =>
    action(async () => {
      if (!saved) throw new Error('Save the Home Assistant connection first.');
      note('Checking Home Assistant…');
      const value = await request('/test', {});
      note(value.message);
    });
  el('homeDelete').onclick = () => action(async () => apply(await request('/delete', {})));
  for (const id of ['homeUrl', 'homeToken', 'homeEnabled'])
    el(id).addEventListener('input', () => {
      dirty = true;
      el('homeTest').disabled = true;
      note('Save changes before testing the connection.');
    });
  busy(true);
  request('')
    .then((value) => {
      csrf = value.csrf;
      apply(value);
      busy(false);
    })
    .catch((error) => note(error.message));
})();
