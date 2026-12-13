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
  const stillFrames = [0, 72, 150, 220, 290, 374, 435, 466, 467]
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

// O canvas usa o tamanho físico da área visível, limitado pelo maior original.
  const canvas = $('#frames')
  const ctx = canvas.getContext('2d', { alpha: false })
  const keys = stops.map(t => Math.round(t * fps))
  const staticOnly = () => reduced.matches || navigator.connection?.saveData || !ctx
  const local = location.protocol === 'file:' || !window.fetch
  const files = new Map()
  const decoded = new Map()
  const fetching = new Set()
  const decoding = new Set()
  const failed = new Set()
  const fileName = i => 'midia/frames/frame_' + String(i + 1).padStart(4, '0') + '.webp'
  const valid = i => i >= 0 && i <= lastFrame
  let target = -1, painted = -1, direction = 1, posterIndex = 0
  let nearby = [], preload = [], drawId = 0

  function sizeCanvas() {
    const side = Math.min(1440, Math.max(1080, Math.ceil(square.offsetWidth * (devicePixelRatio || 1))))
    if (side === canvas.width || !ctx) return
    canvas.width = canvas.height = side
    painted = -1
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    if (decoded.has(target)) drawFrame()
    else square.classList.remove('playing')
  }

  function showPoster() {
    const index = Math.max(0, active)
    square.classList.remove('playing')
    painted = -1
    delete canvas.dataset.frame
    if (posterIndex !== index) {
      posterIndex = index
      poster.src = 'midia/cenas/' + index + '.jpg'
    }
    contour(stillFrames[index])
  }

  function drawFrame() {
    if (!ctx || target < 0) return
    let best = target
    if (!decoded.has(best)) {
      // Não volte no tempo quando uma requisição antiga chegar fora de ordem.
      best = painted
      for (const i of decoded.keys()) {
        if (Math.abs(i - target) > 10 || (i - target) * direction > 0) continue
        if (best < 0 || Math.abs(i - target) < Math.abs(best - target)) best = i
      }
      if (failed.has(target) && keys.includes(target)) return showPoster()
    }
    if (best === painted || !decoded.has(best)) return
    ctx.drawImage(decoded.get(best), 0, 0, canvas.width, canvas.height)
    painted = best
    canvas.dataset.frame = String(best + 1)
    contour(best)
    square.classList.add('playing')
  }

  function queueDraw() {
    if (!drawId) drawId = requestAnimationFrame(() => { drawId = 0; drawFrame() })
  }

  async function download(i) {
    fetching.add(i)
    try {
      const response = await fetch(fileName(i))
      if (!response.ok) throw Error(String(response.status))
      files.set(i, await response.blob())
    } catch {
      failed.add(i)
      if (target === i) queueDraw()
    } finally {
      fetching.delete(i)
      pump()
    }
  }

  async function decode(i) {
    decoding.add(i)
    let url
    try {
      let image
      if (!local && window.createImageBitmap) {
        image = await createImageBitmap(files.get(i))
      } else {
        image = new Image()
        image.decoding = 'async'
        image.src = local ? fileName(i) : (url = URL.createObjectURL(files.get(i)))
        await image.decode()
      }
      if (nearby.includes(i)) {
        decoded.set(i, image)
        queueDraw()
      } else image.close?.()
    } catch {
      failed.add(i)
      if (target === i) queueDraw()
    } finally {
      if (url) URL.revokeObjectURL(url)
      decoding.delete(i)
      pump()
    }
  }

  // Arquivos compactados ficam disponíveis para a volta. Decodificar o filme
  // inteiro ocuparia mais de 2 GB; mantenha somente os vizinhos do cursor.
  function pump() {
    if (document.hidden || !ctx) return
    for (const i of nearby) {
      if (decoding.size >= 3) break
      if (!failed.has(i) && !decoded.has(i) && !decoding.has(i) && (local || files.has(i))) decode(i)
    }
    if (local) return
    for (const group of [nearby, preload]) {
      for (const i of group) {
        if (fetching.size >= 6) return
        if (!files.has(i) && !fetching.has(i) && !failed.has(i)) download(i)
      }
    }
  }

  function bufferScene(scene) {
    preload = []
    if (staticOnly() || local) return
    const here = keys[scene]
    const next = keys[Math.min(scene + 1, lastScene)]
    const prev = keys[Math.max(0, scene - 1)]
    preload.push(here, next, prev, ...keys)
    // Comece com amostras distribuídas; complete os intervalos em seguida.
    for (const stride of [8, 4, 2, 1]) {
      for (let i = here; i < next; i += stride) preload.push(i)
    }
    preload = [...new Set(preload)]
    queueMicrotask(pump)
  }

  function updateFrames(t) {
    const frame = staticOnly() ? keys[Math.max(0, active)] : Math.min(lastFrame, Math.round(t * fps))
    if (target === frame) return
    if (target >= 0) direction = Math.sign(frame - target)
    target = frame
    if (!ctx) return showPoster()
    nearby = [frame]
    if (!staticOnly()) {
      for (let step = 1; step <= 9; step++) {
        nearby.push(frame + step * direction)
        if (step <= 3) nearby.push(frame - step * direction)
      }
      nearby = nearby.filter(valid)
    }
    for (const [i, image] of decoded) {
      if (nearby.includes(i)) continue
      image.close?.()
      decoded.delete(i)
    }
    if (decoded.has(frame)) drawFrame()
    else if (staticOnly() || painted < 0 ||
      (keys.includes(frame) && (failed.has(frame) || Math.abs(frame - painted) > 12))) showPoster()
    pump()
  }

  function resumeFrames() {
    target = -1
    failed.clear()
    bufferScene(Math.max(0, active))
    measure()
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pump() })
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
      bufferScene(scene)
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

  // Uma única posição dirige a página, as legendas e o vídeo. O deslocamento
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
    height = hero.offsetHeight
    range = Math.max(1, story.offsetHeight - height)
    const inset = Math.max(0, 100 - $('.feature-copy').offsetTop)
    benefitsY = story.offsetHeight - inset
    bottom = Math.max(range + 1, root.scrollHeight - innerHeight)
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
