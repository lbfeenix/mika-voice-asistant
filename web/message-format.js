(() => {
  'use strict';
  // Editable speech supports ICU named arguments and nested gender select expressions.
  function parse(text) {
    if (typeof text !== 'string' || text.length > 40039)
      throw Error('Invalid message template length.');
    let position = 0;
    const whitespace = () => {
      while (position < text.length && /\s/u.test(text[position])) position++;
    };
    const token = () => {
      whitespace();
      const match = text.slice(position).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      if (!match) throw Error('Expected an ICU argument or selector name.');
      position += match[0].length;
      whitespace();
      return match[0];
    };
    function message(nested = false, depth = 0) {
      if (depth > 12) throw Error('ICU templates may nest at most 12 levels.');
      const nodes = [];
      let literal = '';
      while (position < text.length) {
        const char = text[position];
        if (char === "'") {
          if (text.slice(position, position + 2) === "''") {
            literal += "'";
            position += 2;
            continue;
          }
          if (position + 1 < text.length && '{}'.includes(text[position + 1])) {
            position++;
            while (position < text.length) {
              if (text.slice(position, position + 2) === "''") {
                literal += "'";
                position += 2;
              } else if (text[position] === "'") {
                position++;
                break;
              } else literal += text[position++];
            }
            continue;
          }
        }
        if (char === '}') {
          if (!nested) throw Error('Unexpected closing brace in ICU template.');
          position++;
          if (literal) nodes.push(literal);
          return nodes;
        }
        if (char !== '{') {
          literal += char;
          position++;
          continue;
        }
        if (literal) nodes.push(literal);
        literal = '';
        position++;
        const name = token();
        if (text[position] === '}') {
          position++;
          nodes.push({ name });
          continue;
        }
        if (text[position++] !== ',') throw Error('Unclosed ICU argument.');
        if (token() !== 'select') throw Error('Only ICU named arguments and select are supported.');
        if (!['assistantGender', 'userGender'].includes(name))
          throw Error('ICU select requires assistantGender or userGender.');
        if (text[position++] !== ',') throw Error('Expected a comma after ICU select.');
        const branches = Object.create(null);
        whitespace();
        while (position < text.length && text[position] !== '}') {
          const key = token();
          if (!['female', 'male', 'other'].includes(key) || Object.hasOwn(branches, key))
            throw Error('Use unique female, male and other ICU selectors.');
          if (text[position++] !== '{') throw Error('Expected a braced ICU select branch.');
          branches[key] = message(true, depth + 1);
          whitespace();
        }
        if (position >= text.length || !Object.hasOwn(branches, 'other'))
          throw Error('ICU select requires a closing brace and an other branch.');
        position++;
        nodes.push({ name, branches });
      }
      if (nested) throw Error('Unclosed ICU select branch.');
      if (literal) nodes.push(literal);
      return nodes;
    }
    return message();
  }
  function format(text, arguments_ = {}, settings = window.HlasSettings) {
    const gender = { feminine: 'female', masculine: 'male' },
      values = {
        assistantGender: gender[settings?.get('assistantGender')] || 'female',
        userGender: gender[settings?.get('profileGender')] || 'male',
        assistant: settings?.get('assistantName') || '',
        user: settings?.get('profileName') || settings?.get('profileDisplayName') || '',
        ...arguments_,
      };
    const render = (nodes) =>
      nodes
        .map((node) => {
          if (typeof node === 'string') return node;
          if (node.branches) return render(node.branches[values[node.name]] || node.branches.other);
          return Object.hasOwn(values, node.name) ? String(values[node.name]) : `{${node.name}}`;
        })
        .join('');
    return render(parse(text));
  }
  function bindEditor(node) {
    node.dataset.messageTemplate = '';
    const preview = document
      .getElementById('messageFormatPreviewTemplate')
      .content.firstElementChild.cloneNode(true);
    preview.dataset.i18nIgnore = '';
    node.after(preview);
    const update = () => {
      try {
        const rendered = node.value
          .split(/\r?\n/u)
          .map((line) => format(line))
          .join('\n');
        node.setCustomValidity('');
        preview.textContent = rendered;
        preview.hidden = node.hidden || rendered === node.value;
        preview.classList.remove('error');
      } catch (error) {
        const message = window.HlasI18n?.t(error.message) ?? error.message;
        node.setCustomValidity(message);
        preview.hidden = node.hidden;
        preview.textContent = message;
        preview.classList.add('error');
      }
    };
    node.addEventListener('input', update);
    node.addEventListener('hlas:template-update', update);
    update();
  }
  for (const id of [
    'assistantGender',
    'profileGender',
    'assistantName',
    'profileName',
    'profileDisplayName',
  ])
    document.getElementById(id)?.addEventListener('change', () => {
      for (const node of document.querySelectorAll('[data-message-template]'))
        node.dispatchEvent(new Event('hlas:template-update'));
    });
  window.HlasMessageFormat = { bindEditor, format, parse };
})();
