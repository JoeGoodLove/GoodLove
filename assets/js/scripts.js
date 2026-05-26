(function () {
  const GAP     = 32;
  const ROW_GAP = 24;

  // Visual order values per HTML position (0-based index) at each breakpoint
  // Matches the order: values set in CSS — odd values → row 0, etc.
  const ORDER_1024 = [1,3,5,7,9,11,13,20,17,19,2,4,6,15,8,10,12,14,16,18,21];
  const ORDER_660  = [1,4,7,10,13,16,19,2,5,8,11,14,17,20,3,6,9,12,15,18,21];

  function getNumRows() {
    return window.innerWidth <= 660 ? 3 : window.innerWidth <= 1024 ? 2 : 1;
  }

  // ─── Logo rotation on scroll ─────────────────────────────────────────────
  const logoImg = document.querySelector('.logo-wrap_img');
  let rotation = 0;
  let lastScrollY = window.scrollY;

  // ─── Logo bar state ───────────────────────────────────────────────────────
  const logoBars = [...document.querySelectorAll('.logo-bar')].map(el => ({
    el,
    inner: el.querySelector('.logo-bar_inner'),
    imgs:  [...el.querySelectorAll('.logo-bar_inner img')],
    startY:    null,
    isVisible: false,
  }));

  logoBars.forEach(state => {
    new IntersectionObserver(([e]) => {
      state.isVisible = e.isIntersecting;
    }, { threshold: 0 }).observe(state.el);
  });

  // ─── Layout: absolute-position logos into independent rows ───────────────
  function layoutBar(state) {
    const { inner, imgs } = state;
    const nRows = getNumRows();

    state.startY = null;

    // Content width = visible area inside padding; used for maxX in scroll handler
    const cs = getComputedStyle(state.el);
    state.contentW = state.el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);

    if (nRows === 1) {
      imgs.forEach(img => (img.style.cssText = ''));
      inner.style.cssText = '';
      return;
    }

    const orders = nRows === 2 ? ORDER_1024 : ORDER_660;

    // Sort by visual order, assign to rows
    const items = imgs
      .map((img, i) => ({ img, order: orders[i], row: (orders[i] - 1) % nRows }))
      .sort((a, b) => a.order - b.order);

    const rows = Array.from({ length: nRows }, () => []);
    items.forEach(it => rows[it.row].push(it.img));

    // Reset to CSS layout before measuring so sizes always reflect natural image dimensions
    imgs.forEach(img => (img.style.cssText = ''));
    inner.style.cssText = '';

    const sz = new Map(imgs.map(img => [img, img.getBoundingClientRect()]));

    const rowH = rows.map(row => Math.max(...row.map(img => sz.get(img).height)));
    const rowY = rowH.map((_, i) => rowH.slice(0, i).reduce((sum, h) => sum + h + ROW_GAP, 0));

    // Apply absolute positioning — each row is fully independent
    inner.style.position  = 'relative';
    inner.style.display   = 'block';

    let totalW = 0;
    rows.forEach((rowImgs, ri) => {
      let x = 0;
      rowImgs.forEach(img => {
        const { width: w, height: h } = sz.get(img);
        img.style.position = 'absolute';
        img.style.left = `${x}px`;
        img.style.top  = `${rowY[ri] + (rowH[ri] - h) / 2}px`;
        x += w + GAP;
      });
      totalW = Math.max(totalW, x - GAP);
    });

    inner.style.width  = `${totalW}px`;
    inner.style.height = `${rowY[nRows - 1] + rowH[nRows - 1]}px`;
  }

  // ─── Scroll handler ───────────────────────────────────────────────────────
  window.addEventListener('scroll', () => {
    const currentY = window.scrollY;

    if (logoImg) {
      rotation += (currentY - lastScrollY) * 0.3;
      logoImg.style.transform = `rotate(${rotation}deg)`;
    }
    lastScrollY = currentY;

    logoBars.forEach(state => {
      if (!state.isVisible) return;

      if (state.startY === null) {
        const rect = state.el.getBoundingClientRect();
        if ((rect.top + rect.bottom) / 2 < window.innerHeight) {
          state.startY = currentY;
        }
        return;
      }

      const maxX = state.inner.scrollWidth - state.contentW;
      if (maxX <= 0) return;

      const progress = Math.min(Math.max((currentY - state.startY) / maxX, 0), 1);
      state.inner.style.transform = `translateX(-${progress * maxX}px)`;
    });
  }, { passive: true });

  // ─── Equalize card heights within each row ───────────────────────────────
  function equalizeHeights(selector, groupSelector) {
    document.querySelectorAll(groupSelector).forEach(group => {
      const els = [...group.querySelectorAll(selector)];
      els.forEach(el => (el.style.height = ''));
      if (window.innerWidth < 835) return;
      const maxH = Math.max(...els.map(el => el.offsetHeight));
      els.forEach(el => (el.style.height = `${maxH}px`));
    });
  }

  function equalizeCards() {
    equalizeHeights('.section-whatwedo_card',     '.section-whatwedo_row');
    equalizeHeights('.section-whatwedo_innercol', '.section-whatwedo_innerrow');
  }

  // ─── Video parallax: play when top enters viewport ───────────────────────
  document.querySelectorAll('.section-video-parallax').forEach(section => {
    const iframe = section.querySelector('iframe');
    if (!iframe || typeof Vimeo === 'undefined') return;
    const player = new Vimeo.Player(iframe);
    player.setLoop(true);
    player.on('play', () => section.classList.add('is-playing'));

    // 200px rootMargin: start playing before the section edge reaches the viewport edge in either direction
    let isVisible = false;
    new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      if (entry.isIntersecting) player.play().catch(() => {});
      else player.pause().catch(() => {});
    }, { rootMargin: '200px 0px 200px 0px', threshold: 0 }).observe(section);

    // Re-attempt play once ready in case the initial play() fired before the player was initialised
    player.ready().then(() => { if (isVisible) player.play().catch(() => {}); }).catch(() => {});
  });

  // ─── Feedback video: lazy-load, user-controlled playback with sound ─────
  const feedbackVideoEl = document.querySelector('.section-feedback_video');
  if (feedbackVideoEl && typeof Vimeo !== 'undefined') {
    const iframe = feedbackVideoEl.querySelector('iframe');
    if (iframe) {
      let initialized = false;

      // Load iframe 500px before viewport so it's ready when user arrives
      new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || initialized) return;
        initialized = true;
        if (iframe.dataset.src) iframe.src = iframe.dataset.src;
        const player = new Vimeo.Player(iframe);
        // Reveal player controls once ready (fade out placeholder)
        player.ready().then(() => feedbackVideoEl.classList.add('is-playing'));
      }, { rootMargin: '500px 0px', threshold: 0 }).observe(feedbackVideoEl);
    }
  }

  // ─── Init ─────────────────────────────────────────────────────────────────
  function init() {
    logoBars.forEach(state => layoutBar(state));
    equalizeCards();
  }

  window.addEventListener('load', init);

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(init, 150);
  });

})();
