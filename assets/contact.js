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
  const messages = {
    en: {
      required: 'Required',
      email: 'e.g. a@example.com',
      url: 'e.g. https://…'
    },
    ja: {
      required: '必須です',
      email: '例：a@example.com',
      url: '例：https://…'
    }
  };

  function open(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (dialog.open) return;
    const labels = japanese() ? japaneseTopics : englishTopics;
    [...topics.options].forEach((option, i) => { option.textContent = labels[i]; });
    // A saved draft can be reopened after changing languages.
    inputs.filter(input => input.getAttribute('aria-invalid') === 'true').forEach(validate);
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.classList.add('visible');
    if (!confirmation.hidden) confirmation.querySelector('button').focus();
    else if (matchMedia('(pointer:fine)').matches && !fields.disabled) inputs[0].focus();
  }

  function close() {
    if (!dialog.open || !dialog.classList.contains('visible')) return;
    dialog.classList.remove('visible');
    // Wait for the actual transition, including shorter reversals on quick taps.
    const fade = dialog.getAnimations().find(animation => animation.transitionProperty === 'opacity');
    if (fade) {
      fade.finished.then(finishClose, finishClose);
    } else {
      finishClose();
    }
  }

  function finishClose() {
    dialog.close();
    if (!confirmation.hidden) {
      confirmation.hidden = true;
      form.hidden = false;
      status.textContent = '';
    }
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
    const missing = input.required && !text;
    let valid = input.validity.valid && !missing;
    if (input.type === 'url' && text) valid &&= /^https?:\/\//i.test(text);
    if (input.type === 'email') valid &&= /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text);
    const error = document.getElementById(input.name + '-error');
    error.hidden = valid;
    if (valid) {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    } else {
      const copy = messages[document.documentElement.lang];
      error.textContent = missing ? copy.required : copy[input.type] || input.validationMessage;
      error.classList.toggle('missing', missing);
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    }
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
      const first = invalid[0];
      first.focus({preventScroll: true});
      first.closest('.field').scrollIntoView({block: 'nearest', behavior: 'instant'});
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
