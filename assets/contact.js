(() => {
  const dialog = document.getElementById('inquiry');
  const form = document.getElementById('contact-form');
  const fields = form.querySelector('fieldset');
  const inputs = [...fields.querySelectorAll('input, select, textarea')];
  const submit = form.querySelector('[type="submit"]');
  const failure = form.querySelector('.failure');
  const confirmation = dialog.querySelector('.confirmation');
  const status = document.getElementById('send-status');
  const topics = form.elements.inquiry;
  const englishTopics = [...topics.options].map(option => option.textContent);
  const japaneseTopics = ['選択してください', '採用・求人', '開発のご相談', '協業のご提案', 'その他'];
  const japanese = () => document.documentElement.lang === 'ja';

  function open(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const labels = japanese() ? japaneseTopics : englishTopics;
    [...topics.options].forEach((option, i) => { option.textContent = labels[i]; });
    dialog.showModal();
    dialog.scrollTop = 0;
    if (!confirmation.hidden) confirmation.querySelector('button').focus();
    else if (matchMedia('(pointer:fine)').matches && !fields.disabled) inputs[0].focus();
  }

  function close() {
    if (!dialog.open || dialog.classList.contains('leaving')) return;
    function finish() {
      dialog.close();
      dialog.classList.remove('leaving');
      if (!confirmation.hidden) {
        confirmation.hidden = true;
        form.hidden = false;
        status.textContent = '';
      }
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    dialog.classList.add('leaving');
    setTimeout(finish, 170);
  }

  document.querySelectorAll('[data-contact]').forEach(link => link.addEventListener('click', open));
  dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', close));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  function validate(input) {
    const text = input.value.trim();
    let valid = input.validity.valid && (!input.required || text.length > 0);
    if (input.type === 'url' && text) valid &&= /^https?:\/\//i.test(text);
    if (input.type === 'email') valid &&= /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text);
    input.setAttribute('aria-invalid', String(!valid));
    document.getElementById(input.name + '-error').hidden = valid;
    return valid;
  }
  inputs.forEach(input => {
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid') === 'true') validate(input);
    });
  });

  function sending(busy) {
    fields.disabled = busy;
    submit.disabled = busy;
    form.setAttribute('aria-busy', String(busy));
    submit.querySelector('.idle').hidden = busy;
    submit.querySelector('.busy').hidden = !busy;
    status.textContent = busy ? (japanese() ? '送信中…' : 'Sending…') : '';
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || form.hidden || form.elements.botcheck.checked) return;
    failure.hidden = true;
    const invalid = inputs.filter(input => !validate(input));
    if (invalid.length) {
      invalid[0].focus();
      return;
    }
    const data = new FormData(form);
    inputs.forEach(input => data.set(input.name, input.value.trim()));
    if (!data.get('document_link')) data.delete('document_link');
    sending(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(data)),
        signal: controller.signal,
        credentials: 'omit'
      });
      if (!response.ok || (await response.json()).success !== true) throw new Error('Unconfirmed submission');
      form.reset();
      inputs.forEach(input => input.removeAttribute('aria-invalid'));
      form.hidden = true;
      confirmation.hidden = false;
    } catch {
      failure.hidden = false;
    } finally {
      clearTimeout(timeout);
      sending(false);
    }
    if (!confirmation.hidden) {
      status.textContent = japanese() ? '送信しました' : 'Message sent';
      if (dialog.open) confirmation.querySelector('button').focus();
    } else if (dialog.open) {
      submit.focus();
      failure.scrollIntoView({block: 'nearest'});
    }
  });
})();
