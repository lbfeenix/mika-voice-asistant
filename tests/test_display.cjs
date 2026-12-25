const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const defaults = JSON.parse(fs.readFileSync('config.defaults.json', 'utf8'));
const catalog = JSON.parse(fs.readFileSync('web/assets/frames/catalog.json', 'utf8'));
const frame = catalog.frames.find((item) => item.id === '01');
async function page(saved, desktopBridge) {
  const dom = new JSDOM(readPageHtml(), {
      url: 'http://localhost/',
      runScripts: 'outside-only',
    }),
    w = dom.window;
  if (desktopBridge) w.MikaDesktop = desktopBridge;
  let values = { ...saved };
  const patches = [];
  w.fetch = async (path, options = {}) => {
    if (options.method) {
      const patch = JSON.parse(options.body).values;
      patches.push(patch);
      values = { ...values, ...patch };
    }
    return {
      ok: true,
      json: async () =>
        path === '/assets/frames/catalog.json'
          ? JSON.parse(fs.readFileSync('web/assets/frames/catalog.json', 'utf8'))
          : path === '/api/display/images'
            ? {
                items: [
                  { id: 'a'.repeat(32), name: 'Landscape.png' },
                  { id: 'builtin-landscape', name: 'Bundled landscape', builtin: true },
                ],
              }
            : {
                values,
                defaults: defaults.settings,
                deviceDefaults: defaults.device,
                csrf: 'test',
              },
    };
  };
  w.eval(fs.readFileSync('web/theme.js', 'utf8'));
  w.eval(fs.readFileSync('web/settings.js', 'utf8'));
  await w.HlasSettings.ready;
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  w.document.querySelector('main').style.padding = '24px 32px';
  Object.defineProperties(w.document.getElementById('avatarStage'), {
    clientWidth: { value: 600, configurable: true },
    clientHeight: { value: 800, configurable: true },
  });
  w.eval(fs.readFileSync('web/display.js', 'utf8'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { dom, w, patches, el: (id) => w.document.getElementById(id) };
}
(async () => {
  const desktopIcons = [];
  const { dom, w, patches, el } = await page(
    {
      avatarDisplayMode: 'image',
      avatarBackgroundImage: 'a'.repeat(32),
      avatarPictureFrame: '01',
    },
    { setIcon: (icon) => desktopIcons.push(icon) },
  );
  const favicon = w.document.querySelector('link[rel="icon"]');
  assert.equal(favicon.getAttribute('href'), '/assets/favicon/favicon-avatar.ico');
  for (const [renderer, icon] of [
    ['jarvis', 'jarvis'],
    ['vrm', 'avatar'],
  ]) {
    el('avatarStage').dataset.avatarRenderer = renderer;
    await Promise.resolve();
    assert.equal(favicon.getAttribute('href'), `/assets/favicon/favicon-${icon}.ico`);
  }
  assert.deepEqual(desktopIcons, ['avatar', 'jarvis', 'avatar']);
  const display = el('avatarDisplayMode').closest('#displaySettings');
  assert.equal(display.parentElement.id, 'applicationSettings');
  assert.equal(display.tagName, 'FIELDSET');
  assert.equal(display.firstElementChild.textContent, 'Background and border');
  assert.equal(display.querySelector('summary'), null);
  assert.equal(display.classList.contains('card'), false);
  const pictureFields = el('displayPictureFields');
  assert.equal(pictureFields.tagName, 'DIV', 'Image settings cannot be collapsed');
  assert.equal(pictureFields.contains(el('avatarDisplayMode')), false);
  assert.ok(pictureFields.contains(el('displayImageFields')));
  assert.ok(pictureFields.contains(el('displayFrameFields')));
  assert.equal(el('avatarBackgroundImage').value, 'a'.repeat(32));
  assert.equal(el('avatarStage').dataset.background, 'image');
  assert.equal(el('avatarStage').dataset.border, 'picture');
  assert.ok(el('avatarStage').style.backgroundImage.includes('a'.repeat(32)));
  assert.equal(el('avatarCanvas').style.filter, 'contrast(1) saturate(1)');
  const backgroundBefore = el('avatarStage').style.backgroundImage;
  for (const [id, value] of [
    ['avatarColorContrast', 1.4],
    ['avatarColorSaturation', 0],
  ]) {
    assert.ok(el(id).closest('#avatarSettingsSection'));
    el(id).value = String(value);
    el(id).dispatchEvent(new w.Event('input'));
    await w.HlasSettings.flush();
    assert.ok(
      patches.some((p) => p[id] === value),
      'Color preferences persist, including explicit grayscale',
    );
    assert.equal(el(id + 'Value').textContent, Math.round(value * 100) + ' %');
  }
  assert.equal(el('avatarCanvas').style.filter, 'contrast(1.4) saturate(0)');
  assert.equal(el('avatarStage').style.filter, '', 'The background and overlays are not filtered');
  assert.equal(el('avatarStage').style.backgroundImage, backgroundBefore);
  function choose(id, value) {
    el(id).value = value;
    el(id).dispatchEvent(new w.Event('change'));
  }
  assert.equal(el('avatarBorder'), null, 'The independent border control has been removed');
  assert.deepEqual(
    [...el('avatarDisplayMode').options].map((option) => option.value),
    ['application', 'fullscreen', 'image', 'transparent'],
  );
  for (const [mode, background, border] of [
    ['fullscreen', 'transparent', 'none'],
    ['transparent', 'transparent', 'none'],
    ['application', 'gradient', 'application'],
    ['image', 'image', 'picture'],
  ]) {
    choose('avatarDisplayMode', mode);
    await w.HlasSettings.flush();
    assert.equal(el('avatarStage').dataset.border, border);
    assert.equal(el('avatarStage').dataset.background, background);
    assert.equal(el('visualWorkspace').dataset.border, border);
    assert.equal(el('visualWorkspace').dataset.background, background);
    assert.equal(w.document.body.classList.contains('display-fullscreen'), mode === 'fullscreen');
    assert.equal(pictureFields.hidden, mode !== 'image');
    assert.equal(el('displayFrameFields').hidden, mode !== 'image');
    assert.equal(el('displayImageFields').hidden, mode !== 'image');
    assert.equal(!!el('avatarStage').style.backgroundImage, mode === 'image');
    assert.equal(
      el('visualWorkspace').style.backgroundImage,
      el('avatarStage').style.backgroundImage,
    );
    assert.equal(
      el('avatarBackgroundImage').value,
      'a'.repeat(32),
      'Mode changes preserve the selected image',
    );
    assert.ok(
      patches.some((p) => p.avatarDisplayMode === mode),
      'The unified mode is persisted',
    );
  }
  assert.deepEqual(
    [...el('avatarPictureFrame').options].map((option) => option.value),
    [
      '',
      ...[...catalog.frames]
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }))
        .map((item) => item.id),
    ],
  );
  assert.equal(
    el('avatarPictureFrame').value,
    '01',
    'The saved frame is restored after catalog loading',
  );
  assert.equal(el('avatarPictureFrame').disabled, false);
  const layer = el('avatarFrameLayer');
  assert.equal(layer.hidden, false);
  assert.equal(layer.children.length, 12);
  const centers = [...layer.querySelectorAll('[data-frame-center]')];
  assert.ok(
    centers.every((center) => center.hidden),
    'Frame 01 has no center image',
  );
  assert.equal(layer.getAttribute('aria-hidden'), 'true');
  w.dispatchEvent(new w.CustomEvent('hlas:workspace-layout', { detail: { active: true } }));
  assert.equal(layer.parentElement, el('visualWorkspace'));
  assert.equal(el('avatarStage').dataset.frameVisible, 'false');
  assert.equal(el('visualWorkspace').dataset.frameVisible, 'true');
  w.dispatchEvent(new w.CustomEvent('hlas:workspace-layout', { detail: { active: false } }));
  assert.equal(layer.parentElement, el('avatarStage'));
  function checkFrameOverlap(width, height) {
    const cornerSize = Math.min(frame.cornerSize, width / 2, height / 2);
    const tileWidth = frame.sideSize[0] * (cornerSize / frame.sourceUnit);
    const start = cornerSize - Math.min(tileWidth, cornerSize);
    const horizontalLength = width - 2 * start;
    const verticalLength = height - 2 * start;
    for (const [index, left, top, length] of [
      [0, start, 0, horizontalLength],
      [1, width, start, verticalLength],
      [2, width - start, height, horizontalLength],
      [3, 0, height - start, verticalLength],
    ]) {
      const { style } = layer.children[index];
      assert.equal(style.left, left + 'px');
      assert.equal(style.top, top + 'px');
      assert.equal(style.width, length + 'px');
    }
  }
  const cornerSize = Math.min(frame.cornerSize, 664 / 2, 848 / 2);
  checkFrameOverlap(664, 848);
  assert.equal(layer.style.inset, '-24px -32px -24px -32px');
  assert.equal(el('avatarStage').dataset.frameVisible, 'true');
  assert.equal(
    el('avatarStage').style.width,
    '',
    'Frame expansion does not resize the avatar canvas container',
  );
  assert.equal(el('avatarCanvas').style.width, '');
  assert.equal(layer.children[1].style.transform, 'rotate(90deg)');
  assert.equal(
    layer.querySelector('[data-frame-corner="bottom-right"]').style.transform,
    'rotate(180deg)',
  );
  assert.equal(layer.children[0].style.height, cornerSize + 'px');
  Object.defineProperties(el('avatarStage'), {
    clientWidth: { value: 140, configurable: true },
    clientHeight: { value: 180, configurable: true },
  });
  w.dispatchEvent(new w.Event('resize'));
  checkFrameOverlap(204, 228);
  assert.equal(
    layer.children[0].style.height,
    Math.min(frame.cornerSize, 204 / 2, 228 / 2) + 'px',
    'Corners fit the expanded narrow view',
  );
  w.document.querySelector('main').style.padding = '14px 16px';
  w.dispatchEvent(new w.Event('resize'));
  assert.equal(
    layer.style.inset,
    '-14px -16px -14px -16px',
    'Frame expansion follows responsive page padding',
  );
  assert.equal(layer.children[0].style.height, Math.min(frame.cornerSize, 172 / 2, 208 / 2) + 'px');
  w.document.querySelector('main').style.padding = '0px';
  w.dispatchEvent(new w.Event('resize'));
  assert.equal(
    layer.children[0].style.height,
    Math.min(frame.cornerSize, 70, 90) + 'px',
    'An unpadded page has no extra expansion',
  );
  choose('avatarPictureFrame', '02');
  assert.ok(
    centers.every((center) => center.hidden),
    'Centers are hidden in a small view',
  );
  Object.defineProperties(el('avatarStage'), {
    clientWidth: { value: 1000, configurable: true },
    clientHeight: { value: 1000, configurable: true },
  });
  w.dispatchEvent(new w.Event('resize'));
  const decoratedFrame = catalog.frames.find((item) => item.id === '02');
  const decoratedScale = decoratedFrame.cornerSize / decoratedFrame.sourceUnit;
  const centerWidth = decoratedFrame.centerSize[0] * decoratedScale;
  const centerHeight = decoratedFrame.centerSize[1] * decoratedScale;
  const decoratedOverlap = Math.min(
    decoratedFrame.sideSize[0] * decoratedScale,
    decoratedFrame.cornerSize,
  );
  const decoratedEdgeLength = 1000 - 2 * (decoratedFrame.cornerSize - decoratedOverlap);
  for (const [index, center] of centers.entries()) {
    assert.equal(center.hidden, false);
    assert.ok(center.style.backgroundImage.includes('/assets/frames/02/center.png'));
    assert.equal(center.style.width, centerWidth + 'px');
    assert.equal(center.style.height, centerHeight + 'px');
    assert.equal(
      center.style.transform,
      `rotate(${index * 90}deg) translateX(${(decoratedEdgeLength - centerWidth) / 2}px)`,
    );
  }
  Object.defineProperty(el('avatarStage'), 'clientWidth', { value: 800, configurable: true });
  w.dispatchEvent(new w.Event('resize'));
  assert.deepEqual(
    centers.map((center) => center.hidden),
    [true, false, true, false],
  );
  choose('avatarPictureFrame', '01');
  assert.ok(centers.every((center) => center.hidden && !center.style.backgroundImage));
  choose('avatarPictureFrame', '');
  await w.HlasSettings.flush();
  assert.equal(layer.hidden, true);
  assert.equal(el('avatarStage').dataset.frameVisible, 'false');
  assert.ok(
    patches.some((p) => p.avatarPictureFrame === ''),
    'No frame is explicitly persisted',
  );
  choose('avatarPictureFrame', '01');
  choose('avatarDisplayMode', 'transparent');
  assert.equal(layer.hidden, true);
  choose('avatarDisplayMode', 'application');
  assert.equal(layer.hidden, true);
  choose('avatarDisplayMode', 'image');
  assert.equal(layer.hidden, false, 'Returning to Image preserves the selected frame');
  choose('avatarBackgroundImage', '');
  await w.HlasSettings.flush();
  assert.equal(el('avatarStage').style.backgroundImage, '');
  assert.ok(patches.some((p) => p.avatarBackgroundImage === ''));
  const reload = await page({
    avatarDisplayMode: 'fullscreen',
    avatarBackgroundImage: '',
    avatarColorContrast: 1.4,
    avatarColorSaturation: 0,
  });
  assert.equal(
    reload.el('avatarCanvas').style.filter,
    'contrast(1.4) saturate(0)',
    'Color preferences restore on page load',
  );
  assert.equal(reload.el('avatarStage').dataset.background, 'transparent');
  assert.equal(reload.w.document.body.classList.contains('display-fullscreen'), true);
  assert.equal(reload.el('avatarBackgroundImage').value, '');
  const bundled = await page({
    avatarDisplayMode: 'image',
    avatarBackgroundImage: 'builtin-landscape',
  });
  assert.equal(bundled.el('avatarBackgroundImage').value, 'builtin-landscape');
  assert.equal(bundled.el('displayImageDelete').disabled, true);
  assert.ok(bundled.el('avatarStage').style.backgroundImage.includes('builtin-landscape'));
  bundled.dom.window.close();
  dom.window.close();
  reload.dom.window.close();
  console.log(
    'OK: unified display modes, nested settings, image restoration, frame selection and responsive rotated frame pieces.',
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
