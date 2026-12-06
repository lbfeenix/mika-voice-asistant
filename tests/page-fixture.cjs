const fs = require('node:fs');
const path = require('node:path');

module.exports = function readPageHtml() {
  const web = path.join(__dirname, '../web');
  const page = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
  const settings = fs.readFileSync(path.join(web, 'settings.html'), 'utf8');
  return page.replace('<div id="sharedSettings"></div>', () => {
    return '<div id="sharedSettings">' + settings + '</div>';
  });
};

module.exports.readTemplates = function readTemplates(...ids) {
  const page = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8');
  return ids
    .map((id) => {
      const start = page.indexOf('<template id="' + id + '">');
      if (start < 0) throw new Error('Missing template: ' + id);
      return page.slice(start, page.indexOf('</template>', start) + '</template>'.length);
    })
    .join('');
};

module.exports.loadDialogs = function loadDialogs(window) {
  const methods = window.HTMLDialogElement.prototype;
  methods.show ??= function () {
    this.open = true;
  };
  methods.close ??= function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new window.Event('close'));
  };
  window.eval(fs.readFileSync(path.join(__dirname, '../web/dialogs.js'), 'utf8'));
};
