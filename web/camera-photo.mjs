import { cameraStreams } from './camera-stream.mjs';
import { commandText } from './avatar-commands.mjs';

export function mountPhotoCamera(document, window, { acquire, encode } = {}) {
  const el = (id) => document.getElementById(id);
  const dialog = el('cameraPhotoDialog');
  if (!dialog) return;
  const video = el('cameraPhotoVideo');
  const t = (message) => window.HlasI18n?.t(message) || message;
  const settings = (key) => window.HlasSettings?.get(key);
  const events = { open: 'photo-open', capture: 'photo-capture', cancel: 'photo-cancel' };
  const getStream = acquire || ((device) => cameraStreams(window).acquire(device));
  const snapshot =
    encode ||
    (() =>
      new Promise((resolve, reject) => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('The camera image could not be captured.'));
          },
          'image/jpeg',
          0.9,
        );
      }));
  let session = null,
    busy = false,
    deferredClose = false,
    modelPhoto = false,
    capturing = false,
    message = '',
    conversation = el('conversationPicker')?.value || '';
  const catalog = () =>
    (window.HlasReactions?.library || [])
      .filter((item) => item.enabled && Object.values(events).includes(item.event))
      .map((item) => ({
        definition: item,
        phrases: (item.phrases[el('communicationLanguage').value] || []).map(
          (text) => window.HlasMessageFormat?.format(text) ?? text,
        ),
        label: window.HlasReactions.label(item),
      }));
  function render() {
    el('openPhotoCamera').disabled = busy || !!window.HlasResources?.active;
    el('takeCameraPhoto').disabled =
      busy ||
      capturing ||
      !session?.lease ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight;
    el('cameraPhotoStatus').textContent = t(message);
    const address = el('assistantAddress')?.value.trim() || '';
    const examples = catalog()
      .filter((item) => item.phrases.length)
      .map((item) => `${address}, ${item.phrases[0]}`)
      .join(' · ');
    el('cameraPhotoCommands').textContent = examples;
  }
  function close(status = '', notifyCancellation = true) {
    const previous = session;
    session = null;
    capturing = false;
    previous?.cancelPreview?.();
    previous?.lease?.release();
    video.pause();
    video.srcObject = null;
    if (dialog.open) dialog.close();
    message = status;
    render();
    if (previous && notifyCancellation) window.HlasReactions?.run(events.cancel);
    return !!previous;
  }
  async function open(ticket) {
    if (busy && !ticket?.modelAction)
      throw new Error('Wait for the current request before taking a photo.');
    if (ticket?.modelAction) modelPhoto = true;
    if (document.hidden || window.HlasResources?.active)
      throw new Error('Photo capture is unavailable while the page is hidden or saving resources.');
    if (session) return;
    const current = { conversation };
    session = current;
    message = 'Opening photo camera…';
    try {
      dialog.showModal();
      render();
      const lease = await getStream(settings('cameraDevice') || '');
      if (session !== current) {
        lease.release();
        return;
      }
      current.lease = lease;
      const track = lease.stream.getVideoTracks()[0];
      track.addEventListener('ended', () => {
        if (session === current) {
          close();
          window.HlasSettings?.notify('The camera is unavailable. Try opening it again.', true);
        }
      });
      video.muted = true;
      video.playsInline = true;
      video.srcObject = lease.stream;
      let previewTimer;
      try {
        await new Promise((resolve, reject) => {
          current.cancelPreview = () => reject(new Error('Photo camera was closed.'));
          previewTimer = window.setTimeout(
            () =>
              reject(
                new Error(
                  'The camera did not provide a live image. Check the selected camera and try again.',
                ),
              ),
            15000,
          );
          Promise.resolve(video.play()).then(resolve, reject);
        });
      } finally {
        window.clearTimeout(previewTimer);
        delete current.cancelPreview;
      }
      if (session !== current) return;
      message = 'Frame your photo, then choose Take photo. Nothing is sent yet.';
      render();
      return true;
    } catch (error) {
      if (session !== current) return;
      close();
      if (error.name === 'NotAllowedError')
        throw new Error('Camera permission was denied. Allow access and try again.');
      throw error;
    }
  }
  async function capture(ticket) {
    if (!session?.lease) throw new Error('Open the photo camera and wait for its preview first.');
    if (busy && !ticket?.modelAction)
      throw new Error('Wait for the current request before taking a photo.');
    if (ticket?.modelAction) modelPhoto = true;
    if (capturing) return;
    const current = session;
    const track = current.lease.stream.getVideoTracks()[0];
    if (
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight ||
      track.readyState !== 'live' ||
      track.muted
    )
      throw new Error('Wait for a live camera image before taking the photo.');
    capturing = true;
    message = 'Taking photo…';
    render();
    try {
      const blob = await snapshot(video);
      if (session !== current || (busy && !ticket?.modelAction)) return;
      const name = 'camera-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg';
      const file = new window.File([blob], name, { type: 'image/jpeg' });
      if (ticket?.modelAction) window.HlasAttachments.addForLocalAction(file, ticket.valid);
      else window.HlasAttachments.add(file);
      close('', false);
      el('attachmentStatus').textContent = t(
        'Photo attached. Add your question and send when ready.',
      );
      el('question').focus();
      return true;
    } catch (error) {
      if (session === current) throw error;
    } finally {
      if (session === current) {
        capturing = false;
        render();
      }
    }
  }
  async function perform(action) {
    try {
      const completed = await operations[action]();
      if (completed) window.HlasReactions?.run(events[action]);
    } catch (error) {
      message = error.message || 'Photo capture failed.';
      render();
      if (!dialog.open) window.HlasSettings?.notify(message, true);
    }
  }
  // Explicit cancellation already has a reaction owner in perform() or request().
  const operations = { open, capture, cancel: () => close('', false) };
  for (const [action, event] of Object.entries(events))
    window.HlasReactions?.registerOperation?.(event, (ticket) => operations[action](ticket));
  el('openPhotoCamera').addEventListener('click', () => void perform('open'));
  el('takeCameraPhoto').addEventListener('click', () => void perform('capture'));
  el('cancelCameraPhoto').addEventListener('click', () => void perform('cancel'));
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void perform('cancel');
  });
  dialog.addEventListener('close', () => {
    if (session) close();
  });
  video.addEventListener('loadeddata', render);
  el('cameraDevice')?.addEventListener('change', () => close());
  window.addEventListener('hlas:camera-command', (event) => {
    const text = commandText(event.detail.text);
    const command = catalog().find((item) =>
      item.phrases.some((phrase) => commandText(phrase) === text),
    );
    if (!command) return;
    event.preventDefault();
    event.detail.status = t(command.label);
    if (!event.detail.probe)
      window.HlasReactions.request(command.definition.event, { definition: command.definition });
  });
  window.addEventListener('hlas:animation-vocabulary', (event) => {
    event.detail.phrases.push(...catalog().flatMap((item) => item.phrases));
  });
  window.addEventListener('hlas:chat-state', (event) => {
    busy = !!event.detail.busy;
    if (busy && event.detail.photoCommandPending) {
      deferredClose = true;
    } else if (busy || (deferredClose && !modelPhoto)) {
      close();
    }
    if (!busy) {
      deferredClose = false;
      modelPhoto = false;
    }
    render();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    if (!event.detail.id) return;
    if (session && session.conversation && event.detail.id !== session.conversation) close();
    conversation = event.detail.id;
    if (session) session.conversation = conversation;
  });
  const suspend = () => {
    if (document.hidden || window.HlasResources?.active) close();
    render();
  };
  document.addEventListener('visibilitychange', suspend);
  window.addEventListener('hlas:resource-state', suspend);
  window.addEventListener('pagehide', () => close());
  window.addEventListener('hlas:ui-language', render);
  window.addEventListener('hlas:communication-language', render);
  window.addEventListener('hlas:event-phrases', render);
  const api = {
    open,
    capture,
    cancel: close,
    catalog,
    get active() {
      return !!session;
    },
  };
  window.HlasPhotoCamera = api;
  render();
  window.dispatchEvent(new window.Event('hlas:local-commands-changed'));
  return api;
}

if (typeof window !== 'undefined') mountPhotoCamera(document, window);
