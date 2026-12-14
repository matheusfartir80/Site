/**
 * Matriz Sequence — WebP com transparência, sem codecs de vídeo nem bibliotecas.
 * Um único relógio (MatrizStage) envia a posição. O renderizador nunca move a página.
 * O mesmo código roda no Worker ou na janela em navegadores sem OffscreenCanvas.
 */
(() => {
  'use strict';
  const MiB = 1024 * 1024;
  const mb = n => Math.round(n / MiB * 10) / 10;

  class Sequence {
    constructor(opts, post) {
      const m = this.m = opts.manifest;
      this.post = post;
      this.base = opts.baseUrl;
      this.canvas = opts.canvas;
      this.ctx = this.canvas.getContext('2d', { alpha: true });
      if (!this.ctx) throw Error('Canvas 2D indisponível');
      this.low = opts.slowNet || opts.compact;
      this.still = opts.stillOnly;
      const prefer = opts.mobile || this.low || opts.physicalPx <= 1066 ? 960 : 1440;
      const size = this.size = m.tiers[opts.forceTier] ? opts.forceTier : prefer;
      this.limit = opts.budgetMB * MiB;
      this.packLimit = (opts.compact ? 9 : opts.mobile ? 16 : 28) * MiB;
      this.jobs = 3;
      this.partial = new Map();
      this.mode = this.still ? 'still' : 'webp-alpha';
      this.stops = m.stops;
      this.end = m.frames.length - 1;
      this.frames = m.frames.map(([x,y,w,h]) => ({ x,y,w,h,hd:false }));
      this.groups = m.sceneKeys.map(() => []);
      for (const p of m.tiers[size]) {
        const scene = this.section(p.frames[0]);
        this.groups[scene].push(p.file);
        let offset = 0;
        p.frames.forEach((n, k) => {
          const f = this.frames[n];
          f.file = p.file;
          f.offset = offset;
          f.length = p.lengths[k];
          offset += f.length;
        });
        p.bytes = offset;
      }
      this.stops.forEach((n,k) => {
        Object.assign(this.frames[n], {hd:true, file:m.stills[k], offset:0});
      });
      this.packs = new Map(m.tiers[size].map(p => [p.file, p]));
      this.stops.forEach(n => this.packs.set(this.frames[n].file, { frames:[n] }));
      this.baseSet = new Set(m.sceneKeys.flat());
      for (const list of this.groups) this.packs.get(list[0]).base = true;
      this.cache = new Map();
      this.loaded = new Map();
      this.fetching = new Set();
      this.pending = new Set();
      this.retry = new Map();
      this.failed = new Set();
      this.bytes = this.packed = 0;
      this.drawn = -1;
      this.target = -1;
      this.dir = 1;
      this.speed = 0;
      this.latency = 16;
      this.changeTime = 0;
      this.active = true;
      this.metrics = { draws:0, decodes:0, decodeMsSum:0, decodeMsMax:0, peakCacheMB:0,
        networkBytes:0, networkReqs:0, delayed:0, requests:0, maxGap:0, errors:0 };
      this.resize(opts.physicalPx);
      post({ type:'ready', mode:this.mode, tierSize:size, canvasDim:this.canvas.width });
    }

    section(n) {
      const k = this.stops.findIndex(v => v > n);
      return k < 0 ? this.groups.length - 1 : Math.max(0, k - 1);
    }

    resize(pixels) {
      const dim = Math.max(960, Math.min(this.m.hd, Math.round(pixels / 64) * 64));
      if (this.canvas.width === dim && this.canvas.height === dim) return;
      this.canvas.width = this.canvas.height = dim;
      this.ctx.imageSmoothingQuality = 'low';
      const prev = this.drawn;
      this.drawn = -1;
      if (this.cache.has(prev)) this.paint(prev);
      else if (this.target >= 0) this.present();
    }

    request(n) {
      if (this.still) n = this.stops.reduce((a,b) => Math.abs(b-n) < Math.abs(a-n) ? b : a);
      if (n === this.target) return;
      const now = performance.now(), dt = now - this.changeTime;
      if (this.target >= 0) {
        const sign = Math.sign(n-this.target);
        const sample = Math.min(.2, Math.abs(n-this.target) / Math.max(8, dt));
        this.speed = dt > 130 || sign !== this.dir ? sample : .6*this.speed + .4*sample;
        this.dir = sign;
      }
      this.changeTime = now;
      clearTimeout(this.rest);
      // Se o gesto for mantido entre duas cenas, concluir no quadro exato.
      if (!this.frames[n].hd) this.rest = setTimeout(() => {
        this.speed = 0;
        if (this.active) this.plan();
      }, 65);
      this.target = n;
      this.metrics.requests++;
      if (!this.active) return;
      if (!this.cache.has(n)) this.metrics.delayed++;
      this.present();
      this.plan();
    }

    // Não adivinhar a cena. Um atraso pode manter a imagem anterior ou avançar
    // para um quadro intermediário já pronto, nunca ultrapassar o pedido.
    present() {
      const t = this.target, d = this.dir;
      if (!this.active || t === this.drawn || t < 0) return;
      if (this.cache.has(t)) return this.paint(t);
      if (this.still || (this.drawn >= 0 && (t - this.drawn) * d <= 0)) return;
      const span = this.drawn < 0 ? 12 : Math.min(Math.abs(t - this.drawn) - 1, 12);
      for (let i = 1; i <= span; i++) {
        const n = t - i * d;
        if (this.cache.has(n)) return this.paint(n);
      }
    }

    paint(n) {
      const {image} = this.cache.get(n);
      const f = this.frames[n], dim = this.canvas.width, r = dim / this.m.hd;
      // A transparência viaja dentro do WebP. A limpeza e o desenho formam uma
      // única atualização. Nenhum SVG, filtro ou máscara precisa alcançar o canvas.
      this.ctx.clearRect(0, 0, dim, dim);
      this.ctx.drawImage(image, f.x*r, f.y*r, f.w*r, f.h*r);
      if (this.drawn >= 0) this.metrics.maxGap = Math.max(this.metrics.maxGap, Math.abs(n-this.drawn));
      this.drawn = n;
      this.metrics.draws++;
      this.post({type:'painted', frame:n, target:this.target, detail:f.hd ? 'hd' : 'w'+this.size});
    }

    // Ordem de leitura em duas camadas. Primeiro os pontos distribuídos pela
    // cena, depois os intervalos. Nenhum quadro existe em dois pacotes do mesmo nível.
    plan() {
      const t = this.target, dir = this.dir, k = this.stops.indexOf(t);
      const downloads = new Set(), want = new Set();
      const file = n => this.frames[n]?.file;
      const add = n => { if (this.frames[n]) want.add(n); };
      const group = s => this.groups[s] || [];
      const base = s => { if (group(s).length) downloads.add(group(s)[0]); };
      const pieces = (s,d) => {
        const parts = group(s).slice(1);
        for (const p of d > 0 ? parts : parts.reverse()) downloads.add(p);
      };
      if (k >= 0 || this.pending.has(t) || this.cache.has(t)) add(t);
      if (k >= 0) downloads.add(file(t));
      if (!this.still && k >= 0) {
        const a = dir > 0 ? k : k-1, b = dir > 0 ? k-1 : k;
        base(a);
        base(b);
        const next = this.stops[k+dir], back = this.stops[k-dir];
        if (next != null) downloads.add(file(next));
        if (back != null) downloads.add(file(back));
        if (!this.low || k === 0) pieces(a,dir);
        // Preparar os dois sentidos ao parar. Distribuir a reserva pela cena
        // inteira antes de preencher o restante, inclusive em telas de 1440.
        const ahead = [...(this.m.sceneKeys[a] || [])];
        const behind = [...(this.m.sceneKeys[b] || [])];
        if (dir < 0) ahead.reverse(); else behind.reverse();
        for (let i=1; i<=3; i++) { add(t+i*dir); add(t-i*dir); }
        for (const step of [4,2,1]) {
          for (let i=0; i<Math.max(ahead.length,behind.length); i+=step) {
            add(ahead[i]); add(behind[i]);
          }
        }
        add(next); add(back);
      } else if (!this.still) {
        const s = this.section(t);
        const end = this.stops[dir > 0 ? s+1 : s];
        const remaining = Math.abs(end-t);
        base(s);
        downloads.add(file(t));
        for (let i=1;i<=Math.min(remaining,10);i++) downloads.add(file(t+dir*i));
        downloads.add(file(end));
        if (remaining < 35) base(s+dir);
        pieces(s,dir);
        if (remaining < 10) pieces(s+dir,dir);
        // Cobrir antes de refinar: manter candidatos dos dois lados, principalmente
        // na volta. Com isso a demora de uma imagem não bloqueia as seguintes.
        // Prever a posição ao fim do decode em vez de perseguir quadros vencidos.
        // A previsão só muda a prioridade de leitura. Nunca avança o relógio.
        const lead = Math.min(12, Math.round(this.latency*this.speed));
        const stride = lead >= 5 ? 3 : lead >= 3 ? 2 : 1;
        const ahead = distance => { if (distance <= remaining) add(t + distance*dir); };
        const start = this.stops[s];
        if (lead <= 1) add(t);
        if (remaining <= Math.max(24, 4*lead)) add(end);
        // Estabilizar a grade em torno da cena: um quadro que estava guardado
        // para daqui a três posições não perde prioridade na próxima mensagem.
        const first = Math.max(1, lead-1);
        // Manter os bitmaps que já estão a caminho. Se a latência subir durante
        // o gesto, uma previsão nova não deve expulsar o quadro anterior ainda útil.
        for (let i=1; i<first && i<=remaining; i++) {
          const n = t+i*dir;
          if (this.cache.has(n) || this.pending.has(n)) add(n);
        }
        for (let i=first; i<=Math.min(remaining,first+9); i++) {
          const n = t + i*dir;
          if ((n-start)%stride===0 || this.baseSet.has(n)) add(n);
        }
        // Conservar uma reserva espalhada pelo trecho até a parada.
        for (let i=first; i<=remaining; i++) {
          const n=t+i*dir;
          if (this.baseSet.has(n) && (n-start)%6===0) add(n);
        }
        for (let i=first; i<=Math.min(remaining,42); i++) if (this.baseSet.has(t+i*dir)) ahead(i);
        for (let i=first; i<=22; i++) ahead(i);
        for (let i=1; i<=4; i++) if (this.cache.has(t-i*dir)) add(t-i*dir);

      }
      this.files = [...downloads];
      // Limitar o conjunto antes de decodificar evita descartar e pedir a mesma
      // imagem sem parar em telefones com pouca memória.
      let left = this.limit;
      this.order = new Map();
      for (const n of want) {
        const f = this.frames[n];
        if (!this.available(n) && !this.cache.has(n) && n !== t) continue;
        const ratio = f.hd ? 1 : this.size / this.m.hd;
        const cost = Math.round(4 * f.w * f.h * ratio * ratio);
        if (cost > left && n !== t) continue;
        left -= cost;
        this.order.set(n, this.order.size);
      }
      this.pump();
    }

    available(n) {
      const f = this.frames[n];
      return this.loaded.has(f.file) || (this.partial.get(f.file)?.used >= f.offset+f.length);
    }

    pump() {
      if (!this.active || !this.order) return;
      for (const name of this.files) {
        if (this.fetching.size >= 3) break;
        if (!this.loaded.has(name) && !this.fetching.has(name) && !this.retry.get(name)?.wait) {
          this.load(name);
        }
      }
      for (const n of this.order.keys()) {
        if (this.pending.size >= this.jobs) break;
        if (this.cache.has(n) || this.pending.has(n) || this.failed.has(n)) continue;
        const f = this.frames[n], pack = this.loaded.get(f.file);
        if (pack) this.decode(n, pack);
        else if (this.available(n)) this.decode(n, this.partial.get(f.file).bytes);
      }
    }

    async load(name) {
      this.fetching.add(name);
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 15000);
      try {
        const res = await fetch(this.base + name, { signal:ctrl.signal });
        if (!res.ok) throw Error(String(res.status));
        const pack = this.packs.get(name);
        const blob = pack.base && res.body?.getReader
          ? await this.readBase(res, name, pack)
          : await res.blob();
        if (!blob.size || (pack.bytes && pack.bytes !== blob.size)) throw Error('Pacote incompleto');
        this.metrics.networkBytes += blob.size;
        this.metrics.networkReqs++;
        this.retry.delete(name);
        this.loaded.set(name, blob);
        this.packed += blob.size;
        this.trimFiles();
      } catch {
        this.metrics.errors++;
        const attempts = (this.retry.get(name)?.attempts || 0) + 1;
        this.retry.set(name, { attempts, wait:true });
        // Falhas isoladas não interrompem os outros arquivos.
        setTimeout(() => {
          this.retry.set(name,{attempts,wait:false});
          if (this.active && this.files.includes(name)) this.pump();
        }, Math.min(15000, 350 * 2 ** Math.min(attempts-1,6)));
      } finally {
        clearTimeout(timeout);
        this.partial.delete(name);
        this.fetching.delete(name);
        if (this.active) this.plan();
      }
    }

    // Começar pelo primeiro WebP completo mesmo quando a rede ainda está
    // trazendo o restante do pacote da cena. Os limites vêm do manifesto.
    async readBase(res, name, pack) {
      const stream = res.body.getReader();
      const chunk = {bytes:new Uint8Array(pack.bytes), used:0};
      this.partial.set(name,chunk);
      let k = 0, boundary = pack.lengths[0];
      for (;;) {
        const {done,value} = await stream.read();
        if (done) break;
        chunk.bytes.set(value,chunk.used);
        chunk.used += value.length;
        if (chunk.used >= boundary) {
          while (k < pack.lengths.length-1 && boundary <= chunk.used) boundary += pack.lengths[++k];
          if (this.active) this.plan();
        }
      }
      if (chunk.used !== pack.bytes) throw Error('Pacote truncado');
      return new Blob([chunk.bytes]);
    }

    trimFiles() {
      if (this.packed <= this.packLimit) return;
      for (const [name,blob] of this.loaded) {
        if (this.packed <= this.packLimit) break;
        if (this.files.includes(name)) continue;
        this.loaded.delete(name);
        this.packed -= blob.size;
      }
    }

    async decode(n, pack) {
      const f = this.frames[n];
      const blob = pack instanceof Blob
        ? pack.slice(f.offset, f.hd ? pack.size : f.offset + f.length, 'image/webp')
        : new Blob([pack.subarray(f.offset, f.offset + f.length)], {type:'image/webp'});
      const start = performance.now();
      this.pending.add(n);
      try {
        const image = await bitmap(blob);
        const m = this.metrics, dt = performance.now()-start;
        if (!f.hd) this.latency = .8*this.latency + .2*Math.min(100,dt);
        m.decodes++;
        m.decodeMsSum += dt;
        m.decodeMsMax = Math.max(m.decodeMsMax,dt);
        const relative = (n-this.target) * this.dir;
        if (!this.active || (!this.order.has(n) && (relative < -10 || relative > 18))) {
          image.close?.();
          return;
        }
        const bytes = image.width * image.height * 4;
        this.cache.set(n, { image, bytes });
        this.bytes += bytes;
        this.present();
        this.trimFrames();
        m.peakCacheMB = Math.max(m.peakCacheMB,mb(this.bytes));
      } catch {
        this.metrics.errors++;
        this.failed.add(n);
        setTimeout(() => { this.failed.delete(n); this.pump(); }, 2000);
      } finally {
        this.pending.delete(n);
        this.pump();
      }
    }

    trimFrames() {
      const cap = this.active ? this.limit : 0;
      while (this.bytes > cap && this.cache.size > 1) {
        let worst = -1, score = -1;
        for (const n of this.cache.keys()) {
          if (n === this.target || (!this.active && n === this.drawn)) continue;
          const past = (n - this.target) * this.dir < 0;
          const rank = this.order.get(n) ?? ((past ? 2000 : this.baseSet.has(n) ? 500 : 1000) + Math.abs(this.target-n));
          if (rank > score) { score=rank; worst=n; }
        }
        if (worst < 0) break;
        const v = this.cache.get(worst);
        v.image.close?.();
        this.bytes -= v.bytes;
        this.cache.delete(worst);
      }
    }

    handle(msg) {
      if (msg.type === 'frame') this.request(msg.frame);
      if (msg.type === 'resize') this.resize(msg.physicalPx);
      if (msg.type === 'active') {
        this.active = msg.value;
        if (!this.active) this.trimFrames();
        else if (this.target >= 0) { this.present(); this.plan(); }
      }
      if (msg.type === 'stats') {
        const m = this.metrics;
        this.post({type:'stats',stats:{...m, mode:this.mode, tierSize:this.size,
          cacheMB:mb(this.bytes), packedMB:mb(this.packed), frame:this.drawn, target:this.target,
          decodeAvgMs:Math.round(m.decodeMsSum/Math.max(1,m.decodes)*10)/10 }});
      }
    }
  }

  async function bitmap(blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { URL.revokeObjectURL(url); }
  }

  if (typeof document === 'undefined') {
    let sequence;
    self.onmessage = ({data}) => {
      if (data.type === 'init') sequence = new Sequence(data, m => self.postMessage(m));
      else sequence?.handle(data);
    };
  } else {
    // Mesmo formato de mensagens se não for possível transferir o canvas.
    window.MatrizLocalSequence = class {
      postMessage(data) {
        if (data.type === 'init') {
          this.sequence = new Sequence(data, m => queueMicrotask(() => this.onmessage({data:m})));
        } else {
          this.sequence.handle(data);
        }
      }
    };
  }
})();
