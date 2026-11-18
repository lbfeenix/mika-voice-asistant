import { LoadingManager } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeGroundModel } from './avatar-ground.mjs';
import { sortLibraryItems } from './library-order.mjs';

export class AvatarGroundUI {
  constructor({ document, fetch, ground, update }) {
    this.document = document;
    this.window = document.defaultView;
    this.fetch = fetch;
    this.ground = ground;
    this.update = update;
    this.settings = this.window.HlasSettings;
    this.el = (id) => document.getElementById(id);
    this.items = [];
    this.version = 0;
    this.loaded = '';
    this.pending = '';
    this.busy = false;
    this.el('avatarGround').addEventListener('change', () => this.apply());
    this.el('avatarGroundModel').addEventListener('change', () => this.apply());
    this.el('avatarGroundColor').addEventListener('input', () => this.apply());
    this.el('avatarGroundColor').addEventListener('change', () => this.apply());
    for (const id of ['avatarGroundScale', 'avatarGroundRotation', 'avatarGroundOffset'])
      this.el(id).addEventListener('change', () => this.apply());
    this.el('avatarGroundUpload').addEventListener('change', () => this.upload());
    this.el('avatarGroundDelete').addEventListener('click', () => this.remove());
    this.window.addEventListener('hlas:ui-language', () => this.render());
  }

  note(text, error = false) {
    this.el('avatarGroundStatus').textContent = text;
    this.el('avatarGroundStatus').className = error ? 'hint error' : 'hint';
  }

  select(id, value) {
    this.el(id).value = value;
    this.el(id).dispatchEvent(new this.window.Event('change', { bubbles: true }));
  }

  controls() {
    const mode = this.el('avatarGround').value;
    this.el('avatarGroundColor').disabled = !['pedestal', 'floor'].includes(mode);
    this.el('avatarGroundCustom').hidden = mode !== 'custom';
    this.el('avatarGroundUpload').disabled = this.busy;
    this.el('avatarGroundModel').disabled = this.busy;
    const selected = this.el('avatarGroundModel').value;
    this.el('avatarGroundDelete').disabled =
      this.busy || !selected || this.items.some((item) => item.id === selected && item.builtin);
  }

  render() {
    const select = this.el('avatarGroundModel');
    const selected = this.settings.get('avatarGroundModel');
    const empty = this.document.createElement('option');
    empty.value = '';
    empty.textContent = this.window.HlasI18n?.t('No pedestal selected') || 'No pedestal selected';
    const options = sortLibraryItems(this.items, this.document.documentElement.lang || 'en').map(
      (item) => {
        const option = this.document.createElement('option');
        option.value = item.id;
        option.textContent = item.name;
        option.setAttribute('data-i18n-ignore', '');
        return option;
      },
    );
    if (selected && !this.items.some((item) => item.id === selected)) {
      const missing = this.document.createElement('option');
      missing.value = selected;
      missing.textContent =
        this.window.HlasI18n?.t('Unavailable pedestal') || 'Unavailable pedestal';
      options.push(missing);
    }
    select.replaceChildren(empty, ...options);
    this.settings.restoreSelect('avatarGroundModel');
    this.controls();
  }

  async request(path, options = {}) {
    const response = await this.fetch(path, {
      ...options,
      headers: { 'X-Local-Token': this.settings.csrf, ...options.headers },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save custom pedestals.');
    return data;
  }

  async refresh() {
    this.items = (await this.request('/api/ground')).items;
    this.render();
  }

  apply() {
    this.controls();
    this.ground.setColor(this.el('avatarGroundColor').value);
    const ids = ['avatarGroundScale', 'avatarGroundRotation', 'avatarGroundOffset'];
    const valid = ids.every((id) => this.el(id).value !== '' && this.el(id).checkValidity());
    if (valid) this.ground.setTransform(...ids.map((id) => Number(this.el(id).value)));
    this.update();
    const selected = this.el('avatarGroundModel').value;
    if (this.el('avatarGround').value !== 'custom') {
      this.version++;
      this.pending = '';
      return;
    }
    if (!selected) {
      this.version++;
      this.pending = '';
      this.loaded = '';
      this.ground.clearCustom();
      this.update();
      this.note('Upload or select a custom pedestal.');
    } else if (selected !== this.loaded && selected !== this.pending) {
      return this.load(selected);
    }
  }

  async load(identifier) {
    const version = ++this.version;
    this.pending = identifier;
    this.note('Loading custom pedestal…');
    let candidate = null;
    try {
      const response = await this.fetch('/api/ground/model?id=' + encodeURIComponent(identifier));
      if (!response.ok) throw new Error('Could not load the custom pedestal.');
      const buffer = await response.arrayBuffer();
      if (version !== this.version) return;
      const manager = new LoadingManager();
      manager.setURLModifier((url) => {
        if (!url.startsWith('blob:') && !url.startsWith('data:'))
          throw new Error('Embed all textures and buffers in the GLB file.');
        return url;
      });
      const gltf = await new GLTFLoader(manager).parseAsync(buffer, '');
      candidate = gltf.scene;
      if (version !== this.version) return;
      this.ground.setCustomModel(candidate);
      candidate = null;
      this.loaded = identifier;
      this.update();
      this.note('Custom pedestal ready.');
    } catch (error) {
      if (version !== this.version) return;
      this.ground.clearCustom();
      this.loaded = '';
      this.update();
      this.note(error.message, true);
    } finally {
      if (candidate) disposeGroundModel(candidate);
      if (version === this.version) this.pending = '';
    }
  }

  async upload() {
    const files = Array.from(this.el('avatarGroundUpload').files || []);
    if (!files.length || this.busy) return;
    this.busy = true;
    this.controls();
    try {
      let identifier;
      for (const file of files) {
        if (!/\.glb$/i.test(file.name) || file.size > 50 * 1024 * 1024)
          throw new Error('Select a self-contained GLB model up to 50 MiB.');
        const data = await this.request(
          '/api/ground/upload?name=' + encodeURIComponent(file.name),
          {
            method: 'POST',
            body: file,
          },
        );
        identifier = data.id;
      }
      await this.refresh();
      this.select('avatarGroundModel', identifier);
      this.select('avatarGround', 'custom');
    } catch (error) {
      this.note(error.message, true);
      await this.refresh().catch(() => {});
    } finally {
      this.busy = false;
      this.el('avatarGroundUpload').value = '';
      this.controls();
    }
  }

  async remove() {
    const identifier = this.el('avatarGroundModel').value;
    if (
      !identifier ||
      this.busy ||
      this.items.some((item) => item.id === identifier && item.builtin) ||
      !this.window.confirm(
        this.window.HlasI18n?.t('Delete this custom pedestal?') || 'Delete this custom pedestal?',
      )
    )
      return;
    this.busy = true;
    this.controls();
    try {
      await this.settings.flush();
      await this.request('/api/ground/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: identifier }),
      });
      this.select('avatarGroundModel', '');
      this.select('avatarGround', 'none');
      await this.refresh();
      this.note('Custom pedestal deleted.');
    } catch (error) {
      this.note(error.message, true);
    } finally {
      this.busy = false;
      this.controls();
    }
  }

  dispose() {
    this.version++;
  }

  async start() {
    this.busy = true;
    this.controls();
    try {
      await this.refresh();
      await this.apply();
    } catch (error) {
      this.note(error.message, true);
    } finally {
      this.busy = false;
      this.controls();
    }
  }
}
