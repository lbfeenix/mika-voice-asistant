(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    allowed = /\.(png|jpe?g|webp|pdf|docx|txt|md|csv|json)$/i,
    image = /\.(png|jpe?g|webp)$/i;
  const preference = (key, fallback) => window.HlasSettings?.get?.(key) ?? fallback;
  let files = [],
    busy = false,
    lastConversation;
  const previews = new Map();
  function updateModel() {
    const ollama = window.HlasLLM?.provider() === 'ollama';
    const vision = window.HlasLLM?.vision();
    const label = el('attachFilesLabel');
    const text = ollama && !vision ? 'Attach a document' : 'Attach an image or document';
    if (label && label.dataset.labelKey !== text) {
      label.dataset.labelKey = text;
      label.textContent = text;
    }
    el('attachFiles').accept =
      (vision || !ollama ? '.png,.jpg,.jpeg,.webp,' : '') +
      (!ollama ? '.pdf,' : '') +
      '.docx,.txt,.md,.csv,.json';
  }
  function release(file) {
    if (previews.has(file)) URL.revokeObjectURL(previews.get(file));
    previews.delete(file);
  }
  function updateLimits() {
    const hint = el('attachmentLimits');
    if (hint)
      hint.textContent = `Attachment limits: ${preference('attachmentMaxFiles', 4)} files, ${preference('attachmentMaxFileMiB', 5)} MiB per file, ${preference('attachmentMaxTotalMiB', 10)} MiB total.`;
  }
  window.addEventListener('hlas:runtime-settings', updateLimits);
  updateLimits();
  function render() {
    el('attachmentList').replaceChildren();
    files.forEach((file, index) => {
      const row = document
        .getElementById('attachmentRowTemplate')
        .content.firstElementChild.cloneNode(true);
      const preview = row.querySelector('[data-attachment-preview]');
      const label = row.querySelector('[data-attachment-name]');
      const remove = row.querySelector('[data-attachment-remove]');
      label.textContent = `${file.name} · ${Math.ceil(file.size / 1024)} kB`;
      remove.disabled = busy;
      remove.onclick = () => {
        release(file);
        files.splice(index, 1);
        render();
      };
      if (/^image\//.test(file.type) && URL.createObjectURL) {
        if (!previews.has(file)) previews.set(file, URL.createObjectURL(file));
        preview.src = previews.get(file);
        preview.alt = file.name;
      } else preview.remove();
      el('attachmentList').append(row);
    });
    el('attachFiles').disabled = busy;
    window.dispatchEvent(new CustomEvent('hlas:attachments-change'));
  }
  function addFiles(selected, localAction = false) {
    if (busy && !localAction)
      throw new Error('Wait for the current request before adding attachments.');
    if (
      window.HlasLLM?.provider() === 'ollama' &&
      selected.some(
        (file) => /\.pdf$/i.test(file.name) || (image.test(file.name) && !window.HlasLLM.vision()),
      )
    )
      throw new Error('This Ollama model does not support the selected attachments.');
    const next = [...files, ...selected];
    if (
      next.length > preference('attachmentMaxFiles', 4) ||
      next.some(
        (f) =>
          !allowed.test(f.name) ||
          f.size <= 0 ||
          f.size > preference('attachmentMaxFileMiB', 5) * 1048576,
      ) ||
      next.reduce((n, f) => n + f.size, 0) > preference('attachmentMaxTotalMiB', 10) * 1048576
    ) {
      throw new Error(
        'Choose supported files within the configured attachment count and size limits.',
      );
    }
    files = next;
    el('attachmentStatus').textContent = 'Attachments will be saved and sent with the question.';
    render();
  }
  el('attachFiles').onchange = () => {
    const selected = [...el('attachFiles').files];
    el('attachFiles').value = '';
    try {
      addFiles(selected);
    } catch (error) {
      el('attachmentStatus').textContent = error.message;
    }
  };
  function encoded(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] });
      reader.onerror = () => reject(new Error('Could not read attachment: ' + file.name));
      reader.readAsDataURL(file);
    });
  }
  window.HlasAttachments = {
    updateModel,
    add: (file) => addFiles([file]),
    addForLocalAction(file, valid) {
      if (!valid()) throw new Error('The local action was interrupted.');
      addFiles([file], true);
    },
    hasFiles: () => files.length > 0,
    prepare: () => Promise.all(files.map(encoded)),
    clear() {
      files.forEach(release);
      files = [];
      el('attachmentStatus').textContent = '';
      render();
    },
    setBusy(value) {
      if (busy !== value) {
        busy = value;
        render();
      }
    },
  };
  window.addEventListener('pagehide', () => {
    files.forEach(release);
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) render();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    if (event.detail.id && lastConversation && event.detail.id !== lastConversation)
      window.HlasAttachments.clear();
    if (event.detail.id) lastConversation = event.detail.id;
  });
})();
