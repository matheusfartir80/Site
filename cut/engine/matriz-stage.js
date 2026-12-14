/**
 * Matriz Stage Engine (matriz-stage.js)
 * Motor universal, modular e reutilizavel de animacoes controladas por rolagem
 * para o Fartir Cut e os 1.200+ modelos do Sistema Matriz.
 *
 * Modos suportados:
 *  - "video-sequence": OffscreenCanvas em Web Worker (WebP com alfa ou manifesto de vídeo)
 *  - "dom-layers": Coreografia 2.5D leve em camadas CSS/DOM (restaurantes, drinks, produtos, institucionais)
 *
 * ScrollDirector Hibrido:
 *  - Zona guiada (secao #story): encaixe cinematografico por mola suave, filtro inteligente de
 *    inercia de trackpad (sem engolir 2o gesto!), fila curta (+1), preservacao em rotacao e
 *    indicador de cenas clicavel/acessivel.
 *  - Zona livre (fora da secao): 100% rolagem nativa do navegador (zero e.preventDefault()!).
 */
(function (global) {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smoothstep = (t, a, b) => {
    const p = clamp((t - a) / (b - a));
    return p * p * (3 - 2 * p);
  };

  function detectAvifQuick() {
    // Teste sincrono leve por suporte conhecido (Chromium 85+, Firefox 93+, Safari 16.4+)
    // O Worker sempre faz fallback para WebP q92 se o decode falhar.
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.width > 0);
      img.onerror = () => resolve(false);
      // 1x1 AVIF valido minimo em base64
      img.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=';
    });
  }

  class MatrizStage {
    constructor(config, hooks = {}) {
      this.config = config;
      this.hooks = hooks;
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
      this.narrow = matchMedia(config.stage?.mobileQuery || '(max-aspect-ratio: 11/10)');

      this.section = document.querySelector(config.stage.section);
      this.sticky = this.section?.querySelector(config.stage.stickySelector || '.hero, .ms-sticky') || this.section;
      this.exitEl = config.stage.exitTarget ? document.querySelector(config.stage.exitTarget) : null;
      this.canvas = config.media?.canvasSelector ? document.querySelector(config.media.canvasSelector) : null;
      this.poster = config.media?.posterSelector ? document.querySelector(config.media.posterSelector) : null;
      this.stageWrap = config.media?.wrapSelector ? document.querySelector(config.media.wrapSelector) : this.canvas?.parentElement;

      this.stops = config.stops || [];
      this.lastScene = Math.max(0, this.stops.length - 1);
      this.fps = config.media?.fps || 30;
      this.stopTimes = this.stops.map(s => (s.time != null ? s.time : s.frame / this.fps));
      this.stopFrames = this.stops.map(s => (s.frame != null ? s.frame : Math.round(s.time * this.fps)));
      this.lastFrame = this.stopFrames[this.lastScene] || 0;

      // Estado de geometria e scroll
      this.range = 1;
      this.height = 1;
      this.exitY = 1;
      this.bottom = 1;
      this.position = 0;
      this.destination = 0;
      this.velocity = 0;
      this.driving = false;
      this.written = 0;
      this.activeScene = -1;
      this.raf = 0;
      this.lastTick = 0;
      this.stageVisible = true;
      this.lastSentFrame = -1;

      // Controle inteligente de roda/trackpad e toque
      this.wheelLastTime = -Infinity;
      this.wheelLastAbs = 0;
      this.wheelDir = 0;
      this.wheelLocked = false;
      this.queuedSteps = 0;
      this.touch = null;

      // Worker / Renderizador
      this.worker = null;
      this.workerReady = false;
      this.mode = config.mode || 'video-sequence';
      this.runtimeInfo = { mode: this.mode, tierSize: 0 };

      // Camadas 2.5D (quando mode === 'dom-layers')
      this.domLayers = [];
      if (this.mode === 'dom-layers' && Array.isArray(config.layers)) {
        this.domLayers = config.layers.map(l => ({
          ...l,
          el: document.querySelector(l.selector),
        })).filter(l => l.el);
      }

      // Pontos de progresso opcionais
      this.dots = [];
      if (config.stage?.progressIndicator?.show) this._buildProgressDots();

      this._bindEvents();
      this.measure();
      if (this.mode === 'video-sequence') this._initVideoWorker();
    }

    sceneY(i) {
      if (i > this.lastScene) return this.exitY;
      return this.range * clamp(i, 0, this.lastScene) / Math.max(1, this.lastScene);
    }

    sceneAt(y) {
      return this.lastScene * clamp(y / Math.max(1, this.range));
    }

    filmTime(lane) {
      if (this.lastScene === 0) return this.stopTimes[0] || 0;
      const i = Math.min(Math.floor(lane), this.lastScene - 1);
      const frac = lane - i;
      return this.stopTimes[i] + (this.stopTimes[i + 1] - this.stopTimes[i]) * frac;
    }

    nearestStop(y) {
      if (y > (this.range + this.exitY) / 2) return this.lastScene + 1;
      return Math.round(this.sceneAt(y));
    }

    // Zona guiada: SOMENTE dentro da secao de abertura! Fora dela, 100% rolagem nativa.
    isGuided(y, dir) {
      if (this.reduced.matches) return false;
      if (y < this.exitY - 2) return true;
      // Permite reentrada suave ao subir exatamente no topo da secao de saida
      if (y <= this.exitY + 24 && dir < 0) return true;
      return false;
    }

    bounded(y) {
      return Math.min(this.bottom, Math.max(0, y));
    }

    _buildProgressDots() {
      const nav = document.createElement('nav');
      nav.className = 'ms-dots';
      nav.setAttribute('aria-label', this.config.stage.progressIndicator.ariaLabel || 'Cenas da apresentação');
      this.stops.forEach((s, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ms-dot';
        btn.setAttribute('aria-label', s.label || `Cena ${i + 1}`);
        btn.addEventListener('click', () => this.goScene(i));
        nav.appendChild(btn);
        this.dots.push(btn);
      });
      this.sticky.appendChild(nav);
      this.dotsNav = nav;
    }

    _updateDots(sceneIdx, outgoing) {
      if (!this.dotsNav) return;
      this.dotsNav.style.opacity = String(1 - outgoing);
      this.dotsNav.style.pointerEvents = outgoing > 0.6 ? 'none' : '';
      this.dots.forEach((d, i) => {
        d.classList.toggle('is-active', i === sceneIdx);
        d.setAttribute('aria-current', i === sceneIdx ? 'step' : 'false');
      });
    }

    async _initVideoWorker() {
      if (!this.canvas || !this.config.media?.manifestUrl) return;
      const manifestUrl = new URL(this.config.media.manifestUrl, location.href).href;
      const baseUrl = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
      const manifest = await (await fetch(manifestUrl)).json();
      this.manifest = manifest;

      const conn = navigator.connection;
      const saveData = Boolean(conn?.saveData);
      const slowNet = Boolean(conn && (['slow-2g', '2g', '3g'].includes(conn.effectiveType) || (conn.downlink > 0 && conn.downlink < 4.5)));
      const compact = (navigator.deviceMemory || 8) <= 4;
      const stillOnly = this.reduced.matches || saveData || location.protocol === 'file:';
      const alpha = Boolean(manifest.tiers && manifest.stills);
      const supportsAvif = !alpha && await detectAvifQuick();

      const rect = this.stageWrap?.getBoundingClientRect();
      const fallbackSide = this.narrow.matches
        ? Math.min(window.innerWidth * 1.15, window.innerHeight * 0.53)
        : Math.min(window.innerHeight, window.innerWidth * 0.57);
      const cssSide = Math.max(rect?.width || 0, rect?.height || 0) || fallbackSide || 440;
      const physicalPx = Math.ceil(cssSide * Math.min(window.devicePixelRatio || 1, 2.5));
      const budgetMB = compact ? (this.config.media.memoryBudgetMB?.compact || 48)
        : (this.narrow.matches ? (this.config.media.memoryBudgetMB?.mobile || 64)
          : (this.config.media.memoryBudgetMB?.desktop || 128));

      const workerUrl = new URL(this.config.media.workerUrl || 'engine/matriz-stage-worker.js', location.href).href;
      const canOffscreen = typeof this.canvas.transferControlToOffscreen === 'function' && typeof Worker !== 'undefined';

      const onMessage = ({data:msg}) => {
        if (msg.type === 'ready') {
          this.workerReady = true;
          this.runtimeInfo = { mode:msg.mode, tierSize:msg.tierSize, canvasDim:msg.canvasDim };
          this.canvas.dataset.engine = msg.mode;
          this.canvas.dataset.tier = String(msg.tierSize);
          if (!this.stageVisible || document.hidden) this.worker.postMessage({type:'active', value:false});
          // O usuário pode ter rolado antes de o arquivo ou o Worker ficar pronto.
          const first = this.lastSentFrame;
          this.lastSentFrame = -1;
          this._sendFrame(first >= 0 ? first : 0);
        } else if (msg.type === 'painted') {
          this.canvas.dataset.frame = String(msg.frame + 1);
          this.canvas.dataset.detail = msg.detail;
          if (!this.stageWrap?.classList.contains('playing')) this.stageWrap?.classList.add('playing');
          this.hooks.onFramePainted?.(msg.frame, msg.detail);
        } else if (msg.type === 'stats' && this._statsResolver) {
          this._statsResolver(msg.stats);
          this._statsResolver = null;
        }
      };
      const options = {
        type:'init', manifest, baseUrl, physicalPx, compact, slowNet, stillOnly, supportsAvif, budgetMB,
        mobile:this.narrow.matches,
        forceTier:this.config.media.forceTier || 0,
        forceFallback:Boolean(this.config.media.forceFallback)
      };
      const local = () => {
        this.worker?.terminate?.();
        this.workerReady = false;
        if (!alpha || !global.MatrizLocalSequence) {
          this.worker = null;
          this.runtimeInfo = { mode:'poster-fallback', tierSize:0 };
          this.canvas.dataset.engine = 'poster-fallback';
          return;
        }
        // O canvas transferido não pode voltar à janela. Manter o pôster durante a troca.
        this.stageWrap?.classList.remove('playing');
        const replacement = this.canvas.cloneNode(false);
        this.canvas.replaceWith(replacement);
        this.canvas = replacement;
        this.worker = new global.MatrizLocalSequence();
        this.worker.onmessage = onMessage;
        this.worker.postMessage({...options, canvas:replacement});
      };
      if (!canOffscreen || (alpha && (options.forceFallback || typeof createImageBitmap !== 'function'))) {
        local();
        return;
      }
      try {
        this.worker = new Worker(workerUrl);
        const offscreen = this.canvas.transferControlToOffscreen();
        this.worker.onmessage = onMessage;
        if (alpha) this.worker.onerror = local;
        this.worker.postMessage({...options, canvas:offscreen}, [offscreen]);
      } catch { local(); }
    }

    _sendFrame(frame) {
      const clamped = Math.max(0, Math.min(this.lastFrame, frame));
      if (clamped === this.lastSentFrame) return;
      this.lastSentFrame = clamped;
      if (this.worker && this.workerReady) {
        this.worker.postMessage({ type: 'frame', frame: clamped });
      } else if (this.manifest?.stopAssets && this.poster) {
        // Fallback sem Worker: troca poster na parada mais proxima
        let best = this.stopFrames[0], dist = Infinity;
        for (const sf of this.stopFrames) {
          const d = Math.abs(sf - clamped);
          if (d < dist) { dist = d; best = sf; }
        }
        const asset = this.manifest.stopAssets.find(a => a.frame === best);
        if (asset) {
          const base = new URL(this.config.media.manifestUrl, location.href).href.replace(/[^/]+$/, '');
          this.poster.src = base + asset.webp;
        }
        this.hooks.onFramePainted?.(best, 'poster');
      }
    }

    getStats() {
      return new Promise((resolve) => {
        if (!this.worker || !this.workerReady) return resolve(this.runtimeInfo);
        this._statsResolver = resolve;
        this.worker.postMessage({ type: 'stats' });
      });
    }

    // =========================================================================
    // 2.5D DomLayersAdapter (para restaurantes, drinks, produtos leves, etc.)
    // =========================================================================
    _paintDomLayers(lane) {
      if (!this.domLayers.length) return;
      for (const layer of this.domLayers) {
        const from = layer.from ?? 0;
        const to = layer.to ?? this.lastScene;
        const p = smoothstep(lane, from, to);
        const lerp = (arr, def) => arr ? arr[0] + (arr[1] - arr[0]) * p : def;
        const x = lerp(layer.x, 0);
        const y = lerp(layer.y, 0);
        const scale = lerp(layer.scale, 1);
        const rot = lerp(layer.rotate, 0);
        const opacity = lerp(layer.opacity, 1);
        layer.el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(${rot}deg)`;
        layer.el.style.opacity = String(opacity);
      }
    }

    // =========================================================================
    // Geometria, Rotacao e Loop Unificado (Zero Layout Thrashing)
    // =========================================================================
    measure() {
      if (!this.section) return;
      const oldRange = this.range;
      const prevLane = oldRange > 1 && this.position <= oldRange + 1 ? this.sceneAt(this.position) : null;

      this.height = this.sticky.offsetHeight || window.innerHeight;
      this.range = Math.max(1, this.section.offsetHeight - this.height);

      if (this.exitEl) {
        const inset = this.hooks.getExitInset ? this.hooks.getExitInset() : 0;
        this.exitY = Math.max(this.range + 1, this.section.offsetHeight - inset);
      } else {
        this.exitY = this.range + this.height;
      }
      this.bottom = Math.max(this.range + 1, document.documentElement.scrollHeight - window.innerHeight);

      // Preserva exatamente a mesma cena ao girar o aparelho (retrato <-> paisagem)
      if (prevLane !== null && oldRange !== this.range) {
        const proportion = this.range / oldRange;
        this.position = this.sceneY(prevLane);
        this.destination = this.destination <= oldRange + 1 ? this.destination * proportion : this.exitY;
        if (this.touch?.vertical) {
          this.touch.origin *= proportion;
          this.touch.start = this.touch.y + (this.touch.start - this.touch.y) * proportion;
        }
        window.scrollTo({ top: this.position, behavior: 'instant' });
        this.written = window.scrollY;
      }
      if (!this.driving) this.position = this.bounded(window.scrollY);
      this.destination = this.bounded(this.destination);

      if (this.worker && this.workerReady && this.stageWrap) {
        const rect = this.stageWrap.getBoundingClientRect();
        const physicalPx = Math.ceil(Math.max(rect.width, rect.height) * Math.min(window.devicePixelRatio || 1, 2.5));
        this.worker.postMessage({ type: 'resize', physicalPx });
      }
      this.paint(this.position);
    }

    paint(y) {
      const outgoing = smoothstep(y, this.range, this.range + 0.74 * this.height);
      const endProgress = clamp(1 - (this.bottom - y) / Math.max(1, this.height));
      const lane = this.sceneAt(y);
      const t = this.filmTime(lane);
      const sceneIdx = Math.round(lane);

      if (sceneIdx !== this.activeScene) {
        this.activeScene = sceneIdx;
        this.hooks.onSceneChange?.(sceneIdx);
      }

      this._updateDots(sceneIdx, outgoing);

      // Pausa decodificacao e libera VRAM quando fora do palco!
      const isNowVisible = outgoing < 0.995;
      if (isNowVisible !== this.stageVisible) {
        this.stageVisible = isNowVisible;
        if (this.worker && this.workerReady) {
          this.worker.postMessage({ type: 'active', value: isNowVisible });
        }
      }

      if (this.mode === 'video-sequence' && isNowVisible) {
        const rawFrame = this.reduced.matches
          ? this.stopFrames[Math.max(0, sceneIdx)]
          : (t * this.fps >= this.lastFrame - 0.65 ? this.lastFrame : Math.round(t * this.fps));
        this._sendFrame(rawFrame);
      } else if (this.mode === 'dom-layers') {
        this._paintDomLayers(lane);
      }

      this.hooks.onPaint?.({
        y,
        lane,
        time: t,
        sceneIdx,
        outgoing,
        endProgress,
        height: this.height,
        range: this.range,
        bottom: this.bottom,
        portrait: this.narrow.matches,
        reduced: this.reduced.matches,
      });
    }

    release() {
      this.driving = false;
      this.velocity = 0;
      this.queuedSteps = 0;
      this.position = this.bounded(window.scrollY);
    }

    scrollToPosition(top) {
      const target = this.bounded(top);
      if (this.reduced.matches) {
        window.scrollTo({ top: target, behavior: 'instant' });
        this.release();
        this.paint(this.position);
        return;
      }
      if (!this.driving) {
        this.velocity = 0;
        this.position = this.bounded(window.scrollY);
        this.written = window.scrollY;
        this.lastTick = performance.now();
      }
      this.destination = target;
      this.driving = true;
      this._requestTick();
    }

    goScene(i) {
      const clampedIdx = clamp(i, 0, this.lastScene + 1);
      this.scrollToPosition(this.sceneY(clampedIdx));
    }

    _tick = (now) => {
      this.raf = 0;
      const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTick) / 1000));
      this.lastTick = now;

      if (this.driving) {
        const delta = this.destination - this.position;
        // Fisica de mola suavemente amortecida com limite de velocidade cinematografico
        const maxVel = this.height * (this.position < this.range ? 0.85 : 1.15);
        const aim = Math.sign(delta) * Math.min(maxVel, Math.abs(delta) * 11.5);
        this.velocity += (aim - this.velocity) * (1 - Math.exp(-dt * 24));
        const step = Math.min(Math.abs(delta), Math.abs(this.velocity) * dt);
        this.position = Math.abs(delta) < 0.5 ? this.destination : this.position + Math.sign(delta) * step;

        // Evita forced reflow lendo scrollY apenas se necessario
        window.scrollTo({ top: this.position, behavior: 'instant' });
        this.written = Math.round(this.position);

        if (Math.abs(this.destination - this.position) < 0.5) {
          this.position = this.destination;
          window.scrollTo({ top: this.position, behavior: 'instant' });
          this.written = Math.round(this.position);
          if (this.queuedSteps !== 0 && this.position < this.exitY - 1) {
            const nextDir = Math.sign(this.queuedSteps);
            this.queuedSteps -= nextDir;
            this.destination = this.bounded(this.sceneY(this.nearestStop(this.position) + nextDir));
          } else {
            this.driving = false;
            this.velocity = 0;
            this.queuedSteps = 0;
          }
        }
      } else {
        this.position = this.bounded(window.scrollY);
      }

      this.paint(this.position);
      if (this.driving) this._requestTick();
    }

    _requestTick() {
      if (this.raf) return;
      if (!this.driving) this.lastTick = performance.now();
      this.raf = requestAnimationFrame(this._tick);
    }

    _canGuide(e) {
      return !this.reduced.matches && !document.fullscreenElement && !e.defaultPrevented &&
        (window.visualViewport?.scale ?? 1) <= 1.01 &&
        !e.target.closest?.('select, input, textarea, #menu, [contenteditable], [data-native-scroll]');
    }

    _handleStep(pixels, keyboard = false) {
      if (!pixels) return;
      const dir = Math.sign(pixels);
      const now = performance.now();
      const absPx = Math.abs(pixels);

      // Filtro inteligente de inercia de trackpad:
      // Diferencia uma nova intencao (aumento subto de deltaY ou pausa > 140ms ou troca de direcao)
      // de uma cauda de inercia decrescente!
      const isNewIntent = keyboard
        || dir !== this.wheelDir
        || (now - this.wheelLastTime) > 140
        || (absPx > this.wheelLastAbs * 1.45 && absPx >= 24 && (now - this.wheelLastTime) > 45);

      this.wheelLastTime = now;
      this.wheelLastAbs = absPx;
      this.wheelDir = dir;

      if (isNewIntent) this.wheelLocked = false;
      if (this.wheelLocked) return;

      const y = this.driving ? this.position : window.scrollY;
      if (!this.isGuided(y, dir)) return;

      this.wheelLocked = true;
      const curTargetIdx = this.driving ? this.nearestStop(this.destination) : this.nearestStop(y);
      const nextIdx = y > this.range + 2 ? this.lastScene + (dir > 0 ? 1 : 0) : curTargetIdx + dir;

      // Se ja estiver perto de chegar ou em outra direcao, atualiza destino imediatamente;
      // se ainda no inicio da animacao, enfileira no maximo +1 passo (nunca trava nem dispara 5 cenas!)
      if (this.driving && Math.sign(this.destination - this.position) === dir && Math.abs(this.destination - this.position) > this.height * 0.25) {
        const maxQ = this.config.stage?.snap?.maxQueuedSteps ?? 1;
        this.queuedSteps = clamp(this.queuedSteps + dir, -maxQ, maxQ);
      } else {
        this.queuedSteps = 0;
        this.goScene(nextIdx);
      }
    }

    _bindEvents() {
      // 1) Scroll nativo (fora da secao guiada roda 100% nativo no compositor!)
      window.addEventListener('scroll', () => {
        if (this.driving && Math.abs(window.scrollY - this.written) <= 2) return;
        if (this.driving) this.release();
        this._requestTick();
      }, { passive: true });

      // 2) Wheel: SOMENTE chama preventDefault() quando esta DENTRO da zona guiada!
      window.addEventListener('wheel', (e) => {
        if (!e.cancelable || !this._canGuide(e) || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height : 1);
        const dir = Math.sign(pixels);
        const y = this.driving ? this.position : window.scrollY;
        if (!this.isGuided(y, dir)) return; // <-- 100% NATIVO FORA DA ABERTURA!
        e.preventDefault();
        this._handleStep(pixels, false);
      }, { passive: false });

      // 3) Touch: SOMENTE intercepta na zona guiada! Abaixo de #vantagens, 100% nativo iOS/Android!
      window.addEventListener('touchstart', (e) => {
        this.touch = null;
        if (e.touches.length !== 1 || !this._canGuide(e)) return;
        const { clientX: x, clientY: y } = e.touches[0];
        this.touch = { x, y, start: y, origin: window.scrollY, time: e.timeStamp, vertical: false, velocity: 0, free: false };
      }, { passive: true });

      window.addEventListener('touchmove', (e) => {
        const t = this.touch;
        if (!t) return;
        if (e.touches.length !== 1 || !e.cancelable || !this._canGuide(e)) {
          this._finishTouch();
          return;
        }
        const { clientX: x, clientY: y } = e.touches[0];
        const dy = t.y - y;
        if (!t.vertical) {
          if (Math.hypot(dy, x - t.x) < 4) return;
          if (Math.abs(dy) < Math.abs(x - t.x)) { this.touch = null; return; }
          t.vertical = true;
          t.origin = this.driving ? this.position : window.scrollY;
          t.index = this.nearestStop(t.origin);
          t.free = !this.isGuided(t.origin, dy);
          if (t.free) { this.release(); return; } // <-- Deixa o navegador rolar nativamente!
          this.release();
        }
        if (t.free) return; // <-- Zero preventDefault() na zona livre!
        e.preventDefault();
        const elapsed = Math.max(8, e.timeStamp - t.time);
        t.velocity = 0.42 * t.velocity + 0.58 * (dy / elapsed);
        t.y = y;
        t.time = e.timeStamp;
        const desired = t.origin + (t.start - y);
        const lo = this.sceneY(t.index - 1);
        const hi = this.sceneY(t.index + 1);
        this.scrollToPosition(clamp(desired, lo, hi));
      }, { passive: false });

      this._finishTouch = (e) => {
        const drag = this.touch;
        this.touch = null;
        if (!drag?.vertical || drag.free) return;
        const vel = e && (e.timeStamp - drag.time < 90) ? drag.velocity : 0;
        const dy = drag.start - drag.y;
        const commit = Math.abs(dy) >= Math.min(40, this.height * 0.048) || Math.abs(vel) > 0.28;
        this.goScene(drag.index + (commit ? Math.sign(dy) : 0));
      };
      window.addEventListener('touchend', this._finishTouch, { passive: true });
      window.addEventListener('touchcancel', () => this._finishTouch(), { passive: true });

      // 4) Teclado (somente dentro da zona guiada; fora usa scroll nativo do teclado!)
      window.addEventListener('keydown', (e) => {
        if (!this._canGuide(e) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('button, summary, a, video')) return;
        const amount = { ArrowDown: 56, ArrowUp: -56, PageDown: this.height, PageUp: -this.height, ' ': e.shiftKey ? -this.height : this.height }[e.key];
        if (!amount) return;
        const y = this.driving ? this.position : window.scrollY;
        if (!this.isGuided(y, Math.sign(amount))) return; // <-- Nativo fora!
        e.preventDefault();
        if (!e.repeat) this._handleStep(amount, true);
      });

      // 5) Resize, Visibilidade e Reduced-Motion
      window.addEventListener('resize', () => this.measure(), { passive: true });
      window.addEventListener('pageshow', () => this.measure());
      document.addEventListener('visibilitychange', () => {
        if (this.worker && this.workerReady) {
          this.worker.postMessage({ type: 'active', value: !document.hidden && this.stageVisible });
        }
      });
      this.reduced.addEventListener('change', () => {
        this.release();
        this.measure();
      });
      if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => this.measure());
        if (this.section) ro.observe(this.section);
        if (this.exitEl) ro.observe(this.exitEl);
      }
    }
  }

  global.MatrizStage = MatrizStage;
  global.MatrizStageUtils = { clamp, smoothstep };
})(window);
