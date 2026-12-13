/**
 * Fartir Cut — Adaptador leve sobre o Matriz Stage Engine
 * Substitui os 926 linhas legadas por um conector limpo de UI, idiomas, contorno e atmosfera.
 */
(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const { clamp, smoothstep: phase } = window.MatrizStageUtils;

  const root = document.documentElement;
  const header = $('#topbar');
  const brand = $('#logo');
  const hero = $('.hero');
  const next = $('#next');
  const cue = $('.cue');
  const copy = $('#copy');
  const square = $('.square');
  const shade = $('.shade');
  const spill = $('.spill');
  const glow = $('.glow');
  const signature = $('.signature');
  const action = $('.last-action');
  const demo = $('#demonstracao');
  const watch = $('#watch');
  const sample = $('#sample');
  const menu = $('#menu');
  const menuKey = $('#menukey');
  const resultLink = $('#menu [data-result]');
  const silhouette = $('#contour');
  const trails = $('.trails');
  const near = $('.near');
  const far = $('.far');
  const dust = $('.embers');
  const narrow = matchMedia('(max-aspect-ratio: 11/10)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Particulas leves de fundo
  let seed = 187;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 16; i++) {
    const spark = document.createElement('i');
    spark.style.left = 100 * rnd() + '%';
    spark.style.top = 100 * rnd() + '%';
    spark.style.width = 1 + rnd() ** 3 * 2.2 + 'px';
    spark.style.opacity = String(rnd() ** 2 * 0.45 + 0.1);
    dust.append(spark);
  }

  // Contorno SVG sincronizado exatamente ao quadro desenhado pelo Worker
  let outlineFrame = -1;
  function updateContour(frame) {
    if (!window.CUT_OUTLINES) return;
    const index = Math.min(467, Math.max(0, frame));
    if (index === outlineFrame) return;
    if ((index >= 444) !== (outlineFrame >= 444)) {
      square.style.filter = index >= 444 ? 'url(#ink)' : '';
    }
    outlineFrame = index;
    const paths = window.CUT_OUTLINES[index].map((q, k) => {
      const rx = k < 2 ? 0.145 : 0.10;
      const ry = k < 2 ? 0.068 : 0.06;
      const pt = (a, b, f) =>
        Math.round(q[2 * a] + (q[2 * b] - q[2 * a]) * f) + ' ' +
        Math.round(q[2 * a + 1] + (q[2 * b + 1] - q[2 * a + 1]) * f);
      let d = '';
      for (let a = 0; a < 4; a++) {
        const prev = (a + 3) % 4, nxt = (a + 1) % 4;
        const r1 = a % 2 ? rx : ry, r2 = a % 2 ? ry : rx;
        d += (a ? 'L' : 'M') + pt(a, prev, r1) +
          'C' + pt(a, prev, r1 * 0.448) + ' ' + pt(a, nxt, r2 * 0.448) + ' ' + pt(a, nxt, r2);
      }
      return d + 'Z';
    });
    silhouette.setAttribute('d', paths.join(''));
  }

  // Traducao e textos das 8 cenas (14 idiomas preservados)
  let labels = null;
  let slides = [];
  let active = -1;
  let stage = null;

  function makeEl(tag, cls, value) {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = value;
    return el;
  }

  function updateCue() {
    if (!labels) return;
    const first = active <= 0;
    const last = active === slides.length - 1;
    next.classList.toggle('first', first);
    next.classList.toggle('last', last);
    const perksStr = window.CUT_I18N?.STRINGS?.[root.lang]?.nav_perks || 'Vantagens';
    cue.textContent = last ? perksStr : first ? labels.scroll : labels.more;
  }

  function fitTitles() {
    if (!labels || !slides.length) return;
    const titles = slides.map(s => s.querySelector('.title'));
    titles.forEach(t => { t.style.fontSize = ''; });
    const price = $('.amount strong');
    if (price) price.style.fontSize = '';
    const available = slides[0].clientWidth * 0.987;
    const sizes = titles.map(title => {
      const [a, b] = title.children;
      const px = parseFloat(getComputedStyle(title).fontSize);
      const needed = narrow.matches
        ? a.scrollWidth + b.scrollWidth + px * 0.28
        : Math.max(a.scrollWidth, b.scrollWidth * 1.03);
      return px * Math.min(1, available / Math.max(1, needed));
    });
    if (price) {
      const priceScale = $('.deal').clientWidth / Math.max(price.offsetWidth, 1);
      if (priceScale < 1) price.style.fontSize = parseFloat(getComputedStyle(price).fontSize) * priceScale * 0.96 + 'px';
    }
    titles.forEach((title, i) => { title.style.fontSize = sizes[i] + 'px'; });
    updateCue();
    stage?.measure();
  }

  function displayScene(lane) {
    if (!slides.length) return;
    const scene = Math.round(lane);
    if (scene !== active) {
      active = scene;
      slides.forEach((panel, i) => panel.setAttribute('aria-hidden', String(i !== active)));
      updateCue();
    }
    if (reduced.matches) lane = scene;
    slides.forEach((panel, i) => {
      const distance = i - lane;
      const d = Math.abs(distance);
      const visible = d < 0.71;
      panel.classList.toggle('is-shown', visible);
      if (!visible) return;
      panel.style.opacity = String(1 - phase(d, 0.29, 0.71));
      panel.style.transform = `translate3d(0, ${distance * 111 - 50}%, 0)`;
    });
  }

  function onI18n({ detail: { lang } }) {
    labels = window.CUT_SCENES[lang] || window.CUT_SCENES['pt-BR'];
    copy.dir = lang === 'ar' ? 'rtl' : 'ltr';
    copy.classList.toggle('plain', /^(ru|tr|ar|hi|ko|ja|zh-CN|de)$/.test(lang));
    cue.dir = copy.dir;
    $$('[data-result]').forEach(el => { el.textContent = labels.result; });
    $('[data-back]').textContent = labels.back;
    resultLink.hidden = demo.hidden;
    slides = labels.scenes.map(([tag, lead, act, desc], i) => {
      const panel = document.createElement('div');
      panel.className = 'scene';
      const title = document.createElement(i ? 'h2' : 'h1');
      title.className = 'title';
      title.append(makeEl('span', 'lead', lead), ' ', makeEl('b', 'action', act));
      panel.append(makeEl('p', 'kicker', tag), title, makeEl('p', 'desc', desc));
      return panel;
    });
    copy.replaceChildren(...slides);
    active = -1;
    fitTitles();
    document.fonts.ready.then(fitTitles);
  }

  // Inicializacao do Motor Universal MatrizStage a partir de stage.config.json
  async function boot() {
    root.classList.add('enhanced');
    const cfg = await (await fetch('stage.config.json')).json();
    const params = new URLSearchParams(location.search);
    if (params.get('fallback') === '1') cfg.media.forceFallback = true;
    if (params.get('tier')) cfg.media.forceTier = Number(params.get('tier'));

    const pause = 15.55;
    stage = new window.MatrizStage(cfg, {
      getExitInset: () => Math.max(0, 100 - ($('.feature-copy')?.offsetTop || 0)),
      onFramePainted: (frame) => updateContour(frame),
      onPaint: ({ y, lane, time, outgoing, endProgress, height, range, portrait, reduced: isReduced }) => {
        const incoming = phase(endProgress, 0.25, 0.74);
        const middle = outgoing * (1 - incoming);
        const exit = phase(endProgress, 0.35, 0.85);
        const t = time + (18 - pause) * clamp((endProgress - 0.19) / 0.81);

        const textLane = lane > 3 && lane < 4 ? lane + 0.14 * Math.sin((lane - 3) * Math.PI) : lane;
        displayScene(textLane);

        // Atmosfera puramente em transform3d + opacity
        if (!isReduced) {
          const v = t / 18;
          const a = Math.sin(t * 0.8), b = Math.cos(0.69 * t);
          const cut = phase(t, 1.25, 2.1) * (1 - phase(t, 2.4, 3.9));
          const curve = phase(t, 7.84, 9.36) * (1 - phase(t, 9.8, 11.7));
          near.style.transform = `translate3d(${-5 + 9 * v}%, ${-5 - 4 * a - 3 * curve}%, 0) rotate(${a * 4 - 2}deg)`;
          far.style.transform = `translate3d(${4 - 10 * v}%, ${-6 + 3 * b}%, 0) rotate(${-6 + b * 4}deg)`;
          trails.style.opacity = String((0.30 + 0.045 * a + 0.06 * cut + 0.065 * curve) * (1 - 0.45 * middle) * (1 - exit));
          dust.style.transform = `translate3d(${-63 + v * 132}px, ${55 - v * 117}px, 0) rotate(${-8 + v * 13}deg)`;
          trails.classList.toggle('rest', t >= 17.36);
        }

        header.classList.toggle('compact', y > range + 0.45 * height && endProgress < 0.58);
        brand.style.opacity = String(1 - exit);
        brand.style.visibility = exit === 1 ? 'hidden' : 'visible';
        hero.style.opacity = String(1 - outgoing);

        const logoIn = phase(endProgress, 0, 0.8);
        const dist = (portrait ? 0.68 : 0.69) - endProgress;
        const lift = dist > 0.1 ? dist : 0.1 * Math.max(0, (dist + 0.1) / 0.2) ** 2;
        signature.style.opacity = String(phase(endProgress, 0, 0.12));
        signature.style.transform = `translate3d(-50%, calc(-50% + ${height * lift}px), 0) scale(${0.79 + 0.21 * logoIn})`;

        const dim = 1 - outgoing;
        const back = (1 - exit) * (1 - 0.92 * middle);
        square.style.opacity = String(dim);
        spill.style.opacity = String(back);
        glow.style.opacity = String(0.53 * back);
        shade.style.opacity = String(back);

        // ZERO LAYOUT THRASHING: move e redimensiona .square exclusivamente via transform3d + scale!
        const fan = phase(t, 3.53, 4.46) * (1 - phase(t, 5.56, 6.43));
        const room = portrait ? 0 : 0.061 * (1 - phase(t, 0, 1.65)) + 0.04 * phase(t, 15.3, 16.1) * (1 - exit);
        const fanScale = portrait ? (1 - 0.13 * fan) : 1;
        const scale = (1 - room) * fanScale;
        const cxPct = portrait ? 50 : 72.2 - 22.2 * exit;
        const cyPct = (portrait ? 34 + 6 * exit : 50 - 6 * exit) - 18 * outgoing * middle;
        const shiftY = -50 + room * 33;
        square.style.transform = `translate3d(calc(${cxPct}vw - 50%), calc(${cyPct}dvh + ${shiftY}%), 0) scale(${scale.toFixed(4)})`;

        action.style.opacity = String(phase(endProgress, 0.29, 0.57));
        action.style.transform = `translate3d(0, ${-height * 0.26 * (1 - phase(endProgress, 0.61, 1))}px, 0)`;
      },
    });

    window.__MATRIZ_STAGE = stage;

    // HUD opcional (?debug=1) para checar motor, tier e RAM ao vivo no celular!
    if (params.get('debug') === '1') {
      const hud = document.createElement('div');
      hud.id = 'ms-hud';
      document.body.appendChild(hud);
      setInterval(async () => {
        const st = await stage.getStats();
        const cv = $('#frames');
        hud.textContent = `${st.mode || 'init'} ${st.tierSize || ''}px | f=${cv.dataset.frame || 1} (${cv.dataset.detail || '-'}) | cache=${st.cacheMB ?? 0}MB (pico ${st.peakCacheMB ?? 0}MB) | dec=${st.decodeAvgMs ?? 0}ms`;
      }, 300);
    }

    // Se i18n ja disparou antes do fetch do JSON, aplica imediatamente
    if (!labels && window.CUT_SCENES) {
      onI18n({ detail: { lang: root.lang || 'pt-BR' } });
    }
  }

  // Interacoes de UI (menu, botao proximo, video de demonstracao, reveals)
  next.addEventListener('click', (e) => {
    e.preventDefault();
    if (!stage) return;
    const s = Math.round(stage.sceneAt(window.scrollY));
    stage.goScene(s + 1);
  });

  function showMenu(open) {
    menu.hidden = !open;
    menuKey.setAttribute('aria-expanded', String(open));
  }
  menuKey.addEventListener('click', () => showMenu(menu.hidden));
  document.addEventListener('click', (e) => { if (!menu.hidden && !menuKey.contains(e.target)) showMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { showMenu(false); menuKey.focus({ preventScroll: true }); }
  });
  header.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !header.contains(e.relatedTarget)) showMenu(false);
  });

  function showDemo(event) {
    if (demo.hidden) return;
    event.preventDefault();
    showMenu(false);
    stage?.release();
    if (event.currentTarget === resultLink) demo.scrollIntoView({ block: 'center', behavior: 'instant' });
    window.CUT_I18N.loadDemo();
    watch.hidden = true;
    sample.hidden = false;
    sample.focus({ preventScroll: true });
    sample.play().catch(() => {});
  }
  watch.addEventListener('click', showDemo);
  resultLink.addEventListener('click', showDemo);
  sample.addEventListener('ended', () => { sample.hidden = true; watch.hidden = false; });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && !sample.paused) sample.pause(); }).observe(demo);
    if (!reduced.matches) {
      const rev = new IntersectionObserver((recs) => {
        for (const r of recs) if (r.isIntersecting) { r.target.classList.remove('waiting'); rev.unobserve(r.target); }
      }, { rootMargin: '0px 0px -5% 0px' });
      $$('.reveal').forEach(b => { b.classList.add('waiting'); rev.observe(b); });
    }
  }
  new MutationObserver(() => { resultLink.hidden = demo.hidden; }).observe(demo, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('pagehide', () => sample.pause());

  window.addEventListener('cut:i18n-applied', onI18n);
  window.addEventListener('resize', fitTitles, { passive: true });
  boot();
})();
