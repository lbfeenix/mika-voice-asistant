(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    allowed = /\.(png|jpe?g|webp|pdf|docx|txt|md|csv|json)$/i;
  const preference = (key, fallback) => window.HlasSettings?.get?.(key) ?? fallback;
  let files = [],
    busy = false,
    lastConversation;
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
      const row = document.createElement('div'),
        label = document.createElement('span'),
        remove = document.createElement('button');
      label.textContent = `${file.name} · ${Math.ceil(file.size / 1024)} kB`;
      remove.textContent = 'Odebrat';
      remove.className = 'text-button';
      remove.disabled = busy;
      remove.onclick = () => {
        files.splice(index, 1);
        render();
      };
      row.append(label, remove);
      el('attachmentList').append(row);
    });
    el('attachFiles').disabled = busy;
    window.dispatchEvent(new CustomEvent('hlas:attachments-change'));
  }
  el('attachFiles').onchange = () => {
    const next = [...files, ...el('attachFiles').files];
    el('attachFiles').value = '';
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
      el('attachmentStatus').textContent =
        'Choose supported files within the configured attachment count and size limits.';
      return;
    }
    files = next;
    el('attachmentStatus').textContent = 'Attachments will be saved and sent with the question.';
    render();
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
    hasFiles: () => files.length > 0,
    prepare: () => Promise.all(files.map(encoded)),
    clear() {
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
  window.addEventListener('hlas:chat-view', (event) => {
    if (event.detail.id && lastConversation && event.detail.id !== lastConversation)
      window.HlasAttachments.clear();
    if (event.detail.id) lastConversation = event.detail.id;
  });
})();
