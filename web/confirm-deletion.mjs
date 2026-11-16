export function confirmDeletion(document, question, name) {
  const t = (text) => document.defaultView.HlasI18n?.t(text) || text;
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'delete-confirmation';
    const heading = document.createElement('h2');
    heading.id = 'delete-confirmation-title';
    heading.textContent = t(question);
    dialog.setAttribute('aria-labelledby', heading.id);
    const item = document.createElement('p');
    item.textContent = name;
    item.dataset.i18nIgnore = '';
    const actions = document.createElement('div');
    actions.className = 'reaction-actions';
    const yes = document.createElement('button'),
      no = document.createElement('button');
    yes.type = no.type = 'button';
    yes.textContent = t('Yes');
    no.textContent = t('No');
    no.className = 'secondary';
    no.autofocus = true;
    yes.onclick = () => dialog.close('yes');
    no.onclick = () => dialog.close('no');
    dialog.addEventListener(
      'close',
      () => {
        const confirmed = dialog.returnValue === 'yes';
        dialog.remove();
        resolve(confirmed);
      },
      { once: true },
    );
    actions.append(no, yes);
    dialog.append(heading, item, actions);
    document.body.append(dialog);
    dialog.showModal();
  });
}
