(() => {
  'use strict'

  const $ = selector => document.querySelector(selector)
  const $$ = selector => Array.from(document.querySelectorAll(selector))
  const clamp = x => Math.min(1, Math.max(0, x))
  function phase(t, a, b) {
    const p = clamp((t - a) / (b - a))
    return p * p * (3 - 2 * p)
  }

  const root = document.documentElement
  const story = $('#story')
  const hero = $('.hero')
  const header = $('#topbar')
  const brand = $('#logo')
  const next = $('#next')
  const cue = $('.cue')
  const copy = $('#copy')
  const narrow = matchMedia('(max-aspect-ratio: 11/10)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const poster = $('#poster')
  const square = $('.square')
  const shade = $('.shade')
  const spill = $('.spill')
  const glow = $('.glow')
  const footer = $('#final')
  const sample = $('#sample')
  const action = $('.last-action')
  const demo = $('#demonstracao')
  const watch = $('#watch')
  const menu = $('#menu')
  const menuKey = $('#menukey')
  const resultLink = $('#menu [data-result]')

  const stops = [0, 2.4, 5.2, 7.5, 9.83, 12.73, 14.2, 15.55]
  const lastScene = stops.length - 1
  const pause = stops[lastScene]
  const sceneY = i => range * i / lastScene
  const sceneAt = y => lastScene * clamp(y / range)
  function filmTime(lane) {
    const i = Math.min(Math.floor(lane), lastScene - 1)
    return stops[i] + (stops[i + 1] - stops[i]) * (lane - i)
  }
  const fps = 30
  const lastFrame = Math.round(pause * fps)
  let labels, slides = [], active = -1
  let range = 1, height = 1, bottom = 1
  let raf = 0, lastTick = 0, position = 0
  // As coordenadas vêm da câmera 3D do filme. Cada quadro inclui a
  // face e a lateral do aparelho e, quando visíveis, os cinco cartões.
  const silhouette = $('#contour')
  const signature = $('.signature')
  let outlineFrame = -1
  function contour(frame) {
    const index = Math.min(467, frame)
    if (index === outlineFrame) return
    if ((index >= 444) !== (outlineFrame >= 444)) square.style.filter = index >= 444 ? 'url(#ink)' : ''
    outlineFrame = index
    const paths = window.CUT_OUTLINES[index].map((q, k) => {
      const rx = k < 2 ? .145 : .10
      const ry = k < 2 ? .068 : .06
      const point = (a, b, f) => {
        const x = q[2*a] + (q[2*b] - q[2*a]) * f
        const y = q[2*a + 1] + (q[2*b + 1] - q[2*a + 1]) * f
        return Math.round(x) + ' ' + Math.round(y)
      }
      let d = ''
      for (let a = 0; a < 4; a++) {
        const prev = (a + 3) % 4, next = (a + 1) % 4
        const r1 = a % 2 ? rx : ry, r2 = a % 2 ? ry : rx
        d += (a ? 'L' : 'M') + point(a, prev, r1) +
          'C' + point(a, prev, r1 * .448) + ' ' + point(a, next, r2 * .448) +
          ' ' + point(a, next, r2)
      }
      return d + 'Z'
    })
    silhouette.setAttribute('d', paths.join(''))
  }

  // Teste A/B: canvas e fontes sempre em 1440 px, inclusive em movimento.
  const canvas = $('#frames')
  const keys = stops.map(t => Math.round(t * fps))
  const boxes = [[384,96,696,1344],[384,72,720,1368],[360,72,744,1368],[360,72,744,1368],[360,72,744,1368],[360,72,744,1368],[360,48,744,1392],[360,24,744,1416],[360,0,768,1440],[336,0,792,1440],[336,0,792,1440],[336,0,816,1440],[288,0,864,1416],[216,0,984,1392],[144,0,1080,1392],[96,0,1128,1368],[96,0,1152,1368],[96,0,1152,1368],[96,0,1152,1368],[96,0,1152,1368],[96,0,1152,1368],[96,0,1152,1368],[96,0,1152,1368],[120,0,1128,1368],[120,0,1128,1368],[168,0,1080,1368],[216,0,1008,1368],[240,0,960,1392],[264,0,912,1416],[264,0,912,1416],[192,0,960,1416],[144,0,960,1416],[72,0,1032,1392],[48,24,1128,1344],[48,72,1224,1272],[48,120,1296,1200],[48,144,1344,1152],[48,144,1368,1152],[48,168,1368,1128],[24,168,1392,1104],[24,144,1392,1128],[48,96,1344,1200],[72,24,1320,1296],[144,0,1248,1368],[240,0,1152,1392],[288,0,1104,1392],[288,0,1104,1392],[264,0,1080,1392],[240,0,1032,1392],[240,0,960,1368],[216,0,1008,1344],[216,0,1008,1320],[192,0,1056,1320],[168,0,1128,1320],[144,0,1200,1320],[144,0,1248,1344],[120,0,1296,1344],[120,0,1296,1344],[144,0,1272,1392],[144,0,1224,1416],[192,0,1128,1440],[216,0,1032,1440],[240,0,984,1440],[240,0,960,1440],[240,0,960,1416],[240,0,960,1416],[240,0,960,1392],[240,0,960,1368],[216,0,1008,1368],[192,0,1056,1368],[168,0,1080,1368],[144,0,1104,1368],[120,0,1152,1368],[96,0,1176,1368],[72,0,1200,1368],[48,0,1224,1368],[48,0,1224,1368],[48,0,1224,1392],[72,0,1200,1392],[96,0,1152,1416],[120,0,1104,1416],[144,0,1080,1416],[192,0,1008,1440],[216,0,960,1440],[216,0,960,1440],[240,0,936,1440],[240,0,936,1416],[264,0,888,1416],[264,0,888,1416],[264,0,912,1416],[264,0,936,1416],[240,0,960,1416],[240,0,984,1440],[240,0,984,1440],[240,0,1008,1440],[216,0,1032,1440],[216,0,1056,1440],[216,0,1080,1440],[216,0,1080,1440],[216,0,1104,1440],[216,0,1104,1440],[216,0,1104,1416],[216,0,1080,1416],[216,0,1080,1416],[216,0,1056,1416],[216,0,1032,1392],[240,0,1008,1392],[240,0,984,1392],[264,0,936,1392],[264,0,912,1416],[264,0,888,1440],[264,0,888,1440],[264,0,864,1440],[264,0,864,1440],[264,0,864,1440],[264,0,840,1440],[288,0,816,1440]]
  const local = location.protocol === 'file:'
  const stillOnly = () => reduced.matches || local || !ctx
  const base = 'midia/fluxo/'
  const blobs = new Map(), fetching = new Set(), failed = new Set()
  const ready = new Map(), decoding = new Set()
  let ctx = null, target = -1, direction = 1, painted = -1, quality = 0
  let posterIndex = 0, pending = 0
  let wants = [], queue = []

  function sizeCanvas() {
    if (ctx) ctx.imageSmoothingQuality = 'high'
  }

  function showPoster() {
    const index = Math.max(0, active)
    if (posterIndex !== index) {
      posterIndex = index
      poster.src = base + 'p' + keys[index] + '.webp'
    }
    contour(keys[index])
    painted = -1
    quality = 0
    canvas.dataset.detail = 'poster'
    canvas.dataset.frame = String(keys[index] + 1)
    square.classList.remove('playing')
  }

  function redraw() {
    if (pending) return
    pending = requestAnimationFrame(() => { pending = 0; draw() })
  }

  function draw() {
    if (target < 0) return
    if (!ctx) return showPoster()
    const frame = ready.get('p' + target)
    const index = Math.floor(target / 4)
    const sheet = ready.get('u' + index)
    const level = frame ? 2 : sheet ? 1 : 0
    if (target === painted && quality >= level) return
    if (!level) {
      if (painted < 0 || keys.includes(target) || Math.abs(target - painted) > 10) showPoster()
      return
    }
    if (frame) {
      ctx.drawImage(frame, 0, 0)
    } else {
      // Os recortes têm escala 1:1. O restante é ocultado pela máscara SVG.
      const [x, y, w, h] = boxes[index]
      const k = target % 4
      ctx.drawImage(sheet, (k % 2) * w, Math.floor(k / 2) * h, w, h, x, y, w, h)
    }
    painted = target
    quality = level
    contour(target)
    canvas.dataset.frame = String(target + 1)
    canvas.dataset.detail = frame ? 'hd' : 'ultra'
    square.classList.add('playing')
  }

  async function download(n) {
    fetching.add(n)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(base + 'y' + n + '.bin', {signal:controller.signal})
      if (!response.ok) throw Error(String(response.status))
      const blob = await response.blob()
      const sizes = new DataView(await blob.slice(0, 12).arrayBuffer())
      const parts = []
      let offset = 12
      for (let j = 0; j < 3; j++) {
        const bytes = sizes.getUint32(j * 4, true)
        if (!bytes) throw Error('Folha ausente')
        parts.push(blob.slice(offset, offset + bytes, 'image/webp'))
        offset += bytes
      }
      if (offset !== blob.size) throw Error('Pacote incompleto')
      parts.forEach((part, j) => blobs.set('u' + (n * 3 + j), part))
    } catch {
      failed.add(n)
    } finally {
      clearTimeout(timer)
      fetching.delete(n)
      pump()
    }
  }

  async function decode(id) {
    decoding.add(id)
    let source
    const stop = id[0] === 'p'
    try {
      let image
      if (!stop && window.createImageBitmap) {
        try { image = await createImageBitmap(blobs.get(id)) } catch { /* Usar Image abaixo. */ }
      }
      if (!image) {
        image = new Image()
        image.src = stop ? base + id + '.webp' : (source = URL.createObjectURL(blobs.get(id)))
        await image.decode()
      }
      const [w, h] = stop ? [1440, 1440] : boxes[Number(id.slice(1))].slice(2).map(v => 2 * v)
      if (image.width !== w || image.height !== h) {
        image.close?.()
        throw Error('Resolução inesperada')
      }
      if (wants.includes(id) && ctx) {
        ready.set(id, image)
        redraw()
      } else image.close?.()
    } catch {
      failed.add(id)
    } finally {
      if (source) URL.revokeObjectURL(source)
      decoding.delete(id)
      pump()
    }
  }

  function pump() {
    if (document.hidden || !ctx) return
    for (const n of queue) {
      if (fetching.size >= 4) break
      if (!fetching.has(n) && !failed.has(n) && !blobs.has('u' + n * 3)) download(n)
    }
    for (const id of wants) {
      if (decoding.size >= 3) break
      if (ready.has(id) || decoding.has(id) || failed.has(id)) continue
      if (id[0] === 'p' || blobs.has(id)) decode(id)
    }
  }

  function plan() {
    const g = Math.floor(target / 12), h = Math.floor(target / 4), d = direction
    const next = d > 0 ? keys.find(k => k > target) : keys.slice().reverse().find(k => k < target)
    wants = keys.includes(target) ? ['p' + target] : []
    queue = []
    if (!stillOnly()) {
      for (let i = 0; i < 9; i++) {
        const n = g + i * d
        if (n >= 0 && n * 12 <= lastFrame) queue.push(n)
      }
      if (next != null) wants.push('p' + next)
      const count = (navigator.deviceMemory || 8) <= 4 ? 4 : 6
      for (let i = 0; i < count; i++) {
        const n = h + i * d
        if (n >= 0 && n < boxes.length) wants.push('u' + n)
      }
      const behind = 'u' + (h - d)
      if (ready.has(behind)) wants.push(behind)
    }
    for (const [id, image] of ready) {
      if (!wants.includes(id) || !ctx) {
        image.close?.()
        ready.delete(id)
      }
    }
    pump()
  }

  function updateFrames(t) {
    const value = t * fps
    const frame = stillOnly() ? keys[Math.max(0, active)]
      : value >= lastFrame - .65 ? lastFrame : Math.round(value)
    if (frame === target) return
    if (target >= 0) direction = Math.sign(frame - target)
    target = frame
    plan()
    draw()
  }

  function resumeFrames() {
    target = -1
    failed.clear()
    measure()
  }

  function openCanvas() {
    try { ctx = canvas.getContext('2d', {alpha:false}) } catch { ctx = null }
    sizeCanvas()
  }
  openCanvas()
  canvas.addEventListener('contextlost', () => {
    ctx = null
    showPoster()
    resumeFrames()
  })
  canvas.addEventListener('contextrestored', () => {
    openCanvas()
    resumeFrames()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { pump(); redraw() }
  })
  window.addEventListener('online', resumeFrames)

  // As traduções da apresentação usam o seletor, o armazenamento e a
  // detecção do idioma já usados pelas páginas de licença e suporte.
  function translate({detail: {lang}}) {
    labels = window.CUT_SCENES[lang] || window.CUT_SCENES['pt-BR']
    copy.dir = lang === 'ar' ? 'rtl' : 'ltr'
    copy.classList.toggle('plain', /^(ru|tr|ar|hi|ko|ja|zh-CN|de)$/.test(lang))
    cue.dir = copy.dir
    $$('[data-result]').forEach(el => { el.textContent = labels.result })
    $('[data-back]').textContent = labels.back
    resultLink.hidden = demo.hidden
    slides = labels.scenes.map(([tag, lead, action, desc], i) => {
      const panel = document.createElement('div')
      panel.className = 'scene'
      const title = document.createElement(i ? 'h2' : 'h1')
      title.className = 'title'
      title.append(text('span', 'lead', lead), ' ', text('b', 'action', action))
      panel.append(text('p', 'kicker', tag), title, text('p', 'desc', desc))
      return panel
    })
    copy.replaceChildren(...slides)
    active = -1
    fit()
    document.fonts.ready.then(fit)
  }

  function text(tag, cls, value) {
    const el = document.createElement(tag)
    el.className = cls
    el.textContent = value
    return el
  }

  function fit() {
    if (!labels) return
    const titles = slides.map(s => s.querySelector('.title'))
    titles.forEach(t => { t.style.fontSize = '' })
    const price = $('.amount strong')
    price.style.fontSize = ''
    const available = slides[0].clientWidth * .987
    const sizes = titles.map(title => {
      const [a,b] = title.children
      const px = parseFloat(getComputedStyle(title).fontSize)
      const needed = narrow.matches
        ? a.scrollWidth + b.scrollWidth + px * .28
        : Math.max(a.scrollWidth, b.scrollWidth * 1.03)
      return px * Math.min(1, available / Math.max(1, needed))
    })
    const priceScale = $('.deal').clientWidth / Math.max(price.offsetWidth, 1)
    if (priceScale < 1) price.style.fontSize = parseFloat(getComputedStyle(price).fontSize) * priceScale * .96 + 'px'
    titles.forEach((title, i) => { title.style.fontSize = sizes[i] + 'px' })
    updateCue()
    measure()
  }

  function updateCue() {
    const first = active <= 0
    const last = active === slides.length - 1
    next.classList.toggle('first', first)
    next.classList.toggle('last', last)
    cue.textContent = last ? window.CUT_I18N.STRINGS[root.lang].nav_perks
      : first ? labels.scroll : labels.more
  }

  // Cada ponto de repouso tem uma frase e um quadro próprios.
  function displayScene(lane) {
    const scene = Math.round(lane)
    if (scene !== active) {
      active = scene

      slides.forEach((panel, i) => panel.setAttribute('aria-hidden', String(i !== active)))
      updateCue()
    }
    if (reduced.matches) lane = scene
    slides.forEach((panel, i) => {
      const distance = i - lane
      const d = Math.abs(distance)
      const visible = d < .71
      panel.classList.toggle('is-shown', visible)
      if (!visible) return
      panel.style.opacity = 1 - phase(d, .29, .71)
      panel.style.transform = 'translate3d(0,' + (distance * 111 - 50) + '%,0)'
    })
  }

  // Luzes da página. Os dois reflexos são vetores locais pré-compostos.
  const trails = $('.trails')
  const near = $('.near')
  const far = $('.far')
  const dust = $('.embers')
  let seed = 187
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (let i = 0; i < 20; i++) {
    const spark = document.createElement('i')
    spark.style.left = 100 * random() + '%'
    spark.style.top = 100 * random() + '%'
    spark.style.width = 1 + random() ** 3 * 2.4 + 'px'
    spark.style.opacity = random() ** 2 * .52 + .1
    dust.append(spark)
  }

  function atmosphere(t, dim, exit) {
    if (reduced.matches) return
    const v = t / 18
    const a = Math.sin(t * .8), b = Math.cos(.69 * t)
    const cut = phase(t, 1.25, 2.1) * (1 - phase(t, 2.4, 3.9))
    const curve = phase(t, 7.84, 9.36) * (1 - phase(t, 9.8, 11.7))
    near.style.transform = 'translate(' + (-5 + 9*v) + '%, ' + (-5 - 4*a - 3*curve) + '%) rotate(' + (a*4 - 2) + 'deg)'
    far.style.transform = 'translate(' + (4 - 10*v) + '%, ' + (-6 + 3*b) + '%) rotate(' + (-6 + b*4) + 'deg)'
    trails.style.opacity = (.30 + .045*a + .06*cut + .065*curve) * (1 - .45*dim) * (1 - exit)
    dust.style.transform = 'translate(' + (-63 + v*132) + 'px, ' + (55 - v*117) + 'px) rotate(' + (-8 + v*13) + 'deg)'
    trails.classList.toggle('rest', t >= 17.36)
  }

  function paint(y) {
    const outgoing = phase(y, range, range + .74 * height)
    const endProgress = clamp(1 - (bottom - y) / height)
    const incoming = phase(endProgress, .25, .74)
    const middle = outgoing * (1 - incoming)
    const exit = phase(endProgress, .35, .85)
    const lane = sceneAt(y)
    const t = filmTime(lane) + (18 - pause) * clamp((endProgress - .19) / .81)
    const portrait = narrow.matches
    // A curva começa a ocupar a tela pouco depois de a linha do tempo sair.
    const textLane = lane > 3 && lane < 4 ? lane + .14 * Math.sin((lane - 3) * Math.PI) : lane
    displayScene(textLane)
    updateFrames(Math.min(t, pause))
    atmosphere(t, middle, exit)
    header.classList.toggle('compact', y > range + .45*height && endProgress < .58)
    brand.style.opacity = 1 - exit
    brand.style.visibility = exit === 1 ? 'hidden' : 'visible'
    hero.style.opacity = 1 - outgoing
    // A assinatura final é o arquivo de marca transparente, sem a luz do filme.
    // A marca acompanha a saída de Contato e desacelera ao chegar ao centro.
    const logoIn = phase(endProgress, 0, .8)
    const distance = (portrait ? .68 : .69) - endProgress
    const lift = distance > .1 ? distance : .1 * Math.max(0, (distance + .1) / .2) ** 2
    signature.style.opacity = phase(endProgress, 0, .12)
    signature.style.transform = 'translate(-50%, calc(-50% + ' + (height * lift) + 'px)) scale(' + (.79 + .21 * logoIn) + ')'
    const dim = 1 - outgoing
    const back = (1 - exit) * (1 - .92 * middle)
    square.style.opacity = dim
    spill.style.opacity = back
    glow.style.opacity = .53 * back
    shade.style.opacity = back
    // Alarga o enquadramento somente quando os cinco materiais se abrem.
    const fan = phase(t,3.53,4.46) * (1 - phase(t,5.56,6.43))
    const room = portrait ? 0 : .061 * (1 - phase(t,0,1.65)) + .04 * phase(t,15.3,16.1) * (1-exit)
    const vertical = portrait ? 34 + 6 * exit : 50 - 6 * exit
    const slide = 18 * outgoing * middle
    square.style.left = (portrait ? 50 : 72.2 - 22.2 * exit) + '%'
    square.style.top = vertical - slide + '%'
    square.style.setProperty('--visual', 115 - 15*fan)
    square.style.transform = 'translate(-50%, ' + (-50 + room*33) + '%) scale(' + (1-room) + ')'
    action.style.opacity = phase(endProgress, .29, .57)
    action.style.transform = 'translateY(' + (-height * .26 * (1 - phase(endProgress, .61, 1))) + 'px)'
  }

  // Uma única posição dirige a página, as legendas e o canvas. O deslocamento
  // acumulado fica limitado para um gesto forte não atravessar várias cenas.
  let destination = 0, driving = false, speed = 0, written = 0
  let touch = null, benefitsY = 0
  // A primeira tela de vantagens é a última parada guiada.
  const stopY = i => i > lastScene ? benefitsY : sceneY(Math.max(0, i))
  const nearestStop = y => y > (range + benefitsY) / 2 ? lastScene + 1 : Math.round(sceneAt(y))
  const guided = (y, direction) => y < benefitsY - 1 || (y <= benefitsY + 1 && direction < 0)
  const bounded = y => Math.min(bottom, Math.max(0, y))

  function measure() {
    sizeCanvas()
    const oldRange = range
    const previousLane = oldRange > 1 && position <= oldRange + 1 ? sceneAt(position) : null
    height = hero.offsetHeight
    range = Math.max(1, story.offsetHeight - height)
    const inset = Math.max(0, 100 - $('.feature-copy').offsetTop)
    benefitsY = story.offsetHeight - inset
    bottom = Math.max(range + 1, root.scrollHeight - innerHeight)
    // A rotação muda a altura de cada etapa. Reprojetar o progresso
    // relativo conserva a cena, inclusive no meio de um gesto.
    if (previousLane !== null && oldRange !== range) {
      const proportion = range / oldRange
      position = sceneY(previousLane)
      destination = destination <= oldRange + 1 ? destination * proportion : benefitsY
      if (touch?.vertical && !touch.free) {
        touch.origin *= proportion
        touch.start = touch.y + (touch.start - touch.y) * proportion
      }
      window.scrollTo({top: position, behavior: 'instant'})
      written = scrollY
    }
    if (!driving) position = bounded(scrollY)
    destination = bounded(destination)
    paint(position)
  }

  function release() {
    driving = false
    flowing = false
    speed = 0
    position = bounded(scrollY)
  }

  function tick(now) {
    raf = 0
    const dt = Math.min(.045, Math.max(.001, (now - lastTick) / 1000))
    lastTick = now
    if (driving) {
      const delta = destination - position
      const limit = height * (position < range ? .73 : 1.08)
      let aim = Math.sign(delta) * Math.min(limit, Math.abs(delta) * 12)
      if (flowing && touch?.free) {
        // Com o dedo na tela, acompanhe o arrasto de perto.
        aim = 2.1 * height * Math.tanh(delta * 17 / (2.1 * height))
      } else if (flowing) {
        // Ao soltar, a velocidade cai numa curva quadrática até o repouso.
        // A distância restante determina a velocidade, sem um trecho de cruzeiro.
        const remaining = Math.abs(delta) / (.82 * height)
        aim = Math.sign(delta) * 2.32 * height * Math.pow(remaining, 2 / 3)
      }
      speed += (aim - speed) * (1 - Math.exp(-dt * (flowing && touch?.free ? 31 : 26)))
      const step = Math.min(Math.abs(delta), Math.abs(speed) * dt)
      position = Math.abs(delta) < .6 ? destination : position + Math.sign(delta) * step
      window.scrollTo({top: position, behavior: 'instant'})
      written = scrollY
      if (Math.abs(destination - position) < .01) release()
    } else {
      position = bounded(scrollY)
    }
    paint(position)
    if (driving) requestTick()
  }

  function requestTick() {
    if (raf) return
    if (!driving) lastTick = performance.now()
    raf = requestAnimationFrame(tick)
  }

  function onScroll() {
    if (Math.abs(scrollY - written) < 1 && (driving || Math.abs(scrollY - position) < 1)) return
    release()
    requestTick()
  }

  function scrollToPosition(top) {
    if (reduced.matches) {
      window.scrollTo({top, behavior: 'instant'})
      release()
      paint(position)
      return
    }
    if (!driving) {
      speed = 0
      written = scrollY
      position = bounded(scrollY)
      lastTick = performance.now()
    }
    destination = bounded(top)
    driving = true
    requestTick()
  }

  function goScene(i) {
    flowing = false
    scrollToPosition(stopY(i))
  }

  // Depois das cenas não há paradas. O deslocamento segue o dedo e a
  // distância pendente é limitada para não acumular vários gestos rápidos.
  let flowing = false
  function glide(distance, tail = false) {
    if (!distance) return
    const y = driving ? position : scrollY
    const pending = flowing && driving ? destination - y : 0
    const reverse = pending * distance < 0
    if (reverse) speed = 0
    const wanted = (reverse ? 0 : pending) + distance
    const cap = height * (tail ? .82 : .61)
    const offset = Math.sign(wanted) * Math.min(cap, Math.abs(wanted))
    flowing = true
    scrollToPosition(Math.max(benefitsY, y + offset))
  }

  function canGuide(e) {
    return !reduced.matches && !document.fullscreenElement && !e.defaultPrevented &&
      (window.visualViewport?.scale ?? 1) <= 1.01 &&
      !e.target.closest?.('select, input, textarea, #menu, [contenteditable]')
  }

  // Um impulso da roda pode gerar dezenas de eventos, inclusive durante
  // a inércia do trackpad. Agrupe-os para avançar só uma cena.
  let wheelTime = -Infinity, wheelDirection = 0, wheelLocked = false
  function step(pixels, keyboard = false) {
    if (!pixels) return
    const direction = Math.sign(pixels)
    const now = performance.now()
    const fresh = keyboard || now - wheelTime > 170 || direction !== wheelDirection
    wheelTime = now
    wheelDirection = direction
    if (fresh) wheelLocked = false
    if (wheelLocked) return
    const y = driving ? position : scrollY
    if (!guided(y, direction)) return glide(pixels * .92)
    wheelLocked = true
    goScene(y > range + 1 ? lastScene + Number(direction > 0) : nearestStop(y) + direction)
  }

  window.addEventListener('wheel', e => {
    if (!e.cancelable || !canGuide(e) || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    e.preventDefault()
    step(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1))
  }, {passive:false})

  window.addEventListener('touchstart', e => {
    touch = null
    if (e.touches.length !== 1 || !canGuide(e)) return
    if (flowing) release()
    const {clientX:x, clientY:y} = e.touches[0]
    touch = {x, y, start:y, origin:scrollY, time:e.timeStamp, vertical:false, velocity:0}
  }, {passive:true})

  window.addEventListener('touchmove', e => {
    if (!touch) return
    if (e.touches.length !== 1 || !e.cancelable || !canGuide(e)) {
      finishDrag()
      return
    }
    const {clientX:x, clientY:y} = e.touches[0]
    const dy = touch.y - y
    if (!touch.vertical) {
      if (Math.hypot(dy, x - touch.x) < 3) return
      if (Math.abs(dy) < Math.abs(x - touch.x)) {
        touch = null
        return
      }
      touch.vertical = true
      touch.origin = scrollY
      touch.index = nearestStop(touch.origin)
      touch.free = !guided(touch.origin, dy)
      release()
    }
    e.preventDefault()
    const elapsed = Math.max(8, e.timeStamp - touch.time)
    touch.velocity = .42 * touch.velocity + .58 * dy / elapsed
    touch.y = y
    touch.time = e.timeStamp
    if (touch.free) return glide(dy * .95)
    const target = touch.origin + touch.start - y
    const lo = stopY(touch.index - 1)
    const hi = stopY(touch.index + 1)
    scrollToPosition(Math.min(hi, Math.max(lo, target)))
  }, {passive:false})

  function finishDrag(e) {
    const drag = touch
    touch = null
    if (!drag?.vertical) return
    const velocity = e && e.timeStamp - drag.time < 90 ? drag.velocity : 0
    if (drag.free) {
      // Inércia curta, proporcional à velocidade no instante em que o dedo sai.
      const carry = height * .34 * Math.tanh(velocity * 235 / (height * .34))
      if (Math.abs(carry) > 1) glide(carry, true)
      return
    }
    const dy = drag.start - drag.y
    const commit = Math.abs(dy) >= Math.min(42, height * .05) || Math.abs(velocity) > .3
    goScene(drag.index + (commit ? Math.sign(dy) : 0))
  }
  window.addEventListener('touchend', finishDrag, {passive:true})
  window.addEventListener('touchcancel', () => finishDrag(), {passive:true})

  window.addEventListener('keydown', e => {
    if (!canGuide(e) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('button, summary, a, video')) return
    const amount = {ArrowDown:56, ArrowUp:-56, PageDown:height, PageUp:-height, ' ':e.shiftKey ? -height : height}[e.key]
    if (!amount) return
    e.preventDefault()
    if (!e.repeat || scrollY > benefitsY) step(amount, true)
  })

  next.addEventListener('click', event => {
    event.preventDefault()
    const scene = Math.round(sceneAt(scrollY))
    goScene(scene + 1)
  })

  function showMenu(open) {
    menu.hidden = !open
    menuKey.setAttribute('aria-expanded', String(open))
  }
  menuKey.addEventListener('click', () => showMenu(menu.hidden))
  document.addEventListener('click', e => {
    if (!menu.hidden && !menuKey.contains(e.target)) showMenu(false)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) {
      showMenu(false)
      menuKey.focus({preventScroll: true})
    }
  })
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) showMenu(false)
  })

  // O vídeo de demonstração só toca após uma ação explícita.
  function showDemo(event) {
    if (demo.hidden) return
    event.preventDefault()
    showMenu(false)
    release()
    if (event.currentTarget === resultLink) {
      demo.scrollIntoView({block:'center', behavior:'instant'})
    }
    window.CUT_I18N.loadDemo()
    watch.hidden = true
    sample.hidden = false
    sample.focus({preventScroll:true})
    sample.play().catch(() => { /* O player nativo também permite iniciar manualmente. */ })
  }
  watch.addEventListener('click', showDemo)
  resultLink.addEventListener('click', showDemo)
  sample.addEventListener('ended', () => {
    sample.hidden = true
    watch.hidden = false
  })
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !sample.paused) sample.pause()
    }).observe(demo)
  }
  new MutationObserver(() => { resultLink.hidden = demo.hidden })
    .observe(demo, {attributes:true, attributeFilter:['hidden']})
  window.addEventListener('pagehide', () => sample.pause())

  // Permite rolar a simulação local também pelas bordas da moldura.
  if (location.protocol === 'file:' && parent !== window) {
    window.addEventListener('message', event => {
      if (event.source !== parent || !Number.isFinite(event.data?.drift)) return
      step(event.data.drift)
    })
  }

  if ('IntersectionObserver' in window && !reduced.matches) {
    const show = new IntersectionObserver(records => {
      for (const record of records) {
        if (!record.isIntersecting) continue
        record.target.classList.remove('waiting')
        show.unobserve(record.target)
      }
    }, {rootMargin:'0px 0px -5% 0px'})
    $$('.reveal').forEach(block => { block.classList.add('waiting'); show.observe(block) })
  }

  root.classList.add('enhanced')
  window.addEventListener('cut:i18n-applied', translate)
  window.addEventListener('scroll', onScroll, {passive:true})
  window.addEventListener('pageshow', measure)
  window.addEventListener('resize', fit, {passive:true})
  reduced.addEventListener('change', () => { release(); resumeFrames() })
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(() => { if (labels) measure() })
    resize.observe($('.information'))
    resize.observe(footer)
    resize.observe(story)
  }
  sizeCanvas()
  updateFrames(0)
})()
