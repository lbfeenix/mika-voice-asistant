export function mountDevelopmentTasks(document, window) {
  const el = (id) => document.getElementById(id);
  const panel = el('developmentTasks');
  if (!panel) return;
  const developmentTab = el('developmentTab');
  const tabs = [...developmentTab.parentElement.querySelectorAll('[role="tab"]')];
  const project = el('developmentProjectPath');
  const prompt = el('developmentTaskPrompt');
  const agent = el('developmentAgent');
  const translate = (text) => window.HlasI18n?.t(text) ?? text;
  const statusLabels = {
    starting: 'Connecting to the development agent…',
    running: 'The agent is working…',
    stopping: 'Stopping the task…',
    completed: 'The agent finished the task.',
    interrupted: 'The task was stopped.',
    failed: 'The task failed.',
  };
  const active = (task) => ['starting', 'running', 'stopping'].includes(task?.status);
  const approvalLabels = {
    command: 'Approve this command?',
    file: 'Approve this file change?',
    permissions: 'Grant the agent additional permissions?',
  };
  const phases = {
    inProgress: 'Running',
    in_progress: 'Running',
    pending: 'Pending',
    completed: 'Completed',
    failed: 'Failed',
    declined: 'Declined',
  };
  let task = null,
    busy = false,
    timer = null,
    revision = 0;
  const rendered = new Map();
  const text = (node, value) => {
    if (node.textContent !== value) node.textContent = value;
  };
  const make = (tag, value, className = '') => {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = className;
    return node;
  };
  const button = (label, action) => {
    const node = make('button', label, 'secondary');
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  async function request(suffix = '', body) {
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    const response = await window.fetch(
      '/api/development-tasks' + suffix,
      body
        ? {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : { headers },
    );
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  function displayOutput(id, value) {
    const node = el(id);
    text(node, value);
    node.hidden = !value;
  }
  function displayList(id, entries, create) {
    const node = el(id);
    const previous = rendered.get(id) || new Map();
    const next = new Map();
    for (const [key, value] of entries) {
      const signature = JSON.stringify(value);
      const old = previous.get(key);
      next.set(key, old?.signature === signature ? old : { signature, node: create(key, value) });
    }
    if (next.size !== previous.size || [...next].some(([key, item]) => previous.get(key) !== item))
      node.replaceChildren(...[...next.values()].map((item) => item.node));
    rendered.set(id, next);
  }
  function showApproval(id, approval) {
    const card = make('section', '', 'form-group development-approval');
    const taskId = task.id;
    card.append(make('h4', approvalLabels[approval.kind]));
    const details = [
      approval.reason,
      approval.command,
      approval.cwd,
      approval.network && `${approval.network.protocol}://${approval.network.host}`,
      approval.permissions && JSON.stringify(approval.permissions, null, 2),
      approval.grantRoot,
      ...approval.files,
    ].filter(Boolean);
    if (details.length) card.append(make('pre', details.join('\n'), 'development-output'));
    const actions = make('div', '', 'button-row');
    if (approval.canAccept)
      actions.append(
        button('Allow once', () =>
          act('/approval', { taskId, approvalId: id, decision: 'accept' }),
        ),
      );
    actions.append(
      button('Decline', () => act('/approval', { taskId, approvalId: id, decision: 'decline' })),
    );
    card.append(actions);
    return card;
  }
  function showCommand(_id, command) {
    const node = document.createElement('section');
    node.append(make('pre', command.command, 'development-output'));
    const label = make('p', '', 'hint');
    label.append(make('span', phases[command.status] || command.status));
    if (Number.isInteger(command.exitCode)) {
      label.append(' · ', make('span', 'Exit code'), ` ${command.exitCode}`);
    }
    node.append(label);
    if (command.output) node.append(make('pre', command.output, 'development-output'));
    return node;
  }
  function showFile(file) {
    const node = document.createElement('li');
    const taskId = task.id;
    const open = button(file, () => act('/open', { taskId, file }));
    open.className = 'text-button';
    open.setAttribute('data-i18n-ignore', '');
    node.append(open);
    return node;
  }
  function render(next) {
    if (next?.id !== task?.id) {
      rendered.clear();
      for (const id of ['developmentApprovals', 'developmentCommands', 'developmentFiles'])
        el(id).replaceChildren();
    }
    task = next;
    el('developmentTaskResult').hidden = !task;
    text(el('developmentTaskStatus'), translate(statusLabels[task?.status] || ''));
    el('developmentStopTask').hidden = !active(task);
    controls();
    if (!task) return;
    const agentName = [...agent.options].find((option) => option.value === task.agent)?.textContent;
    text(el('developmentRunningTask'), `${agentName} · ${task.project}\n${task.prompt}`);
    if (task.error) text(el('developmentTaskError'), translate(task.error));
    displayOutput('developmentAgentMessage', task.message || '');
    displayOutput('developmentDiff', task.diff || '');
    el('developmentDiffTruncated').hidden = !task.diffTruncated;
    const approvals = Object.entries(task.approvals || {});
    const commands = Object.entries(task.commands || {});
    displayList('developmentApprovals', approvals, showApproval);
    displayList('developmentCommands', commands, showCommand);
    displayList(
      'developmentFiles',
      task.files.map((file) => [file, file]),
      showFile,
    );
    el('developmentCommandDetails').hidden = !commands.length;
    el('developmentFileDetails').hidden = !task.files.length && !task.diff;
    if (approvals.length) panel.open = true;
  }
  function controls() {
    el('developmentStartTask').disabled =
      busy || active(task) || !project.value.trim() || !prompt.value.trim();
    el('developmentOpenProject').disabled = busy || !project.value.trim();
    el('developmentStopTask').disabled = busy || task?.status === 'stopping';
    for (const node of el('developmentApprovals').querySelectorAll('button'))
      node.disabled = busy || task?.status !== 'running';
  }
  async function refresh() {
    if (busy) return;
    const current = ++revision;
    try {
      const result = await request();
      if (current === revision) render(result.task);
    } catch (error) {
      if (current === revision) text(el('developmentTaskError'), translate(error.message));
    } finally {
      schedule();
    }
  }
  function selectTab(tab) {
    const developmentWasHidden = panel.hidden;
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      el(item.getAttribute('aria-controls')).hidden = !selected;
    }
    if (developmentWasHidden && !panel.hidden) void refresh();
  }
  function schedule() {
    if (timer !== null || (panel.hidden && !active(task))) return;
    timer = window.setTimeout(
      () => {
        timer = null;
        void refresh();
      },
      active(task) ? 1000 : 3000,
    );
  }
  async function act(suffix, body) {
    if (busy) return;
    busy = true;
    ++revision;
    controls();
    text(el('developmentTaskError'), '');
    try {
      const result = await request(suffix, body);
      if (Object.hasOwn(result, 'task')) render(result.task);
      return true;
    } catch (error) {
      text(el('developmentTaskError'), translate(error.message));
      return false;
    } finally {
      busy = false;
      controls();
      schedule();
    }
  }
  async function start() {
    if (el('developmentStartTask').disabled) return;
    if (
      await act('/start', {
        project: project.value.trim(),
        prompt: prompt.value.trim(),
        agent: agent.value,
      })
    )
      react('development-start');
  }
  function react(event) {
    if (window.HlasReactions?.definition(event)?.enabled) window.HlasReactions.request(event);
  }
  function draft(value, proposedAgent) {
    if (typeof value !== 'string' || !value.trim() || value.length > prompt.maxLength)
      throw new Error('Enter a task of 1 to 12,000 characters.');
    selectTab(developmentTab);
    if ([...agent.options].some((option) => option.value === proposedAgent)) {
      agent.value = proposedAgent;
    }
    prompt.value = value;
    controls();
    react('development-draft');
  }
  function phrases(event) {
    const definition = window.HlasReactions?.definition(event);
    if (!definition?.enabled) return [];
    return (definition.phrases[el('communicationLanguage').value] || [])
      .map((phrase) => window.HlasMessageFormat?.format(phrase) ?? phrase)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
  }
  function voice(value, addressed, afterPrefix) {
    const startPhrases = phrases('development-start');
    const exactMatch = startPhrases.some((phrase) => afterPrefix(value, phrase) === '');
    // Accept the known transcription variant when the canonical phrase is configured.
    const czechRecognitionVariant =
      el('communicationLanguage').value === 'cs' &&
      afterPrefix(value, 'zpust vývojovou úlohu') === '' &&
      startPhrases.some((phrase) => afterPrefix(phrase, 'spusť vývojovou úlohu') === '');
    if (exactMatch || czechRecognitionVariant) {
      selectTab(developmentTab);
      if (!addressed) return 'Say the start command with the assistant’s address.';
      if (active(task) || busy) return 'A development task is already running.';
      if (!project.value.trim()) return 'Enter the absolute path to an existing project folder.';
      if (!prompt.value.trim()) return 'Enter a task of 1 to 12,000 characters.';
      void start();
      return 'Submitting the development task…';
    }
    for (const phrase of phrases('development-draft')) {
      const rest = afterPrefix(value, phrase);
      if (rest === null) continue;
      if (!rest) {
        selectTab(developmentTab);
        return 'Say the task after the voice phrase.';
      }
      draft(rest);
      return 'The development task draft is ready.';
    }
    return '';
  }
  function voiceHint() {
    const address = el('assistantAddress').value;
    const draftPhrase = phrases('development-draft')[0],
      startPhrase = phrases('development-start')[0];
    text(
      el('developmentVoiceHint'),
      [
        draftPhrase &&
          translate('Dictate with “{0}” followed by the task.').replace(
            '{0}',
            `${address}, ${draftPhrase}`,
          ),
        startPhrase &&
          translate('Send the draft with “{0}”.').replace('{0}', `${address}, ${startPhrase}`),
      ]
        .filter(Boolean)
        .join(' '),
    );
  }
  el('developmentTaskForm').addEventListener('submit', (event) => {
    event.preventDefault();
    void start();
  });
  el('developmentOpenProject').addEventListener('click', () =>
    act('/open', { project: project.value.trim() }),
  );
  el('developmentStopTask').addEventListener('click', () => act('/stop', { taskId: task.id }));
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  }
  for (const field of [project, prompt]) field.addEventListener('input', controls);
  for (const event of ['hlas:communication-language', 'hlas:event-phrases', 'hlas:ui-language'])
    window.addEventListener(event, voiceHint);
  el('assistantAddress').addEventListener('input', voiceHint);
  controls();
  voiceHint();
  void refresh();
  return { draft, voice };
}

if (typeof window !== 'undefined')
  window.HlasDevelopmentTasks = mountDevelopmentTasks(document, window);
