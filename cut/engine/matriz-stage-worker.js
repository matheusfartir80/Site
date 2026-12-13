/**
 * Matriz Stage Worker (matriz-stage-worker.js)
 * Decodificacao e renderizacao 100% fora da main thread (OffscreenCanvas):
 *  1) WebCodecs VideoDecoder (H.264 GOP=12 por cena, hardware-accelerated)
 *  2) Fallback universal WebP 1x1 individual em pacotes .bin (sem folhas 2x2)
 *  3) Modo Still-Morph (somente paradas AVIF/WebP para 3G / saveData / reduced-motion)
 *  - Orcamento estrito de memoria em BYTES (LRU anti-Jetsam p/ iOS Safari)
 *  - Pre-aquecimento preditivo durante leitura (Read-Time Warming)
 */
'use strict';

// =========================================================================
// 1. Minimal ISO BMFF (MP4) Sample Parser (~85 linhas, zero dependencias)
// =========================================================================
function parseMP4(buf, fps) {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const readStr = (o, n) => {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(u8[o + i]);
    return s;
  };
  function findBoxes(start, end) {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let sz = dv.getUint32(p);
      const type = readStr(p + 4, 4);
      let hdr = 8;
      if (sz === 1) { sz = Number(dv.getBigUint64(p + 8)); hdr = 16; }
      else if (sz === 0) sz = end - p;
      if (sz < hdr || p + sz > end) break;
      out.push({ type, start: p, dataStart: p + hdr, end: p + sz });
      p += sz;
    }
    return out;
  }
  const top = findBoxes(0, buf.byteLength);
  const moov = top.find(b => b.type === 'moov');
  if (!moov) throw new Error('MP4 sem box moov');
  const traks = findBoxes(moov.dataStart, moov.end).filter(b => b.type === 'trak');
  for (const trak of traks) {
    const mdia = findBoxes(trak.dataStart, trak.end).find(b => b.type === 'mdia');
    if (!mdia) continue;
    const minf = findBoxes(mdia.dataStart, mdia.end).find(b => b.type === 'minf');
    if (!minf) continue;
    const stbl = findBoxes(minf.dataStart, minf.end).find(b => b.type === 'stbl');
    if (!stbl) continue;
    const kids = findBoxes(stbl.dataStart, stbl.end);
    const stsd = kids.find(b => b.type === 'stsd');
    if (!stsd) continue;
    const entryStart = stsd.dataStart + 8;
    const entryType = readStr(entryStart + 4, 4);
    if (!['avc1', 'avc3', 'hvc1', 'hev1'].includes(entryType)) continue;
    const width = dv.getUint16(entryStart + 32);
    const height = dv.getUint16(entryStart + 34);
    const entrySize = dv.getUint32(entryStart);
    const subBoxes = findBoxes(entryStart + 86, entryStart + entrySize);
    const cfgBox = subBoxes.find(b => b.type === 'avcC' || b.type === 'hvcC');
    if (!cfgBox) continue;
    const description = u8.slice(cfgBox.dataStart, cfgBox.end);
    const hex = x => x.toString(16).padStart(2, '0');
    const codec = cfgBox.type === 'avcC'
      ? `avc1.${hex(description[1])}${hex(description[2])}${hex(description[3])}`
      : 'hvc1.1.6.L93.B0';

    const stsz = kids.find(b => b.type === 'stsz');
    const uniformSize = dv.getUint32(stsz.dataStart + 4);
    const sampleCount = dv.getUint32(stsz.dataStart + 8);
    const sizes = new Uint32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) sizes[i] = uniformSize || dv.getUint32(stsz.dataStart + 12 + i * 4);

    const stco = kids.find(b => b.type === 'stco');
    const co64 = kids.find(b => b.type === 'co64');
    const chunkOffsets = [];
    if (stco) {
      const n = dv.getUint32(stco.dataStart + 4);
      for (let i = 0; i < n; i++) chunkOffsets.push(dv.getUint32(stco.dataStart + 8 + i * 4));
    } else if (co64) {
      const n = dv.getUint32(co64.dataStart + 4);
      for (let i = 0; i < n; i++) chunkOffsets.push(Number(dv.getBigUint64(co64.dataStart + 8 + i * 8)));
    }

    const stsc = kids.find(b => b.type === 'stsc');
    const stscCount = dv.getUint32(stsc.dataStart + 4);
    const stscEntries = [];
    for (let i = 0; i < stscCount; i++) {
      stscEntries.push({
        firstChunk: dv.getUint32(stsc.dataStart + 8 + i * 12),
        samplesPerChunk: dv.getUint32(stsc.dataStart + 12 + i * 12),
      });
    }

    const stss = kids.find(b => b.type === 'stss');
    const keyframes = new Set();
    if (stss) {
      const n = dv.getUint32(stss.dataStart + 4);
      for (let i = 0; i < n; i++) keyframes.add(dv.getUint32(stss.dataStart + 8 + i * 4) - 1);
    } else {
      for (let i = 0; i < sampleCount; i++) keyframes.add(i);
    }

    const samples = [];
    let sampleIdx = 0;
    for (let c = 0; c < chunkOffsets.length && sampleIdx < sampleCount; c++) {
      const chunkNum = c + 1;
      let spc = stscEntries[0].samplesPerChunk;
      for (let e = 0; e < stscEntries.length; e++) {
        if (stscEntries[e].firstChunk <= chunkNum) spc = stscEntries[e].samplesPerChunk;
      }
      let off = chunkOffsets[c];
      for (let s = 0; s < spc && sampleIdx < sampleCount; s++) {
        const size = sizes[sampleIdx];
        samples.push({
          localIdx: sampleIdx,
          offset: off,
          size,
          key: keyframes.has(sampleIdx),
          timestamp: Math.round((sampleIdx * 1e6) / fps),
        });
        off += size;
        sampleIdx++;
      }
    }
    return { codec, width, height, description, samples, u8 };
  }
  throw new Error('Trilha de video H.264/HEVC nao encontrada no MP4');
}

// =========================================================================
// 2. Estado do Worker & Cache LRU Estrito em BYTES
// =========================================================================
let canvas = null;
let ctx = null;
let manifest = null;
let baseUrl = '';
let mode = 'still'; // 'webcodecs' | 'webp1x1' | 'still'
let tierSize = 960;
let supportsAvif = false;
let budgetBytes = 64 * 1024 * 1024;
let stageActive = true;

let targetFrame = 0;
let direction = 1;
let paintedFrame = -1;
let paintedQuality = 0; // 1=motion, 2=stop-hd
let warmTimer = null;

// Cache de quadros decodificados (VideoFrame ou ImageBitmap) com contabilidade real em bytes
// chave: numero do quadro global -> { img, bytes, ts, quality, isStop }
const frameCache = new Map();
let cacheBytes = 0;
let peakCacheBytes = 0;

// Cache de paradas estaticas (8 imagens leves ~75-115KB) — separadas e mantidas com leveza
const stopCache = new Map(); // frame -> { img, bytes }
const stopFetching = new Set();

// Cache de segmentos MP4 (mantemos no maximo 3 segmentos comprimidos em RAM para evitar acumular MB!)
const segDataCache = new Map(); // segIdx -> { mp4, bytes, ts }
const segFetching = new Set();
const MAX_COMPRESSED_SEGMENTS = 3;

// Cache de pacotes WebP 1x1 .bin (fallback)
const packBlobs = new Map(); // frame -> Blob (mantemos no maximo 4 pacotes = 48 blobs)
const packLoaded = new Set();
const packFetching = new Set();
const packDecoding = new Set();

// WebCodecs state: 1 unico VideoDecoder reutilizavel (seguro para iOS Safari!)
let decoder = null;
let decoderConfigKey = '';
let decodingGopKey = null; // `${segIdx}:${kfLocalIdx}`
let pendingGopReq = null;  // proximo GOP a decodificar apos o atual terminar
const decodedGops = new Set(); // controla quais GOPs estao em cache
let gopQueueBusy = false;

// Telemetria leve exposta para testes/debug
const stats = {
  mode: 'init',
  tierSize: 0,
  draws: 0,
  decodes: 0,
  decodeMsSum: 0,
  decodeMsMax: 0,
  evictions: 0,
  peakCacheMB: 0,
  networkBytes: 0,
  networkReqs: 0,
};

function cachePut(frame, img, bytes, quality, isStop = false) {
  const prev = frameCache.get(frame);
  if (prev) {
    if (prev.quality > quality) {
      img.close?.();
      return;
    }
    cacheBytes = Math.max(0, cacheBytes - prev.bytes);
    prev.img.close?.();
  }
  frameCache.set(frame, { img, bytes, ts: performance.now(), quality, isStop });
  cacheBytes += bytes;
  if (cacheBytes > peakCacheBytes) {
    peakCacheBytes = cacheBytes;
    stats.peakCacheMB = +(peakCacheBytes / 1048576).toFixed(1);
  }
  enforceBudget();
}

function enforceBudget() {
  if (cacheBytes <= budgetBytes) return;
  // Evicta quadros mais distantes do targetFrame primeiro (preservando janela proxima na direcao do gesto!)
  const entries = Array.from(frameCache.entries())
    .filter(([f]) => f !== targetFrame && f !== paintedFrame)
    .map(([f, v]) => {
      const diff = (f - targetFrame) * direction;
      // Quadros atras da direcao do gesto tem prioridade maior para descarte
      const dist = diff < 0 ? Math.abs(diff) * 2.2 : Math.abs(diff);
      return { f, v, dist };
    })
    .sort((a, b) => b.dist - a.dist);

  for (const item of entries) {
    if (cacheBytes <= budgetBytes * 0.85) break;
    item.v.img.close?.();
    frameCache.delete(item.f);
    cacheBytes = Math.max(0, cacheBytes - item.v.bytes);
    stats.evictions++;
  }
}

function purgeMotionCache() {
  for (const [f, v] of frameCache) {
    if (f === paintedFrame) continue;
    v.img.close?.();
    frameCache.delete(f);
    cacheBytes = Math.max(0, cacheBytes - v.bytes);
  }
  // Tambem limpa segmentos MP4 comprimidos mantendo no maximo 1
  if (segDataCache.size > 1) {
    const sorted = Array.from(segDataCache.entries()).sort((a, b) => a[1].ts - b[1].ts);
    while (sorted.length > 1) {
      const [k] = sorted.shift();
      segDataCache.delete(k);
    }
  }
}

// =========================================================================
// 3. Paradas Ultra-Nitidas (AVIF crf18 / WebP q92)
// =========================================================================
async function ensureStop(frame) {
  if (!manifest || stopCache.has(frame) || stopFetching.has(frame)) return;
  const asset = manifest.stopAssets.find(s => s.frame === frame);
  if (!asset) return;
  stopFetching.add(frame);
  try {
    const rel = (supportsAvif && asset.avif) ? asset.avif : asset.webp;
    const res = await fetch(baseUrl + rel);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    stats.networkBytes += blob.size;
    stats.networkReqs++;
    const bmp = await createImageBitmap(blob);
    const bytes = bmp.width * bmp.height * 4;
    // Limita stopCache a no maximo 3 stops decodificados (~24 MB max)
    if (stopCache.size >= 3) {
      let farKey = null, farDist = -1;
      for (const k of stopCache.keys()) {
        const d = Math.abs(k - targetFrame);
        if (d > farDist) { farDist = d; farKey = k; }
      }
      if (farKey !== null) {
        stopCache.get(farKey).img.close?.();
        stopCache.delete(farKey);
      }
    }
    stopCache.set(frame, { img: bmp, bytes });
    if (targetFrame === frame) renderFrame(frame);
  } catch {
    // Silencioso: motion frame ou fallback assume
  } finally {
    stopFetching.delete(frame);
  }
}

// =========================================================================
// 4. Motor Primario: WebCodecs VideoDecoder (MP4 por Cena, GOP=12)
// =========================================================================
function findSegmentForFrame(frame) {
  const tier = manifest.videoTiers[String(tierSize)];
  if (!tier) return null;
  for (const seg of tier.segments) {
    if (frame >= seg.startFrame && frame <= seg.endFrame) return seg;
  }
  return tier.segments[tier.segments.length - 1];
}

async function ensureSegment(segIdx) {
  const tier = manifest.videoTiers[String(tierSize)];
  const seg = tier?.segments[segIdx];
  if (!seg) return null;
  const cached = segDataCache.get(segIdx);
  if (cached) { cached.ts = performance.now(); return cached.mp4; }
  if (segFetching.has(segIdx)) return null;
  segFetching.add(segIdx);
  try {
    const res = await fetch(baseUrl + seg.file);
    if (!res.ok) throw new Error(String(res.status));
    const buf = await res.arrayBuffer();
    stats.networkBytes += buf.byteLength;
    stats.networkReqs++;
    const mp4 = parseMP4(buf, manifest.fps);
    // Limita segmentos comprimidos em RAM
    if (segDataCache.size >= MAX_COMPRESSED_SEGMENTS) {
      const oldest = Array.from(segDataCache.entries()).sort((a, b) => a[1].ts - b[1].ts)[0];
      if (oldest) segDataCache.delete(oldest[0]);
    }
    segDataCache.set(segIdx, { mp4, bytes: buf.byteLength, ts: performance.now() });
    // Se o target atual pertence a este segmento, dispara decodificacao imediata
    if (targetFrame >= seg.startFrame && targetFrame <= seg.endFrame) {
      requestWebCodecsFrame(targetFrame);
    }
    return mp4;
  } catch {
    return null;
  } finally {
    segFetching.delete(segIdx);
  }
}

// Roteador limpo para 1 unico VideoDecoder reutilizavel sem vazamento de callbacks:
let activeDecodeCollector = null;
function getSharedDecoder() {
  if (decoder && decoder.state !== 'closed') return decoder;
  decoder = new VideoDecoder({
    output: (vf) => {
      if (activeDecodeCollector) activeDecodeCollector(vf);
      else vf.close();
    },
    error: (err) => {
      try { decoder?.close(); } catch {}
      decoder = null;
      decoderConfigKey = '';
    },
  });
  decoderConfigKey = '';
  return decoder;
}

async function runGopDecode(segIdx, kfLocalIdx) {
  const tier = manifest.videoTiers[String(tierSize)];
  const seg = tier?.segments[segIdx];
  const entry = segDataCache.get(segIdx);
  if (!seg || !entry) return;
  const mp4 = entry.mp4;
  const gopSize = tier.gop || 12;
  const endLocal = Math.min(mp4.samples.length - 1, kfLocalIdx + gopSize - 1);

  // Pula se ja estiver 100% em cache
  let missing = 0;
  for (let l = kfLocalIdx; l <= endLocal; l++) {
    if (!frameCache.has(seg.startFrame + l)) missing++;
  }
  if (!missing) return;

  const t0 = performance.now();
  const dec = getSharedDecoder();
  const cfgKey = `${mp4.codec}:${mp4.width}x${mp4.height}:${segIdx}`;
  try {
    if (decoderConfigKey !== cfgKey || dec.state !== 'configured') {
      if (dec.state === 'configured') dec.reset();
      dec.configure({
        codec: mp4.codec,
        codedWidth: mp4.width,
        codedHeight: mp4.height,
        description: mp4.description,
        hardwareAcceleration: 'prefer-hardware',
        optimizeForLatency: true,
      });
      decoderConfigKey = cfgKey;
    }

    const bytesPerFrame = mp4.width * mp4.height * 4;
    const expectedCount = endLocal - kfLocalIdx + 1;
    const pendingBitmaps = [];

    // CRITICO (Windows D3D11, Android MediaCodec e iOS VideoToolbox):
    // O pool de superficies de hardware tem apenas ~8-16 slots!
    // Convertemos cada VideoFrame em ImageBitmap e fechamos vf.close() IMEDIATAMENTE
    // para NUNCA travar/deadlock o decodificador de hardware!
    activeDecodeCollector = (vf) => {
      const localIdx = Math.round((vf.timestamp * manifest.fps) / 1e6);
      const globalFrame = seg.startFrame + localIdx;
      const p = createImageBitmap(vf).then((bmp) => {
        vf.close();
        cachePut(globalFrame, bmp, bytesPerFrame, 1, false);
        if (globalFrame === targetFrame || Math.abs(globalFrame - targetFrame) <= 2) {
          renderFrame(targetFrame);
        }
      }).catch(() => {
        vf.close();
      });
      pendingBitmaps.push(p);
    };

    for (let l = kfLocalIdx; l <= endLocal; l++) {
      const s = mp4.samples[l];
      dec.decode(new EncodedVideoChunk({
        type: s.key ? 'key' : 'delta',
        timestamp: s.timestamp,
        data: mp4.u8.subarray(s.offset, s.offset + s.size),
      }));
    }
    await dec.flush();
    await Promise.all(pendingBitmaps);
    const dt = performance.now() - t0;
    stats.decodes += expectedCount;
    stats.decodeMsSum += dt;
    if (dt > stats.decodeMsMax) stats.decodeMsMax = +dt.toFixed(1);
  } catch {
    try { decoder?.close(); } catch {}
    decoder = null;
    decoderConfigKey = '';
  } finally {
    activeDecodeCollector = null;
  }
  // Garante pintura do melhor quadro disponivel ao terminar o GOP
  renderFrame(targetFrame);
}

async function pumpGopQueue() {
  if (gopQueueBusy || !pendingGopReq || !stageActive) return;
  gopQueueBusy = true;
  try {
    while (pendingGopReq && stageActive) {
      const req = pendingGopReq;
      pendingGopReq = null;
      await runGopDecode(req.segIdx, req.kfLocalIdx);
    }
  } finally {
    gopQueueBusy = false;
  }
}

function scheduleGop(segIdx, localFrame) {
  const tier = manifest.videoTiers[String(tierSize)];
  const gopSize = tier?.gop || 12;
  const kfLocalIdx = Math.floor(localFrame / gopSize) * gopSize;
  pendingGopReq = { segIdx, kfLocalIdx };
  pumpGopQueue();
}

function requestWebCodecsFrame(frame) {
  const seg = findSegmentForFrame(frame);
  if (!seg) return;
  const localFrame = Math.max(0, Math.min(seg.frameCount - 1, frame - seg.startFrame));
  if (!segDataCache.has(seg.index)) {
    ensureSegment(seg.index);
    return;
  }
  if (!frameCache.has(frame)) {
    scheduleGop(seg.index, localFrame);
  } else {
    // Antecipa o proximo GOP na direcao do movimento quando faltarem <= 6 quadros para a fronteira!
    const tier = manifest.videoTiers[String(tierSize)];
    const gopSize = tier?.gop || 12;
    const posInGop = localFrame % gopSize;
    if (direction > 0 && posInGop >= gopSize - 6) {
      const nextLocal = Math.floor(localFrame / gopSize + 1) * gopSize;
      if (nextLocal < seg.frameCount && !frameCache.has(seg.startFrame + nextLocal)) {
        if (!gopQueueBusy) scheduleGop(seg.index, nextLocal);
      } else if (seg.index + 1 < tier.segments.length) {
        ensureSegment(seg.index + 1);
      }
    } else if (direction < 0 && posInGop <= 5) {
      const prevLocal = (Math.floor(localFrame / gopSize) - 1) * gopSize;
      if (prevLocal >= 0 && !frameCache.has(seg.startFrame + prevLocal)) {
        if (!gopQueueBusy) scheduleGop(seg.index, prevLocal);
      } else if (seg.index - 1 >= 0) {
        ensureSegment(seg.index - 1);
      }
    }
  }
}

// =========================================================================
// 5. Fallback Universal: Pacotes .bin de Quadros WebP 1x1 Individuais
// =========================================================================
async function ensureWebpPack(packIdx) {
  const fb = manifest.fallbackWebp1x1;
  if (!fb || packIdx < 0 || packIdx >= fb.packs.length) return;
  if (packLoaded.has(packIdx) || packFetching.has(packIdx)) return;
  packFetching.add(packIdx);
  const pack = fb.packs[packIdx];
  try {
    const res = await fetch(baseUrl + pack.file);
    if (!res.ok) throw new Error(String(res.status));
    const buf = await res.arrayBuffer();
    stats.networkBytes += buf.byteLength;
    stats.networkReqs++;
    const dv = new DataView(buf);
    const count = dv.getUint32(0, true);
    let off = 4 + count * 4;
    for (let i = 0; i < count; i++) {
      const sz = dv.getUint32(4 + i * 4, true);
      const blob = new Blob([buf.slice(off, off + sz)], { type: 'image/webp' });
      packBlobs.set(pack.startFrame + i, blob);
      off += sz;
    }
    packLoaded.add(packIdx);
    // Evicta blobs muito distantes (mantem no maximo ~60 blobs em RAM)
    if (packBlobs.size > 72) {
      for (const f of packBlobs.keys()) {
        if (Math.abs(f - targetFrame) > 48) packBlobs.delete(f);
      }
      packLoaded.clear();
      for (const p of fb.packs) {
        if (packBlobs.has(p.startFrame)) packLoaded.add(p.index);
      }
    }
    if (targetFrame >= pack.startFrame && targetFrame <= pack.endFrame) {
      requestWebp1x1Frame(targetFrame);
    }
  } catch {
    // Fallback silencioso
  } finally {
    packFetching.delete(packIdx);
  }
}

async function decodeWebp1x1(frame) {
  if (frameCache.has(frame) || packDecoding.has(frame)) return;
  const blob = packBlobs.get(frame);
  if (!blob) return;
  if (packDecoding.size >= 3) return;
  packDecoding.add(frame);
  const t0 = performance.now();
  try {
    const bmp = await createImageBitmap(blob);
    const dt = performance.now() - t0;
    stats.decodes++;
    stats.decodeMsSum += dt;
    if (dt > stats.decodeMsMax) stats.decodeMsMax = +dt.toFixed(1);
    const bytes = bmp.width * bmp.height * 4;
    cachePut(frame, bmp, bytes, 1, false);
    if (frame === targetFrame || Math.abs(frame - targetFrame) <= 2) {
      renderFrame(targetFrame);
    }
  } catch {
    // Ignora erro pontual
  } finally {
    packDecoding.delete(frame);
  }
}

function requestWebp1x1Frame(frame) {
  const fb = manifest.fallbackWebp1x1;
  if (!fb) return;
  const packIdx = Math.floor(frame / fb.packSize);
  ensureWebpPack(packIdx);
  ensureWebpPack(packIdx + direction);
  if (!frameCache.has(frame) && packBlobs.has(frame)) decodeWebp1x1(frame);
  // Pre-decodifica 2 quadros a frente (nao 11 folhas gigantes!)
  for (let step = 1; step <= 2; step++) {
    const nf = frame + step * direction;
    if (nf >= 0 && nf <= manifest.lastFrame && !frameCache.has(nf) && packBlobs.has(nf)) {
      decodeWebp1x1(nf);
    }
  }
}

// =========================================================================
// 6. Renderizacao no Canvas (Sem Penhasco de Poster!)
// =========================================================================
function renderFrame(frame) {
  if (!ctx || !canvas) return;
  const isStop = manifest.stops.includes(frame);
  const stopEntry = isStop ? stopCache.get(frame) : null;
  const exactMotion = frameCache.get(frame);

  let chosenImg = null;
  let chosenFrame = frame;
  let chosenQuality = 0;
  let detailLabel = 'still';

  if (stopEntry) {
    chosenImg = stopEntry.img;
    chosenQuality = 2;
    detailLabel = 'hd';
  } else if (exactMotion) {
    chosenImg = exactMotion.img;
    chosenQuality = 1;
    detailLabel = mode === 'webcodecs' ? `vc${tierSize}` : `w${manifest.fallbackWebp1x1.size}`;
  } else {
    // Em vez do penhasco showPoster(), usa o quadro mais proximo ja pronto em cache (ate 6 quadros de distancia)
    let bestDist = 7;
    for (const [f, v] of frameCache) {
      const d = Math.abs(f - frame);
      if (d < bestDist) {
        bestDist = d;
        chosenImg = v.img;
        chosenFrame = f;
        chosenQuality = 1;
        detailLabel = mode === 'webcodecs' ? `vc${tierSize}` : `w${manifest.fallbackWebp1x1.size}`;
      }
    }
    if (!chosenImg) {
      // Se ainda nao ha nenhum quadro de movimento, usa a parada mais proxima ja decodificada
      let bestStopDist = Infinity;
      for (const [sf, sv] of stopCache) {
        const d = Math.abs(sf - frame);
        if (d < bestStopDist) {
          bestStopDist = d;
          chosenImg = sv.img;
          chosenFrame = sf;
          chosenQuality = 2;
          detailLabel = 'still-morph';
        }
      }
    }
  }

  if (!chosenImg) return;
  if (chosenFrame === paintedFrame && paintedQuality >= chosenQuality) return;

  try {
    ctx.drawImage(chosenImg, 0, 0, canvas.width, canvas.height);
    paintedFrame = chosenFrame;
    paintedQuality = chosenQuality;
    stats.draws++;
    self.postMessage({ type: 'painted', frame: chosenFrame, target: frame, detail: detailLabel });
  } catch {
    // Frame fechado concorrentemente — ignora e tenta no proximo tick
  }
}

// =========================================================================
// 7. Read-Time Predictive Warming (Aquece o Proximo Trecho Enquanto o Usuario Le)
// =========================================================================
function scheduleWarming() {
  if (warmTimer) clearTimeout(warmTimer);
  if (!stageActive || mode === 'still') return;
  warmTimer = setTimeout(async () => {
    if (!stageActive || !manifest) return;
    const stopIdx = manifest.stops.indexOf(targetFrame);
    if (stopIdx < 0) return;

    // 1) Garante a parada HD atual e a proxima parada
    ensureStop(targetFrame);
    const nextStop = manifest.stops[stopIdx + 1];
    if (nextStop != null) ensureStop(nextStop);

    if (mode === 'webcodecs') {
      // 2) Baixa e aquece o 1o GOP do proximo segmento (stopIdx -> stopIdx + 1)
      const tier = manifest.videoTiers[String(tierSize)];
      if (stopIdx < tier.segments.length) {
        const mp4 = await ensureSegment(stopIdx);
        if (mp4 && !gopQueueBusy && stageActive) {
          scheduleGop(stopIdx, 0);
        }
      }
    } else if (mode === 'webp1x1') {
      const packIdx = Math.floor(targetFrame / manifest.fallbackWebp1x1.packSize);
      ensureWebpPack(packIdx);
      ensureWebpPack(packIdx + 1);
    }
  }, 180);
}

// =========================================================================
// 8. Inicializacao e Deteccao de Capacidade Real
// =========================================================================
async function detectWebCodecsSupport(preferredSize) {
  if (typeof VideoDecoder === 'undefined') return null;
  const tier = manifest.videoTiers[String(preferredSize)] || Object.values(manifest.videoTiers)[0];
  if (!tier) return null;
  try {
    const hw = await VideoDecoder.isConfigSupported({
      codec: tier.codec,
      codedWidth: tier.size,
      codedHeight: tier.size,
      hardwareAcceleration: 'prefer-hardware',
    });
    if (hw?.supported) return tier.size;
    // Mesmo sem prefer-hardware explicito, em desktop/browsers modernos WebCodecs e mais rapido que WebP 2x2
    const any = await VideoDecoder.isConfigSupported({
      codec: tier.codec,
      codedWidth: tier.size,
      codedHeight: tier.size,
    });
    if (any?.supported) return tier.size;
  } catch {}
  return null;
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    canvas = msg.canvas;
    ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (ctx) ctx.imageSmoothingQuality = 'medium';
    manifest = msg.manifest;
    baseUrl = msg.baseUrl;
    budgetBytes = (msg.budgetMB || 64) * 1024 * 1024;
    supportsAvif = Boolean(msg.supportsAvif);

    // Escolha inteligente do tier de resolucao pelos PIXELS FISICOS reais + mobile/RAM/rede:
    // - Celular (6" ~440 CSS px): 960px em movimento (~2.15x Retina, apenas 5.77 MB totais, 17 quadros em 64MB!) + paradas 1440px AVIF!
    // - Desktop tela grande/Retina: 1440px em movimento (14.09 MB totais) + paradas 1440px AVIF!
    const availableSizes = Object.keys(manifest.videoTiers).map(Number).sort((a, b) => a - b);
    const maxPhysical = msg.physicalPx || 1080;
    const isConstrained = msg.mobile || msg.compact || msg.slowNet;
    let chosenSize = availableSizes[0] || 960;
    if (msg.forceTier && manifest.videoTiers[String(msg.forceTier)]) {
      chosenSize = msg.forceTier;
    } else if (!isConstrained) {
      for (const s of availableSizes) {
        chosenSize = s;
        if (s >= maxPhysical * 0.9) break;
      }
    }

    if (msg.stillOnly) {
      mode = 'still';
      tierSize = chosenSize;
    } else {
      const vcSize = msg.forceFallback ? null : await detectWebCodecsSupport(chosenSize);
      if (vcSize) {
        mode = 'webcodecs';
        tierSize = vcSize;
      } else {
        mode = 'webp1x1';
        tierSize = manifest.fallbackWebp1x1.size;
      }
    }

    // Ajusta resolucao interna do canvas para o necessario (sem desperdicer VRAM em tela 768px!)
    const targetCanvasDim = Math.min(1440, Math.max(960, Math.round(maxPhysical / 64) * 64));
    canvas.width = targetCanvasDim;
    canvas.height = targetCanvasDim;

    stats.mode = mode;
    stats.tierSize = tierSize;
    self.postMessage({ type: 'ready', mode, tierSize, canvasDim: targetCanvasDim });

    // Carrega imediatamente a parada 0 (ultra rapida) e inicia warming da cena 1->2
    await ensureStop(manifest.stops[0]);
    renderFrame(manifest.stops[0]);
    scheduleWarming();
    return;
  }

  if (msg.type === 'frame') {
    const f = Math.max(0, Math.min(manifest.lastFrame, msg.frame | 0));
    if (f !== targetFrame) {
      direction = f > targetFrame ? 1 : -1;
      targetFrame = f;
    }
    if (manifest.stops.includes(f)) ensureStop(f);
    if (mode === 'webcodecs') requestWebCodecsFrame(f);
    else if (mode === 'webp1x1') requestWebp1x1Frame(f);
    else {
      // still-morph: garante a parada mais proxima
      let nearest = manifest.stops[0], best = Infinity;
      for (const s of manifest.stops) {
        const d = Math.abs(s - f);
        if (d < best) { best = d; nearest = s; }
      }
      ensureStop(nearest);
    }
    renderFrame(f);
    scheduleWarming();
    return;
  }

  if (msg.type === 'active') {
    stageActive = Boolean(msg.value);
    if (!stageActive) {
      if (warmTimer) clearTimeout(warmTimer);
      purgeMotionCache();
    } else {
      scheduleWarming();
    }
    return;
  }

  if (msg.type === 'resize') {
    const maxPhysical = msg.physicalPx || 1080;
    const dim = Math.min(1440, Math.max(960, Math.round(maxPhysical / 64) * 64));
    if (canvas && (canvas.width !== dim || canvas.height !== dim)) {
      canvas.width = dim;
      canvas.height = dim;
      paintedFrame = -1;
      renderFrame(targetFrame);
    }
    return;
  }

  if (msg.type === 'stats') {
    self.postMessage({
      type: 'stats',
      stats: {
        ...stats,
        networkMB: +(stats.networkBytes / 1e6).toFixed(2),
        cacheMB: +(cacheBytes / 1048576).toFixed(1),
        cachedFrames: frameCache.size,
        cachedStops: stopCache.size,
        cachedSegments: segDataCache.size,
        decodeAvgMs: stats.decodes ? +(stats.decodeMsSum / stats.decodes).toFixed(2) : 0,
      },
    });
  }
};
