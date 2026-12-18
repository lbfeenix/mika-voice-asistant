export function confirmDeletion(document, question, name) {
  const t = (text) => document.defaultView.HlasI18n?.t(text) || text;
  return new Promise((resolve) => {
    const template = document.getElementById('deleteConfirmationTemplate');
    const dialog = template.content.firstElementChild.cloneNode(true);
    const heading = dialog.querySelector('h2');
    heading.textContent = t(question);
    dialog.setAttribute('aria-label', heading.textContent);
    dialog.querySelector('p').textContent = name;
    for (const button of dialog.querySelectorAll('button')) {
      button.textContent = t(button.textContent);
      button.onclick = () => dialog.close(button.value);
    }
    dialog.addEventListener(
      'close',
      () => {
        const confirmed = dialog.returnValue === 'yes';
        dialog.remove();
        resolve(confirmed);
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  });
}
