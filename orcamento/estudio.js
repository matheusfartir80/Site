'use strict';

const config = window.FARTIR_PREVIA;
const textures = { liso: 'Liso', ondulado: 'Ondulado', cacheado: 'Cacheado', crespo: 'Crespo' };
const defaultChoices = { service: '', style: '', bald: '', top: '', beard: '', design: 'none', brow: false, dye: false };
const s = { ...defaultChoices, texture: 'liso' };
if (config.demo) Object.assign(s, { service: 'combo', texture: 'crespo', style: 'fade', top: 'short', beard: 'remove' });

const definitions = {
  service: [
    ['cut', 'Só Corte', 'R$ 30–45'],
    ['combo', 'Corte + Barba', 'R$ 40–65'],
    ['beard_only', 'Só Barba', 'R$ 10–20']
  ],
  style: [
    ['machine', 'Máquina uniforme', 'R$ 30–35 • ~20 min'],
    ['social', 'Social básico', 'R$ 30–35 • ~30 min'],
    ['fade', 'Degradê', 'R$ 35–40 • ~40 min'],
    ['scissors', 'Médio / longo na tesoura', 'R$ 35–40 • ~40 min']
  ],
  bald: [
    ['none', 'Sem calvície', 'R$ 35'],
    ['light', 'Entradas leves', 'R$ 30–35'],
    ['moderate', 'Moderada', 'R$ 30–35'],
    ['advanced', 'Avançada', 'R$ 30–35']
  ],
  top: [
    ['short', 'Curto', 'Fácil manutenção'],
    ['medium', 'Médio', 'Versátil'],
    ['long', 'Longo', 'Mais volume']
  ],
  beard: [
    ['remove', 'Retirar toda', '+ R$ 10 • ~10 min'],
    ['goatee', 'Cavanhaque', '+ R$ 15 • ~15 min'],
    ['full', 'Barba completa', '+ R$ 20 • ~20 min']
  ],
  design: [
    ['none', 'Sem desenho / Risco simples', 'Incluso (+R$ 0)'],
    ['custom', 'Desenho elaborado', '+ R$ 5 • ~10 min']
  ]
};

const el = id => document.getElementById(id);
const show = (id, visible) => { el(id).hidden = !visible };
const money = (a, b) => a === b ? 'R$ ' + a : 'R$ ' + a + '–' + b;
const label = (group, id) => definitions[group].find(item => item[0] === id)?.[1] || '';

function cost() {
  let extra = (s.brow ? 5 : 0) + (s.dye ? 20 : 0);

  if (s.service === 'beard_only') {
    let bVal = { remove: 10, goatee: 15, full: 20 }[s.beard];
    if (!bVal) return [10 + extra, 20 + extra];
    return [bVal + extra, bVal + extra];
  }

  let a = 30, b = 45;
  if (s.style === 'machine') { a = 30; b = 35; }
  else if (s.style === 'social') { a = (s.bald && s.bald !== 'none') ? 30 : 35; b = 35; }
  else if (['fade', 'scissors'].includes(s.style)) { a = 35; b = 40; }

  let beard = 0;
  if (s.service === 'combo') {
    if (!s.beard && !s.style) return [40 + extra, 65 + extra];
    beard = { remove: 10, goatee: 15, full: 20 }[s.beard] || 10;
    let beardMax = { remove: 10, goatee: 15, full: 20 }[s.beard] || 20;
    let designCost = s.design === 'custom' ? 5 : 0;
    return [a + beard + designCost + extra, b + beardMax + designCost + extra];
  }

  let designCost = s.design === 'custom' ? 5 : 0;
  return [a + designCost + extra, b + designCost + extra];
}

function estimateMinutes() {
  if (!s.service) return 30;
  let min = 0;
  if (s.service !== 'beard_only') {
    min += { machine: 20, social: 30, fade: 40, scissors: 40 }[s.style] || 30;
    if (s.design === 'custom') min += 10;
  }
  if (s.service === 'combo' || s.service === 'beard_only') {
    min += { remove: 10, goatee: 15, full: 20 }[s.beard] || 15;
  }
  if (s.brow) min += 5;
  if (s.dye) min += 20;
  return min;
}

function progressPercent() {
  if (!s.service) return 0;
  let req = 0, done = 0;
  if (s.service !== 'beard_only') {
    req++; if (s.style) done++;
    if (s.style === 'social') { req++; if (s.bald) done++; }
    if (['social', 'fade'].includes(s.style)) { req++; if (s.top) done++; }
  }
  if (s.service === 'combo' || s.service === 'beard_only') {
    req++; if (s.beard) done++;
  }
  return req === 0 ? 25 : Math.round((done / req) * 100);
}

function complete() {
  if (!s.service) return false;
  if (s.service === 'beard_only') return !!s.beard;
  if (!s.style) return false;
  if (s.style === 'social' && (!s.bald || !s.top)) return false;
  if (s.style === 'fade' && !s.top) return false;
  if (s.service === 'combo' && !s.beard) return false;
  return true;
}

function choiceButton(group, id, title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'choice';
  button.dataset.group = group;
  button.dataset.value = id;
  button.textContent = title;
  return button;
}

function asset(key) {
  return config.assets ? config.assets[key] : config.assetRoot + key;
}

function buildControls() {
  for (const [group, entries] of Object.entries(definitions)) {
    for (const [id, title, detail] of entries) {
      const button = choiceButton(group, id, title);
      if (detail && ['service', 'style', 'beard', 'design'].includes(group)) {
        const detailNode = document.createElement('span');
        detailNode.className = 'sub';
        detailNode.textContent = detail;
        button.append(detailNode);
      }
      el(group).append(button);
    }
  }
  for (const [id, name] of Object.entries(textures)) {
    const button = choiceButton('texture', id, name);
    button.classList.add('texture');
    const portrait = new Image(43, 43);
    portrait.alt = '';
    portrait.src = asset(id + '/amostra.webp');
    button.prepend(portrait);
    el('texture-list').append(button);
  }
}

function currentLook() {
  const beardOnly = s.service === 'beard_only';
  const cut = beardOnly ? 'social' : s.style || 'fade';
  const length = s.top || 'medium';
  const density = s.bald || 'none';
  const beard = s.service === 'cut' ? 'remove' : s.beard || 'remove';
  let silhouette = cut;
  if (cut === 'social') silhouette += '-' + length + '-' + density;
  if (cut === 'fade') silhouette += '-' + length;
  const title = beardOnly ? (s.beard ? label('beard', beard) : 'Referência de barba') :
    (s.style ? label('style', cut) : 'Referência de corte');
  const parts = [];
  if (!beardOnly && s.style) {
    if (s.top && ['social', 'fade'].includes(cut)) parts.push('Topo ' + label('top', length).toLowerCase());
    if (s.bald && cut === 'social') {
      const degree = { none: 'Sem calvície', light: 'Entradas leves', moderate: 'Calvície moderada', advanced: 'Calvície avançada' };
      parts.push(degree[density]);
    }
  }
  if (s.service === 'combo' && s.beard) parts.push(beard === 'remove' ? 'Rosto liso' : label('beard', beard));
  if (beardOnly) parts.push('Cabelo de referência');
  if (!beardOnly && !s.style) parts.push(s.service ? 'Selecione um corte' : 'Selecione um serviço');
  const design = Boolean(s.style && !beardOnly && s.design === 'custom');
  if (design) parts.push('Desenho elaborado');
  return {
    key: s.texture + '/' + silhouette + '-' + beard + '.webp',
    title, description: parts.join(' · '),
    textureLabel: 'Cabelo ' + textures[s.texture].toLowerCase(), design
  };
}

function razorDetail(key) {
  const [x, y, width, r, g, b] = config.marks[key];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1000');
  svg.setAttribute('class', 'design-overlay');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + width / 100 + ')');
  path.setAttribute('d', 'M0 0 Q24 0 45 -12 Q69 -26 100 -32 Q70 -29 46 -15 Q23 -2 0 0Z M14 9 Q36 7 57 -8 Q72 -17 85 -20 Q71 -13 57 -4 Q36 10 14 9Z');
  path.setAttribute('fill', 'rgb(' + [r, g, b].join(',') + ')');
  svg.append(path);
  return svg;
}

let requestedLook = '';
let renderId = 0;

async function updatePortrait() {
  const look = currentLook();
  const version = JSON.stringify(look);
  if (requestedLook === version) return;
  requestedLook = version;
  const id = ++renderId;
  const stage = el('look-stage');
  stage.setAttribute('aria-busy', 'true');
  el('look-zoom').disabled = true;
  show('look-status', false);
  try {
    const image = new Image();
    image.className = 'headshot';
    image.alt = [look.title, look.textureLabel, look.description].filter(Boolean).join('. ');
    image.src = asset(look.key);
    await image.decode();
    if (id !== renderId) return;
    const frame = document.createElement('div');
    frame.className = 'portrait';
    frame.append(image);
    if (look.design) frame.append(razorDetail(look.key));
    el('look-photo').replaceChildren(frame);
    el('look-zoom').disabled = false;
  } catch (error) {
    if (id !== renderId) return;
    el('look-photo').replaceChildren();
    el('look-status').textContent = 'A imagem desta opção não carregou.';
    show('look-status', true);
    requestedLook = '';
  }
  if (id !== renderId) return;
  el('look-title').textContent = look.title;
  el('look-description').textContent = look.description;
  el('look-texture-label').textContent = look.textureLabel;
  stage.setAttribute('aria-busy', 'false');
}

function render() {
  const hair = s.service === 'cut' || s.service === 'combo';
  const hasStyle = hair && !!s.style;
  for (const button of document.querySelectorAll('button[data-group]')) {
    const selected = s[button.dataset.group] === button.dataset.value;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('selected', selected);
  }
  show('start-hint', !s.service);
  show('stylePanel', hair);
  show('baldPanel', hasStyle && s.style === 'social');
  show('topPanel', hasStyle && ['social', 'fade'].includes(s.style));
  show('beardPanel', (s.service === 'combo' && hasStyle) || s.service === 'beard_only');
  show('designPanel', hasStyle);
  show('design-hint', hasStyle && s.design === 'custom');
  show('extrasPanel', !!s.service);
  show('actions', !!s.service);
  el('extra-title').textContent = hasStyle ? 'Acabamento e adicionais' : 'Serviços adicionais';
  el('brow').checked = s.brow;
  el('dye').checked = s.dye;
  el('price').textContent = money(...cost());
  el('time').textContent = '~' + estimateMinutes() + ' min';
  const progress = progressPercent();
  el('progress').style.width = progress + '%';
  el('progress').classList.toggle('full', progress === 100);
  show('result', false);
  updatePortrait();
}

function choose(group, value) {
  if (s[group] === value) return;
  if (group === 'service') {
    const keepCut = s.service && s.service !== 'beard_only' && value !== 'beard_only';
    if (keepCut) {
      s.service = value;
      s.beard = '';
    } else {
      Object.assign(s, defaultChoices, { service: value });
      el('extrasPanel').open = false;
    }
  } else {
    s[group] = value;
    if (group === 'style') Object.assign(s, { bald: '', top: '', design: 'none' });
  }
  render();
}

function summaryPrice(isComplete) {
  if (isComplete) return money(...cost());
  let base = 40;
  let beardCost = 0;
  if (s.service === 'combo') {
    beardCost = { remove: 10, goatee: 15, full: 20 }[s.beard] || 15;
  } else if (s.service === 'beard_only') {
    base = { remove: 10, goatee: 15, full: 20 }[s.beard] || 15;
  }
  const total = base + beardCost + (s.brow ? 5 : 0) + (s.dye ? 20 : 0) + (s.design === 'custom' ? 5 : 0);
  return `R$ ${total}`;
}

function makeSummary() {
  const finished = complete();
  const items = [label('service', s.service)];
  const hair = s.service !== 'beard_only';
  if (hair) {
    items.push(s.style ? label('style', s.style) : 'Estilo a definir', 'Cabelo ' + textures[s.texture].toLowerCase());
    if (s.style === 'social' && s.bald) items.push('Volume / calvície — ' + label('bald', s.bald));
    if (s.top) items.push('Topo ' + label('top', s.top).toLowerCase());
  }
  if (s.service !== 'cut') items.push(s.beard ? 'Barba — ' + label('beard', s.beard) : 'Barba a definir');
  if (hair && s.design === 'custom') items.push('Desenho elaborado (+R$ 5)');
  if (s.brow) items.push('Sobrancelha (+R$ 5)');
  if (s.dye) items.push('Tintura (+R$ 20)');
  const price = summaryPrice(finished);
  const mins = estimateMinutes();
  el('result-price').textContent = price;
  el('result-time').textContent = '~' + mins + ' minutos';
  el('result-notice').textContent = finished ? 'Valor confirmado na avaliação presencial.' : 'Estimativa parcial. Algumas escolhas ficam para a avaliação presencial.';
  el('result-items').replaceChildren(...items.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  const summaryText = ['Fala Matheus! Fiz meu orçamento no site.', ...items.map(item => '- ' + item),
    'Estimativa de ' + price + ' (~' + mins + ' min)', 'Quais horários você tem disponíveis?'].join('\n');
  const digits = String(window.SITE?.WHATSAPP || config.phone).replace(/\D/g, '');
  const phone = digits.startsWith('55') && digits.length >= 12 ? digits : '55' + digits;
  el('whatsapp').href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(summaryText);
  show('result', true);
  el('result-title').focus({ preventScroll: true });
  el('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-group]');
  if (button) choose(button.dataset.group, button.dataset.value);
});
for (const id of ['brow', 'dye']) {
  el(id).addEventListener('change', () => { s[id] = el(id).checked; render() });
}
el('clear').addEventListener('click', () => {
  Object.assign(s, defaultChoices, { service: s.service, texture: 'liso' });
  el('extrasPanel').open = false;
  render();
  document.querySelector('#service [aria-pressed="true"]')?.focus();
});
el('look-zoom').addEventListener('click', () => {
  const frame = el('look-photo').firstElementChild;
  if (!frame) return;
  el('zoom-photo').replaceChildren(frame.cloneNode(true));
  el('zoom-caption').textContent = [el('look-title').textContent, el('look-texture-label').textContent, el('look-description').textContent].filter(Boolean).join(' · ');
  el('zoom-dialog').showModal();
});
el('close-zoom').addEventListener('click', () => el('zoom-dialog').close());
el('zoom-dialog').addEventListener('click', event => { if (event.target === el('zoom-dialog')) el('zoom-dialog').close() });
el('finish').addEventListener('click', makeSummary);
buildControls();
render();
