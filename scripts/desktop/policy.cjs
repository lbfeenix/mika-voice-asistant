const fs = require('node:fs');
const path = require('node:path');

function readOptions(root) {
  const defaults = JSON.parse(fs.readFileSync(path.join(root, 'config.defaults.json'), 'utf8'));
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(path.join(root, '.local/config.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const options = { ...defaults.desktop, ...saved.desktop };
  for (const key of ['windowWidth', 'windowHeight', 'companionWidth', 'companionHeight']) {
    if (!Number.isInteger(options[key]) || options[key] < 240 || options[key] > 4000)
      throw Error('Invalid desktop size: ' + key);
  }
  for (const key of ['alwaysOnTop', 'clickThrough']) {
    if (typeof options[key] !== 'boolean') throw Error('Invalid desktop option: ' + key);
  }
  return options;
}

function fitBounds(bounds, area) {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: Math.round(Math.max(area.x, Math.min(bounds.x, area.x + area.width - width))),
    y: Math.round(Math.max(area.y, Math.min(bounds.y, area.y + area.height - height))),
    width,
    height,
  };
}

function trustedSender(event, contents, url) {
  return (
    event.sender === contents &&
    event.senderFrame === contents.mainFrame &&
    event.senderFrame.url === url
  );
}

function externalURL(value, origin) {
  try {
    const url = new URL(value);
    if (url.origin === origin) return url.pathname === '/auth/launch';
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function permissionAllowed(sender, contents, appURL, permission, details, origin) {
  if (
    sender !== contents ||
    details?.isMainFrame !== true ||
    details.requestingUrl !== appURL ||
    contents.mainFrame.url !== appURL ||
    !['media', 'speaker-selection', 'clipboard-sanitized-write'].includes(permission)
  )
    return false;
  try {
    const expected = new URL(appURL).origin;
    // Chromium serializes security origins with a trailing slash in these callbacks.
    for (const value of [origin, details.securityOrigin, details.embeddingOrigin]) {
      if (value !== undefined && new URL(value).origin !== expected) return false;
    }
    return true;
  } catch {
    return false;
  }
}

module.exports = { readOptions, fitBounds, trustedSender, externalURL, permissionAllowed };
