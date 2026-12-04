import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { mountDevelopmentTasks } from '../web/development-tasks.mjs';

const require = createRequire(import.meta.url);
const VoiceRouting = require('../web/voice-routing.js');
const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'));
const { document } = dom.window;
const el = (id) => document.getElementById(id);
const language = document.createElement('input');
language.id = 'communicationLanguage';
language.value = 'cs';
document.body.append(language);
const address = document.createElement('input');
address.id = 'assistantAddress';
address.value = 'Miko';
document.body.append(address);
const state = {
  id: 'task',
  status: 'running',
  agent: 'claude-code',
  project: 'D:\\Project',
  prompt: 'Oprav chybu.',
  files: [],
  commands: {},
  approvals: {},
};
const reactions = [];
const calls = [];
const definitions = {
  'development-draft': { enabled: true, phrases: { cs: ['Vytvoř vývojovou úlohu'] } },
  'development-start': { enabled: true, phrases: { cs: ['spusť vývojovou úlohu'] } },
};
let savedTask = null;
dom.window.HlasSettings = { csrf: 'token' };
dom.window.HlasReactions = {
  definition: (id) => definitions[id],
  request: (id) => reactions.push(id),
};
dom.window.fetch = async (path, options) => {
  assert.equal(options.headers['X-Local-Token'], 'token');
  if (options.body) {
    calls.push([path, JSON.parse(options.body)]);
    savedTask = { ...state, status: 'starting' };
  }
  return { ok: true, json: async () => ({ task: savedTask }) };
};
const api = mountDevelopmentTasks(document, dom.window);
try {
  const conversationTab = el('conversationTab');
  const developmentTab = el('developmentTab');
  const conversationPanel = el('conversationPanel');
  const developmentPanel = el('developmentTasks');
  assert.equal(document.querySelector('#companionChat [role="tablist"]').children.length, 2);
  assert.equal(developmentPanel.closest('.companion-side').id, 'companionChat');
  assert.equal(conversationTab.getAttribute('aria-selected'), 'true');
  assert.equal(conversationPanel.hidden, false);
  assert.equal(developmentPanel.hidden, true);

  conversationTab.dispatchEvent(
    new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }),
  );
  assert.equal(document.activeElement, developmentTab);
  assert.equal(developmentTab.getAttribute('aria-selected'), 'true');
  assert.equal(conversationPanel.hidden, true);
  assert.equal(developmentPanel.hidden, false);
  conversationTab.click();
  assert.equal(developmentPanel.hidden, true);

  assert.equal(api.voice('Jiná otázka', true, VoiceRouting.afterPrefix), '');
  const project = el('developmentProjectPath');
  project.value = state.project;
  project.dispatchEvent(new dom.window.Event('input'));
  api.draft('Původní přepis modelového požadavku.', state.agent);
  assert.equal(developmentPanel.hidden, false);
  assert.equal(conversationPanel.hidden, true);
  assert.equal(el('developmentAgent').value, state.agent);
  assert.equal(el('developmentTaskPrompt').value, 'Původní přepis modelového požadavku.');
  conversationTab.click();
  assert.equal(
    api.voice('Vytvor vyvojovou ulohu, Oprav chybu.', true, VoiceRouting.afterPrefix),
    'The development task draft is ready.',
  );
  assert.equal(el('developmentTaskPrompt').value, state.prompt);
  assert.equal(developmentPanel.hidden, false);
  assert.deepEqual(calls, []);
  assert.equal(api.voice('Spusť vývojovou úlohu i testy', true, VoiceRouting.afterPrefix), '');
  assert.equal(
    api.voice('Spusť vývojovou úlohu', false, VoiceRouting.afterPrefix),
    'Say the start command with the assistant’s address.',
  );
  assert.deepEqual(calls, []);
  const startReaction = definitions['development-start'];
  startReaction.enabled = false;
  assert.equal(api.voice('zpust vývojovou úlohu.', true, VoiceRouting.afterPrefix), '');
  startReaction.enabled = true;
  startReaction.phrases.cs = ['Pošli zadání'];
  assert.equal(api.voice('zpust vývojovou úlohu.', true, VoiceRouting.afterPrefix), '');
  startReaction.phrases.cs = [];
  assert.equal(api.voice('zpust vývojovou úlohu.', true, VoiceRouting.afterPrefix), '');
  startReaction.phrases.cs = ['spusť vývojovou úlohu'];
  assert.equal(api.voice('zpust vývojovou úlohu i testy', true, VoiceRouting.afterPrefix), '');
  assert.deepEqual(calls, []);

  await Promise.resolve();
  const transcript = 'Miko, zpust vývojovou úlohu.';
  const routing = new VoiceRouting({ address: address.value });
  const routed = routing.route(transcript);
  assert.equal(routed.kind, 'question');
  assert.equal(
    api.voice(
      routed.text,
      VoiceRouting.afterPrefix(transcript, routing.address) !== null,
      VoiceRouting.afterPrefix,
    ),
    'Submitting the development task…',
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [
    [
      '/api/development-tasks/start',
      { agent: state.agent, project: state.project, prompt: state.prompt },
    ],
  ]);
  assert.deepEqual(reactions, ['development-draft', 'development-draft', 'development-start']);
  assert.equal(el('developmentTaskPrompt').value, state.prompt);
  assert.equal(el('developmentTaskStatus').textContent, 'Connecting to the development agent…');
  assert.match(el('developmentRunningTask').textContent, /Claude Code/);
  savedTask = { ...state, status: 'failed', error: 'The development agent disconnected.' };
  conversationTab.click();
  developmentTab.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el('developmentTaskError').textContent, savedTask.error);
  assert.equal(el('developmentStartTask').disabled, false);
  assert.equal(el('developmentTaskPrompt').value, state.prompt);
} finally {
  dom.window.close();
}
