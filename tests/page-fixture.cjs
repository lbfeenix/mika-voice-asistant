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
