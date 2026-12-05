/**
 * Renderização em precisão de ponto flutuante (WebGL + dither triangular)
 * para o vídeo de fumaça ambiente (#ambientVid) e brilho de fundo,
 * eliminando color banding (anéis redondos e linhas horizontais) e blocos
 * de compressão das sombras. Faz fallback automático para o vídeo DOM se
 * WebGL ou CORS não estiverem disponíveis.
 */
(function () {
  var bg = document.getElementById('ambientBg') || document.querySelector('.ambient-bg');
  var vid = document.getElementById('ambientVid');
  if (!bg || !vid) return;

  var seam = document.getElementById('ambientSeam');
  var veil = bg.querySelector('.ambient-veil');

  function runFallbackSeam() {
    if (!seam) return;
    var tick = function () {
      var d = vid.duration;
      if (d && isFinite(d) && d > 2) {
        var edge = 0.7;
        var t = vid.currentTime || 0;
        seam.style.opacity = String(0.18 + 0.82 * Math.min(Math.min(1, t / edge), Math.min(1, Math.max(0, d - t) / edge)));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function numAttr(name, fallback) {
    var raw = bg.getAttribute(name);
    var parsed = raw !== null ? parseFloat(raw) : NaN;
    return isFinite(parsed) ? parsed : fallback;
  }

  var baseVal = numAttr('data-base', 10);
  var vidHero = numAttr('data-vid-hero', 0.13);
  var vidLow = numAttr('data-vid-low', 0.055);
  var glowY = numAttr('data-glow-y', 1.08);
  var glowAmt = numAttr('data-glow-amt', 0.075);
  var glowRgbParts = (bg.getAttribute('data-glow-rgb') || '211,20,29').split(',').map(function (n) {
    var v = parseFloat(n);
    return isFinite(v) ? v / 255 : 0;
  });
  while (glowRgbParts.length < 3) glowRgbParts.push(0);

  var canvas = document.createElement('canvas');
  canvas.id = 'ambientCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none;';

  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) {
    runFallbackSeam();
    return;
  }

  var vsSrc = 'attribute vec2 p;varying vec2 vUv;void main(){vUv=p*0.5+0.5;vUv.y=1.0-vUv.y;gl_Position=vec4(p,0.0,1.0);}';
  var fsSrc = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform sampler2D uTex;',
    'uniform vec2 uRes;',
    'uniform vec2 uVidRes;',
    'uniform float uSeam;',
    'uniform float uScroll;',
    'uniform float uHasVid;',
    'uniform float uBase;',
    'uniform float uVidHero;',
    'uniform float uVidLow;',
    'uniform float uGlowY;',
    'uniform float uGlowAmt;',
    'uniform vec3 uGlowRgb;',
    'float hash12(vec2 p){',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'void main(){',
    '  vec2 uv = vUv;',
    '  vec3 base = vec3(uBase / 255.0);',
    '  vec3 smoke = vec3(0.0);',
    '  if (uHasVid > 0.5) {',
    '    float scrAspect = uRes.x / max(uRes.y, 1.0);',
    '    float vidAspect = uVidRes.x / max(uVidRes.y, 1.0);',
    '    vec2 cov = uv - 0.5;',
    '    if (scrAspect > vidAspect) { cov.y *= vidAspect / scrAspect; } else { cov.x *= scrAspect / vidAspect; }',
    '    cov = cov / 1.08 + 0.5;',
    '    vec2 px = 5.0 / max(uVidRes, vec2(1.0));',
    '    vec3 c = texture2D(uTex, cov).rgb * 0.25;',
    '    c += texture2D(uTex, cov + vec2(px.x, 0.0)).rgb * 0.125;',
    '    c += texture2D(uTex, cov - vec2(px.x, 0.0)).rgb * 0.125;',
    '    c += texture2D(uTex, cov + vec2(0.0, px.y)).rgb * 0.125;',
    '    c += texture2D(uTex, cov - vec2(0.0, px.y)).rgb * 0.125;',
    '    c += texture2D(uTex, cov + vec2(px.x, px.y)).rgb * 0.0625;',
    '    c += texture2D(uTex, cov + vec2(-px.x, px.y)).rgb * 0.0625;',
    '    c += texture2D(uTex, cov + vec2(px.x, -px.y)).rgb * 0.0625;',
    '    c += texture2D(uTex, cov + vec2(-px.x, -px.y)).rgb * 0.0625;',
    '    float lum = dot(c, vec3(0.299, 0.587, 0.114));',
    '    float gate = smoothstep(0.025, 0.085, lum);',
    '    c *= gate;',
    '    c = mix(vec3(lum * gate), c, 0.26);',
    '    float vidStrength = mix(uVidHero, uVidLow, clamp(uScroll, 0.0, 1.0)) * uSeam;',
    '    smoke = c * vidStrength;',
    '  }',
    '  vec2 gUv = vec2((uv.x - 0.5) * 1.15, (uv.y - uGlowY) * 1.75);',
    '  float glow = exp(-dot(gUv, gUv) * 3.2) * uGlowAmt * (1.0 - 0.35 * clamp(uScroll, 0.0, 1.0));',
    '  vec3 add = smoke + uGlowRgb * glow;',
    '  vec3 col = base + add;',
    '  float h1 = hash12(gl_FragCoord.xy);',
    '  float h2 = hash12(gl_FragCoord.xy + vec2(37.0, 91.0));',
    '  float mask = smoothstep(0.0, 0.0015, max(add.r, max(add.g, add.b)));',
    '  float dither = (h1 + h2 - 1.0) * (1.5 / 255.0) * mask;',
    '  gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  }

  var vs = compile(gl.VERTEX_SHADER, vsSrc);
  var fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    runFallbackSeam();
    return;
  }

  var prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    runFallbackSeam();
    return;
  }
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  var uTex = gl.getUniformLocation(prog, 'uTex');
  var uRes = gl.getUniformLocation(prog, 'uRes');
  var uVidRes = gl.getUniformLocation(prog, 'uVidRes');
  var uSeam = gl.getUniformLocation(prog, 'uSeam');
  var uScroll = gl.getUniformLocation(prog, 'uScroll');
  var uHasVid = gl.getUniformLocation(prog, 'uHasVid');
  var uBase = gl.getUniformLocation(prog, 'uBase');
  var uVidHero = gl.getUniformLocation(prog, 'uVidHero');
  var uVidLow = gl.getUniformLocation(prog, 'uVidLow');
  var uGlowY = gl.getUniformLocation(prog, 'uGlowY');
  var uGlowAmt = gl.getUniformLocation(prog, 'uGlowAmt');
  var uGlowRgb = gl.getUniformLocation(prog, 'uGlowRgb');

  // Ativa canvas WebGL e oculta o vídeo cru e véu CSS sem interromper decodificação
  bg.appendChild(canvas);
  if (veil) veil.style.display = 'none';
  if (seam) seam.style.opacity = '1';
  vid.style.opacity = '0.001';
  vid.style.filter = 'none';

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.floor(window.innerWidth * dpr);
    var h = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  var hasVid = 0;
  var failedCors = false;
  var rafId = 0;

  function restoreFallback() {
    failedCors = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    if (veil) veil.style.display = '';
    vid.style.opacity = '';
    vid.style.filter = '';
    runFallbackSeam();
  }

  function draw() {
    if (failedCors) return;
    resize();
    if (vid.readyState >= 2) {
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
        hasVid = 1;
      } catch (e) {
        if (e && e.name === 'SecurityError') {
          restoreFallback();
          return;
        }
      }
    }
    var d = vid.duration;
    var seamVal = 1.0;
    if (d && isFinite(d) && d > 2) {
      var edge = 0.7;
      var t = vid.currentTime || 0;
      seamVal = 0.18 + 0.82 * Math.min(Math.min(1, t / edge), Math.min(1, Math.max(0, d - t) / edge));
    }
    var scrollPct = Math.min(1, (window.scrollY || 0) / Math.max(window.innerHeight, 1));
    gl.uniform1i(uTex, 0);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uVidRes, vid.videoWidth || 1920, vid.videoHeight || 1080);
    gl.uniform1f(uSeam, seamVal);
    gl.uniform1f(uScroll, scrollPct);
    gl.uniform1f(uHasVid, hasVid);
    gl.uniform1f(uBase, baseVal);
    gl.uniform1f(uVidHero, vidHero);
    gl.uniform1f(uVidLow, vidLow);
    gl.uniform1f(uGlowY, glowY);
    gl.uniform1f(uGlowAmt, glowAmt);
    gl.uniform3f(uGlowRgb, glowRgbParts[0], glowRgbParts[1], glowRgbParts[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    rafId = requestAnimationFrame(draw);
  }
  rafId = requestAnimationFrame(draw);
})();
