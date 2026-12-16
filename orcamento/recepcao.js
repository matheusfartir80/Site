(() => {
  const box = document.createElement('aside');
  box.className = 'recepcao';
  box.setAttribute('aria-label', 'Boas-vindas da Fartir');
  box.innerHTML = `
    <canvas width="384" height="384" role="img" aria-label="Fala, meu parceiro! Hoje é só corte? Barba? Ou o combo completo? Escolhe aí e vamos deixar esse visual na régua!"></canvas>
    <button class="encerrar" type="button" aria-label="Fechar apresentação">×</button>
    <button class="som" type="button" aria-label="Silenciar">
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 9h4l5-4v14l-5-4H3z"/>
        <path class="ligado" d="M16 9q3 3 0 6 M19 6q6 6 0 12"/>
        <path class="mudo" d="m16 10 5 5m0-5-5 5"/>
      </svg><span></span>
    </button>`;
  // O navegador Mi sobrepõe controles nativos em vídeos inseridos na página.
  const video = document.createElement('video');
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.preload = 'auto';
  const canvas = box.querySelector('canvas');
  const context = canvas.getContext('2d');
  const som = box.querySelector('.som');
  let closed = false;
  let preview = false;
  let mutedPlays = 0;
  let frame;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const outside = 'translateY(calc(100% + 110px)) scale(.84)';
  function paint() {
    if (closed || video.paused) return;
    if (video.readyState >= 2) context.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (video.requestVideoFrameCallback) {
      frame = video.requestVideoFrameCallback(paint);
    } else {
      frame = requestAnimationFrame(paint);
    }
  }
  function stopPainting() {
    if (frame === undefined) return;
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(frame);
    else cancelAnimationFrame(frame);
  }
  function enter() {
    box.classList.add('visivel');
    box.animate(reduced ? [{opacity:0},{opacity:1}] : [
      {opacity:0,transform:outside},
      {opacity:.84,transform:'translateY(18%) scale(.96)',offset:.55},
      {opacity:1,transform:'none'}
    ], {duration:reduced ? 480 : 900,easing:'cubic-bezier(.22,.65,.32,1)'});
  }
  function exit(immediate = false) {
    if (closed) return;
    closed = true;
    stopPainting();
    video.pause();
    box.inert = true;
    document.removeEventListener('keydown', escape);
    if (!box.classList.contains('visivel')) return box.remove();
    const style = getComputedStyle(box);
    const first = {opacity:style.opacity, transform:style.transform};
    box.getAnimations().forEach(a => a.cancel());
    box.classList.add('saindo');
    const frames = reduced || immediate === true ? [first, {...first,opacity:0}] : [
      first,
      {opacity:.72,transform:'translateY(16%) scale(.94)',offset:.35},
      {opacity:.26,transform:'translateY(61%) scale(.84)',offset:.72},
      {opacity:0,transform:outside}
    ];
    const fade = box.animate(frames, {
      duration:immediate === true ? 350 : reduced ? 1100 : 1750,
      easing:'ease-in-out',fill:'forwards'
    });
    fade.finished.then(() => box.remove(), () => box.remove());
  }
  function escape(e) { if (e.key === 'Escape') exit(true); }
  function update() {
    box.classList.toggle('sem-som', video.muted);
    som.setAttribute('aria-label', video.muted ? 'Ativar som' : 'Silenciar');
    som.querySelector('span').textContent = video.muted ? 'Ouvir' : '';
  }
  function waitForTap() {
    if (closed) return;
    video.muted = true;
    preview = true;
    update();
  }
  som.onclick = () => {
    if (closed) return;
    video.muted = !video.muted;
    if (preview) {
      preview = false;
      if (video.readyState >= 1) video.currentTime = 0.45;
    }
    if (video.error) video.load();
    update();
    video.play().catch(waitForTap);
  };
  box.querySelector('.encerrar').onclick = () => exit(true);
  video.onerror = waitForTap;
  video.onended = () => {
    if (closed || !video.ended) return;
    if (preview && video.muted && ++mutedPlays < 3) {
      video.currentTime = 0.45;
      video.play().catch(waitForTap);
      return;
    }
    exit();
  };
  video.onplaying = () => {
    if (closed) return;
    stopPainting();
    paint();
    startBackground();
  };
  function startBackground() {
    const background = document.getElementById('ambientVid');
    if (background && !background.autoplay) {
      background.autoplay = true;
      background.play().catch(() => {});
    }
  }
  async function start() {
    if (document.hidden) {
      document.addEventListener('visibilitychange', start, {once:true});
      return;
    }
    document.body.append(box);
    document.addEventListener('keydown', escape);
    enter();
    video.src = 'recepcao.mp4?v=4';
    setTimeout(startBackground, 3500);
    try {
      await video.play();
    } catch (error) {
      if (closed) return;
      waitForTap();
      if (error.name === 'NotAllowedError') video.play().catch(waitForTap);
    }
  }
  start();
})();
