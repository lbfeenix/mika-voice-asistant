import { sortLibraryItems } from './library-order.mjs';
// The same controls move into the conversation settings drawer.
export class AvatarLibraryUI {
  constructor({ document, fetch, loadModel }) {
    this.document = document;
    this.fetch = fetch.bind(document.defaultView);
    this.loadModel = loadModel;
    this.items = [];
    this.selected = 'builtin';
    this.selectedAvatar = 'builtin';
    this.loaded = null;
    this.busy = true;
    this.csrf = '';
    this.el = (id) => document.getElementById(id);
    document.defaultView.addEventListener('hlas:ui-language', () => this.render());
    const options = this.el('avatarOptions');
    options.onclick = (event) => {
      const option = event.target.closest('button');
      if (!option) return;
      options.hidePopover();
      return this.choose(option.value);
    };
    options.onkeydown = (event) => {
      if (event.key === 'Escape') event.stopPropagation();
      const first = options.firstElementChild,
        last = options.lastElementChild;
      const next = {
        ArrowDown: event.target.nextElementSibling || first,
        ArrowUp: event.target.previousElementSibling || last,
        Home: first,
        End: last,
      }[event.key];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    };
    this.el('visualizationMode').onchange = () => {
      const id =
        this.el('visualizationMode').value === 'jarvis' ? this.jarvis?.id : this.selectedAvatar;
      return this.choose(id, 'visualizationStatus');
    };
    this.el('avatarUpload').onchange = () => this.upload();
    this.el('avatarDelete').onclick = () => this.remove();
  }
  get jarvis() {
    return this.items.find((item) => item.renderer === 'jarvis');
  }
  note(text, error = false, id = 'avatarLibraryStatus') {
    this.el(id).textContent = text;
    this.el(id).className = error ? 'hint error' : 'hint';
  }
  controls() {
    const avatar = this.items.find((item) => item.id === this.selectedAvatar);
    this.el('visualizationMode').disabled = this.busy || !this.jarvis;
    this.el('avatarModel').disabled = this.busy || !avatar;
    this.el('avatarUpload').disabled = this.busy;
    this.el('avatarDelete').disabled = this.busy || !avatar || avatar.builtin;
  }
  render() {
    const picker = this.el('avatarModel');
    const options = this.el('avatarOptions');
    this.el('visualizationMode').value = this.selected === this.jarvis?.id ? 'jarvis' : 'avatar';
    options.replaceChildren();
    picker.value = this.selectedAvatar;
    this.el('avatarModelName').replaceChildren();
    const items = sortLibraryItems(
      this.items.filter((item) => item.renderer !== 'jarvis'),
      this.document.documentElement.lang || 'en',
      (item) =>
        item.builtin ? this.document.defaultView.HlasI18n?.t(item.name) || item.name : item.name,
    );
    for (const item of items) {
      const option = this.document.createElement('button');
      option.type = 'button';
      option.value = item.id;
      const selected = item.id === this.selectedAvatar;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(selected));
      option.autofocus = selected;
      option.tabIndex = selected ? 0 : -1;
      option.textContent = item.builtin
        ? this.document.defaultView.HlasI18n?.t(item.name) || item.name
        : item.name;
      const preview = this.document.createElement('span');
      preview.setAttribute('aria-hidden', 'true');
      preview.style.setProperty(
        '--avatar-thumbnail',
        `url("/api/avatars/thumbnail?id=${encodeURIComponent(item.id)}")`,
      );
      if (selected) this.el('avatarModelName').append(preview.cloneNode(), option.textContent);
      option.prepend(preview);
      options.append(option);
    }
    const item = items.find((item) => item.id === this.selectedAvatar);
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
    this.selectedAvatar = data.selectedAvatar;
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
        this.selected = this.selectedAvatar = this.loaded = 'builtin';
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
  async choose(id, status) {
    const switchingMode = status === 'visualizationStatus';
    const keepVisualization = !switchingMode && this.selected === this.jarvis?.id;
    if (this.busy || id === (keepVisualization ? this.selectedAvatar : this.loaded)) return;
    const item = this.items.find((item) => item.id === id);
    if (!item) return;
    const previous = this.loaded;
    this.busy = true;
    this.controls();
    this.note(
      switchingMode ? 'Switching visualization…' : 'Loading selected avatar…',
      false,
      status,
    );
    let changed = false;
    try {
      if (keepVisualization) {
        const data = await this.api('/api/avatars/select', { id, keepVisualization });
        this.selectedAvatar = data.selectedAvatar;
        this.note('Selected avatar saved.');
        return;
      }
      let next = item;
      try {
        await this.loadModel(item.url, item);
      } catch (error) {
        if (!switchingMode || item.renderer === 'jarvis' || id === 'builtin') throw error;
        next = this.items.find((entry) => entry.id === 'builtin');
        await this.loadModel(next.url, next);
      }
      changed = true;
      const data = await this.api('/api/avatars/select', { id: next.id });
      this.selected = this.loaded = next.id;
      this.selectedAvatar = data.selectedAvatar;
      const usedFallback = next !== item;
      this.note(
        usedFallback
          ? 'The selected model cannot be displayed. A fallback avatar was loaded.'
          : switchingMode
            ? ''
            : 'Selected avatar saved.',
        usedFallback,
        status,
      );
    } catch (error) {
      if (changed && previous) {
        try {
          const old = this.items.find((item) => item.id === previous);
          await this.loadModel(old.url, old);
        } catch {}
      }
      this.note(
        switchingMode
          ? 'Could not switch visualization.'
          : 'Could not select avatar: ' + error.message,
        true,
        status,
      );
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
    if (this.el('avatarDelete').disabled) return;
    this.busy = true;
    this.controls();
    const selected = this.selectedAvatar;
    const displayed = this.loaded === selected;
    try {
      // Load the fallback before deletion; a broken renderer must not leave
      // the current model removed from disk while still selected in the UI.
      const fallback = this.items.find((item) => item.id === 'builtin');
      if (displayed) await this.loadModel(fallback.url, fallback);
      await this.api('/api/avatars/delete', { id: selected });
      if (displayed) this.loaded = 'builtin';
      await this.refresh();
      this.note('Avatar deleted. Using the fallback avatar.');
    } catch (error) {
      try {
        await this.refresh();
        if (displayed && this.selected === selected) {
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
