(() => {
  const header = document.querySelector('header');
  const sections = [...header.querySelectorAll('nav a:not([data-contact])')].map(link => ({
    link, target: document.querySelector(link.hash)
  }));
  const root = document.documentElement;
  const bar = header.querySelector('.section-progress');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let active;
  let selected = location.hash || history.state?.section;
  let animations = [];

  function update() {
    const edge = header.offsetHeight;
    const marker = edge + Math.min(100, (innerHeight - edge) * .2);
    const atEnd = scrollY + innerHeight >= root.scrollHeight - 2;
    let current = sections.findLast(({ target }) => target.getBoundingClientRect().top <= marker);
    // On tall screens several links share the same final scroll position.
    if (atEnd) {
      current = sections.find(({ link, target }) =>
        link.hash === selected && target.getBoundingClientRect().top >= edge - 4
      ) || sections.at(-1);
    }
    header.classList.toggle('is-scrolled', scrollY > 1);
    if (current === active) return;
    active?.link.removeAttribute('aria-current');
    current?.link.setAttribute('aria-current', 'location');
    active = current;
  }

  function measure() {
    root.style.setProperty('--header-height', header.offsetHeight + 'px');
    update();
  }

  // Keep real fragment links for bookmarks, new tabs, and navigation without JS.
  // An ordinary click records the section without cycling through URL fragments.
  function navigate(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey) return;
    const hash = event.currentTarget.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();

    if (selected !== hash) {
      const url = new URL(location.href);
      url.hash = '';
      try { history.pushState({section: hash}, '', url); }
      catch { /* Local file previews can restrict history updates. */ }
    }
    selected = hash;
    target.scrollIntoView({block: 'start', behavior: 'instant'});
    const focus = hash === '#top' ? header.querySelector('.name') : target;
    focus.focus({preventScroll: true});
    update();

    // Fade in just the destination so two pages of text never overlap.
    animations.forEach(animation => animation.cancel());
    if (reducedMotion.matches || !bar.animate) return;
    animations = [...document.querySelectorAll('main, footer')].map(el =>
      el.animate([{opacity: .45}, {opacity: 1}], {duration: 210, easing: 'ease-out'})
    );
    animations.push(bar.animate([
      {transform: 'scaleX(0)', opacity: 1},
      {transform: 'scaleX(1)', opacity: 1, offset: .75},
      {transform: 'scaleX(1)', opacity: 0}
    ], {duration: 360, easing: 'ease-out'}));
  }

  for (const link of document.querySelectorAll('a[href^="#"]:not([data-contact])')) {
    link.addEventListener('click', navigate);
  }
  function restore() {
    animations.forEach(animation => animation.cancel());
    selected = location.hash || history.state?.section;
    const target = selected && document.getElementById(selected.slice(1));
    if (target && target !== document.body) target.focus({preventScroll: true});
    update();
  }
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(header);
  observer.observe(document.querySelector('main'));
  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
})();
