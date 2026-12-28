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
    const resume = document.querySelector('#resume');

    function apply(lang) {
      document.documentElement.lang = lang;
      document.title = 'Shambhu Shah | ' + languages[lang].title;
      document.querySelector('meta[name=description]').content = languages[lang].description;
      resume.href = 'cv/' + languages[lang].resume;
      resume.hreflang = lang;
      controls.forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.locale === lang));
      });
    }
    controls.forEach(button => {
      button.addEventListener('click', () => {
        const lang = button.dataset.locale;
        apply(lang);
        try { localStorage.setItem(key, lang); } catch { /* The toggle still works. */ }
        const current = new URL(location.href);
        current.searchParams.set('lang', lang);
        try { history.replaceState(null, '', current); } catch { /* Some file previews restrict history. */ }
      });
    });
    apply(initial);
  });
})();
