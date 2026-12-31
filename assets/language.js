(() => {
  const languages = {
    en: {
      title: 'Software Engineer', resume: 'Shambhu_Shah_Resume.pdf',
      description: 'Shambhu Shah is a software engineer in Osaka specializing in Java backend development, enterprise applications and healthcare data pipelines.'
    },
    ja: {
      title: 'ソフトウェアエンジニア', resume: 'Shambhu_Shah_Resume_jp.pdf',
      description: '大阪で働くソフトウェアエンジニア、Shambhu Shahのポートフォリオです。Javaによるバックエンド開発、業務システム、医療データ処理の実績を紹介します。'
    }
  };
  const key = 'shambhu-portfolio-language';
  const url = new URL(location.href);
  const valid = lang => lang === 'en' || lang === 'ja';
  const requested = url.searchParams.get('lang');
  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Private browsing */ }
  const initial = valid(requested) ? requested : valid(saved) ? saved :
    navigator.language.startsWith('ja') ? 'ja' : 'en';
  document.documentElement.lang = initial;

  document.addEventListener('DOMContentLoaded', () => {
    const controls = document.querySelectorAll('[data-locale]');
    const cvLinks = document.querySelectorAll('.cv-actions a');
    const header = document.querySelector('header');
    const landmarks = document.querySelectorAll('main section, article, dl > div, footer');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let requestedLang = initial;

    function apply(lang) {
      document.documentElement.lang = lang;
      document.title = 'Shambhu Shah | ' + languages[lang].title;
      document.querySelector('meta[name=description]').content = languages[lang].description;
      cvLinks.forEach(link => {
        link.href = 'cv/' + languages[lang].resume;
        link.hreflang = lang;
        if (link.hasAttribute('download')) link.title = link.querySelector('[lang=' + lang + ']').textContent;
      });
      controls.forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.locale === lang));
      });
    }
    function switchLanguage(lang) {
      // A newer tap can arrive before the browser takes the old page snapshot.
      if (lang !== requestedLang || lang === document.documentElement.lang) return;
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const edge = header.offsetHeight;
      // Include the 24px project scroll margin even at fractional pixel positions.
      const anchor = [...landmarks].findLast(el => Math.round(el.getBoundingClientRect().top) <= edge + 24);
      const offset = anchor && anchor.getBoundingClientRect().top - edge;

      apply(lang);
      if (atEnd) {
        window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'instant'});
      } else if (anchor && scrollY > 0) {
        const shift = anchor.getBoundingClientRect().top - header.offsetHeight - offset;
        if (Math.abs(shift) >= 1) window.scrollBy({top: shift, behavior: 'instant'});
      }
      try { localStorage.setItem(key, lang); } catch { /* The toggle still works. */ }
      const current = new URL(location.href);
      current.searchParams.set('lang', lang);
      try { history.replaceState(history.state, '', current); } catch { /* Some file previews restrict history. */ }
    }

    window.addEventListener('popstate', () => {
      const lang = new URL(location.href).searchParams.get('lang');
      requestedLang = valid(lang) ? lang : initial;
      if (document.documentElement.lang !== requestedLang) apply(requestedLang);
    });

    controls.forEach(button => button.addEventListener('click', () => {
      const lang = button.dataset.locale;
      if (lang === requestedLang) return;
      requestedLang = lang;
      if (reducedMotion.matches) {
        switchLanguage(lang);
      } else if (document.startViewTransition) {
        document.startViewTransition(() => switchLanguage(lang));
      } else {
        switchLanguage(lang);
        for (const el of document.querySelectorAll('nav, main, footer')) {
          el.animate([{opacity: .5}, {opacity: 1}], {duration: 160, easing: 'ease-out'});
        }
      }
    }));
    apply(initial);
  });
})();
