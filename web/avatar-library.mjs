// The same controls move into the conversation settings drawer.
export class AvatarLibraryUI {
  constructor({ document, fetch, loadModel }) {
    this.document = document;
    this.fetch = fetch.bind(document.defaultView);
    this.loadModel = loadModel;
    this.items = [];
    this.selected = 'builtin';
    this.loaded = null;
    this.busy = true;
    this.csrf = '';
    this.el = (id) => document.getElementById(id);
    document.defaultView.addEventListener('hlas:ui-language', () => this.render());
    this.el('avatarModel').onchange = () => this.choose(this.el('avatarModel').value);
    this.el('avatarUpload').onchange = () => this.upload();
    this.el('avatarDelete').onclick = () => this.remove();
  }
  note(text, error = false) {
    this.el('avatarLibraryStatus').textContent = text;
    this.el('avatarLibraryStatus').className = error ? 'hint error' : 'hint';
  }
  controls() {
    this.el('avatarModel').disabled = this.busy || !this.items.length;
    this.el('avatarUpload').disabled = this.busy;
    this.el('avatarDelete').disabled =
      this.busy || !!this.items.find((item) => item.id === this.selected)?.builtin;
  }
  render() {
    const select = this.el('avatarModel');
    select.replaceChildren();
    const collator = new Intl.Collator(this.document.documentElement.lang || 'en', {
      sensitivity: 'base',
      numeric: true,
    });
    const items = [...this.items].sort((a, b) => {
      const nameA = a.builtin ? this.document.defaultView.HlasI18n?.t(a.name) || a.name : a.name;
      const nameB = b.builtin ? this.document.defaultView.HlasI18n?.t(b.name) || b.name : b.name;
      return collator.compare(nameA, nameB) || a.id.localeCompare(b.id);
    });
    for (const item of items) {
      const option = this.document.createElement('option');
      option.value = item.id;
      option.textContent = item.builtin
        ? this.document.defaultView.HlasI18n?.t(item.name) || item.name
        : item.name;
      select.append(option);
    }
    select.value = this.selected;
    const item = this.items.find((item) => item.id === this.selected);
    this.el('avatarModelInfo').textContent = item
      ? [
          item.title,
          item.author &&
            (this.document.defaultView.HlasI18n?.t('Author:') || 'Author:') + ' ' + item.author,
          'VRM ' + item.version,
          item.size && (item.size / 1024 / 1024).toFixed(1) + ' MiB',
          item.license &&
            (this.document.defaultView.HlasI18n?.t('License:') || 'License:') + ' ' + item.license,
          item.repairs?.length &&
            (this.document.defaultView.HlasI18n?.t('Automatic facial repairs applied.') ||
              'Automatic facial repairs applied.'),
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    const warning = this.el('avatarModelWarning'),
      capabilities = item?.capabilities;
    const missing = capabilities
      ? [
          !capabilities.mouth && 'Move its mouth while speaking',
          !capabilities.emotions && 'Show emotional expressions',
          !capabilities.blinking && 'Blink',
          !capabilities.eyeTracking && 'Track its eyes toward the camera',
        ].filter(Boolean)
      : [];
    warning.hidden = !missing.length;
    warning.textContent = missing.length
      ? `${this.document.defaultView.HlasI18n?.t('⚠ This model cannot:') || '⚠ This model cannot:'} ${missing.map((text) => this.document.defaultView.HlasI18n?.t(text) || text).join('; ')}.`
      : '';
    this.controls();
  }
  async api(path, body) {
    const response = await this.fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Local-Token': this.csrf },
            body: JSON.stringify(body),
          },
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Library request failed.');
    return result;
  }
  async refresh() {
    const data = await this.api('/api/avatars');
    this.items = data.items;
    this.selected = data.selected;
    this.csrf = data.csrf;
    this.render();
  }
  async start() {
    try {
      await this.refresh();
      try {
        const item = this.items.find((item) => item.id === this.selected);
        await this.loadModel(item.url, item);
        this.loaded = this.selected;
        this.note('Choose an avatar or add your own VRM.');
      } catch (error) {
        if (this.selected === 'builtin') throw error;
        const fallback = this.items.find((item) => item.id === 'builtin');
        await this.loadModel(fallback.url, fallback);
        await this.api('/api/avatars/select', { id: 'builtin' });
        this.selected = this.loaded = 'builtin';
        this.note(
          'The selected model cannot be displayed. A fallback avatar was loaded. ' + error.message,
          true,
        );
      }
    } catch (error) {
      this.note(error.message, true);
      throw error;
    } finally {
      this.busy = false;
      this.render();
    }
  }
  async choose(id) {
    if (this.busy) return;
    const item = this.items.find((item) => item.id === id);
    if (!item) return;
    const previous = this.loaded,
      previousSelection = this.selected;
    this.selected = id;
    this.busy = true;
    this.render();
    this.note('Loading selected avatar…');
    let changed = false;
    try {
      await this.loadModel(item.url, item);
      changed = true;
      await this.api('/api/avatars/select', { id });
      this.selected = this.loaded = id;
      this.note('Selected avatar saved.');
    } catch (error) {
      if (changed && previous) {
        try {
          const old = this.items.find((item) => item.id === previous);
          await this.loadModel(old.url, old);
        } catch {}
      }
      this.selected = previousSelection;
      this.note('Could not select avatar: ' + error.message, true);
    } finally {
      this.busy = false;
      this.render();
    }
  }
  async upload() {
    const input = this.el('avatarUpload'),
      files = [...input.files];
    if (this.busy || !files.length) return;
    this.busy = true;
    this.controls();
    let added = 0;
    try {
      for (const file of files) {
        if (!/\.vrm$/i.test(file.name) || file.size > 100 * 1024 * 1024)
          throw Error('Select VRM files up to 100 MiB.');
        this.note(`Uploading ${file.name}…`);
        const response = await this.fetch(
          '/api/avatars/upload?name=' + encodeURIComponent(file.name),
          {
            method: 'POST',
            headers: { 'Content-Type': 'model/gltf-binary', 'X-Local-Token': this.csrf },
            body: file,
          },
        );
        const result = await response.json();
        if (!response.ok) throw Error(result.error || 'Upload failed.');
        added++;
      }
      this.note(`Avatars added: ${added}. Select them from the list.`);
    } catch (error) {
      this.note(`Avatars added: ${added}. ${error.message}`, true);
    } finally {
      input.value = '';
      try {
        await this.refresh();
      } catch (error) {
        this.note(error.message, true);
      }
      this.busy = false;
      this.controls();
    }
  }
  async remove() {
    if (this.busy || !!this.items.find((item) => item.id === this.selected)?.builtin) return;
    this.busy = true;
    this.controls();
    const selected = this.selected;
    try {
      // Load the fallback before deletion; a broken renderer must not leave
      // the current model removed from disk while still selected in the UI.
      const fallback = this.items.find((item) => item.id === 'builtin');
      await this.loadModel(fallback.url, fallback);
      await this.api('/api/avatars/delete', { id: selected });
      this.loaded = 'builtin';
      await this.refresh();
      this.note('Avatar deleted. Using the fallback avatar.');
    } catch (error) {
      try {
        await this.refresh();
        if (this.selected === selected) {
          const item = this.items.find((item) => item.id === selected);
          await this.loadModel(item.url, item);
        }
      } catch {}
      this.note('Deletion failed: ' + error.message, true);
    } finally {
      this.busy = false;
      this.render();
    }
  }
}
