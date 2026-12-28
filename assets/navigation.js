(() => {
  const header = document.querySelector('header');
  const sections = [...header.querySelectorAll('nav a:not([data-contact])')].map(link => ({
    link, target: document.querySelector(link.hash)
  }));
  const root = document.documentElement;
  let active;

  function update() {
    const edge = header.offsetHeight;
    const marker = edge + Math.min(100, (innerHeight - edge) * .2);
    const atEnd = scrollY + innerHeight >= root.scrollHeight - 2;
    let current = sections.findLast(({ target }) => target.getBoundingClientRect().top <= marker);
    // On tall screens several links share the same final scroll position.
    if (atEnd) {
      current = sections.find(({ link, target }) =>
        link.hash === location.hash && target.getBoundingClientRect().top >= edge - 4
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
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(header);
  observer.observe(document.querySelector('main'));
  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
  window.addEventListener('hashchange', update);
})();
