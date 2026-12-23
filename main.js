/* The scene is a 1920x1080 "world" scaled to cover the viewport, so the glass image,
   the painted stool and the film frames always line up. Scroll drives one timeline. */
const $ = (s, el = document) => el.querySelector(s);
const FRAMES = { pour: 100, dunk: 100 };       // images in assets/film, in order
const TOTAL = FRAMES.pour + FRAMES.dunk;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- scene scale ---------- */
function fit() {
  const { clientWidth: w, clientHeight: h } = $('.stall');
  document.documentElement.style.setProperty('--world', Math.max(w / 1920, h / 1080) * 1.002);
}

/* ---------- film ---------- */
const film = $('.film'), fctx = film.getContext('2d');
const frames = [];
const state = { frame: 0 };
let drawn = null;
const src = i => `assets/film/${String(i).padStart(3, '0')}.webp`;

function drawFrame() {
  // Show the closest earlier frame if the exact one is still downloading.
  let i = Math.round(state.frame);
  while (i > 0 && !frames[i]) i--;
  const img = frames[i];
  if (img && img !== drawn) { fctx.drawImage(img, 0, 0, film.width, film.height); drawn = img; }
}
function loadFrames() {
  // Coarse pass first, so a fast scroller still sees the whole motion.
  const order = [];
  for (const step of [8, 4, 2, 1]) for (let i = 0; i < TOTAL; i += step) if (!order.includes(i)) order.push(i);
  if (!order.includes(TOTAL - 1)) order.splice(1, 0, TOTAL - 1);
  const next = () => {
    const i = order.shift();
    if (i === undefined) return;
    const img = new Image();
    img.src = src(i);
    img.decode().then(() => { frames[i] = img; drawFrame(); }).catch(() => {}).finally(next);
  };
  for (let n = 0; n < 6; n++) next();
}

/* ---------- steam ---------- */
function startSteam(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
  if (!gl) return;
  const compile = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, `
    precision highp float; varying vec2 u; uniform float t;
    float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
    void main(){
      vec2 p=u; float y=p.y;
      p.x+=(fbm(vec2(y*2.2-t*.35,t*.12))-.5)*.55*y;               // column sways more as it rises
      float warp=fbm(p*vec2(3.5,2.2)+vec2(0.,-t*.45));
      float wisps=fbm(vec2(p.x*6.+warp*2.6,y*2.4-t*.55));
      float body=smoothstep(.42,.78,wisps);
      float width=mix(.2,.36,y);
      float a=body*smoothstep(width,0.,abs(p.x-.5))*smoothstep(0.,.12,y)*smoothstep(1.,.35,y);
      a*=smoothstep(0.,.08,u.x)*smoothstep(1.,.92,u.x);
      gl_FragColor=vec4(vec3(1.,.96,.88)*a,a)*.85;
    }`));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const time = gl.getUniformLocation(prog, 't');
  let onScreen = true;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe($('.stage'));
  gsap.ticker.add(t => {
    if (!onScreen || +gsap.getProperty(canvas, 'opacity') < .01) return;
    gl.uniform1f(time, t % 600);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
}

/* ---------- spices ----------
   x, y: resting offset from scene centre. far: blur + size read as depth. */
const SPICES = [
  { n: 'ginger',   x: -330, y: -250, w: 250, r: -18 },
  { n: 'cardamom', x:  340, y: -280, w: 170, r: 30 },
  { n: 'clove',    x: -290, y:   90, w: 110, r: -60 },
  { n: 'cinnamon', x:  400, y:   20, w: 260, r: 12 },
  { n: 'gur',      x:  320, y:  270, w: 170, r: -20 },
  { n: 'cardamom', x: -400, y:  300, w: 140, r: 110 },
  { n: 'clove',    x:  250, y: -440, w:  90, r: 80 },
  { n: 'ginger',   x:  780, y:  400, w: 460, r: 150, blur: 9 },
  { n: 'cinnamon', x: -800, y: -430, w: 480, r: 70, blur: 10 },
  { n: 'clove',    x:  830, y: -380, w: 260, r: 20, blur: 7 },
];

/* ---------- burst ----------
   Bursts out of the glass as it leaves the hero. at: scroll time it leaves the glass.
   x, y: how far it is thrown from the glass. hang: floats beside the glass over the chai
   panels, then drops when they open; the rest fall straight through. front: passes in front. */
const BURST = [
  { n: 'sprig',    x: -520, y: -430, w: 200, r: -200, at: 2.2, front: 1 },
  { n: 'sprig',    x:  430, y: -470, w: 210, r:  140, at: 2.4 },
  { n: 'cardamom', x: -300, y: -520, w: 130, r:  260, at: 2.6 },
  { n: 'leaf',     x:  250, y: -560, w: 160, r: -320, at: 2.8, front: 1 },
  { n: 'ginger',   x: -680, y: -260, w: 210, r: -150, at: 3.0 },
  { n: 'leaf',     x:  640, y: -330, w: 190, r:  280, at: 3.2, front: 1 },
  { n: 'sprig',    x: -160, y: -600, w: 140, r:  360, at: 3.4 },
  { n: 'cardamom', x:  720, y: -190, w: 150, r: -240, at: 3.6, front: 1 },
  { n: 'sprig',    x: -600, y: -480, w: 180, r:  190, at: 3.8, front: 1 },
  { n: 'leaf',     x:  380, y: -360, w: 180, r: -260, at: 4.0 },
  { n: 'leaf',     x: -860, y: -380, w: 200, r:  230, at: 4.2 },
  { n: 'sprig',    x:  860, y: -440, w: 170, r:  300, at: 4.4 },
  { n: 'ginger',   x:  560, y: -560, w: 160, r:  170, at: 4.6 },
  { n: 'leaf',     x: -420, y: -300, w: 160, r: -340, at: 4.8, front: 1 },
  { n: 'sprig',    x: -900, y: -120, w: 420, r:  120, at: 3.4, front: 1, blur: 8 },
  { n: 'leaf',     x:  960, y: -200, w: 510, r: -160, at: 3.0, front: 1, blur: 9 },
  { n: 'sprig',    x: -250, y: -190, w: 150, r:  -40, at: 3.1, hang: 1, front: 1 },
  { n: 'cardamom', x:  255, y: -230, w: 120, r:  200, at: 3.5, hang: 1 },
  { n: 'sprig',    x: -235, y:   60, w: 160, r:  230, at: 3.9, hang: 1 },
  { n: 'leaf',     x:  245, y:   20, w: 180, r: -150, at: 4.3, hang: 1, front: 1 },
  { n: 'ginger',   x:  215, y:  250, w: 130, r:   60, at: 4.7, hang: 1, front: 1 },
  { n: 'leaf',     x: -215, y:  270, w: 150, r:  -70, at: 5.1, hang: 1, front: 1 },
];

/* Extra pieces that shower straight through the last scene. x: lane, at: when it starts. */
const SHOWER = [
  { n: 'cardamom', x: -640, w: 150, r:  260, at: 82.0 },
  { n: 'sprig',    x: -420, w: 190, r: -200, at: 82.6 },
  { n: 'gur',      x: -800, w: 150, r:  180, at: 83.2 },
  { n: 'ginger',   x:  420, w: 200, r: -160, at: 83.6 },
  { n: 'clove',    x: -520, w: 100, r:  320, at: 84.0 },
  { n: 'cardamom', x:  620, w: 160, r: -280, at: 84.4 },
  { n: 'gur',      x:  330, w: 140, r:  240, at: 85.2 },
  { n: 'sprig',    x:  800, w: 220, r:  200, at: 85.8 },
  { n: 'clove',    x:  480, w: 110, r: -300, at: 86.6 },
  { n: 'cardamom', x:  880, w: 150, r:  260, at: 87.4 },
  { n: 'gur',      x:  700, w: 120, r: -220, at: 88.4 },
  { n: 'sprig',    x:  360, w: 170, r:  240, at: 89.4 },
];

function addShower(tl, portrait) {
  SHOWER.forEach(p => {
    const el = document.createElement('div');
    el.className = 'spice';
    el.style.width = p.w * (portrait ? .62 : 1) + 'px';
    el.innerHTML = `<img src="assets/img/${p.n}.webp" alt="">`;
    $('.spices').append(el);
    gsap.set(el, { x: p.x * (portrait ? .27 : 1), y: -760, rotation: 0 });
    tl.to(el, { y: 800, duration: 7, ease: 'power1.in' }, p.at)
      .to(el, { rotation: p.r, duration: 7 }, p.at);
  });
}

function addBurst(tl, portrait, heroX) {
  document.querySelectorAll('.burst').forEach(b => b.replaceChildren());
  const ease = gsap.parseEase('power1.inOut');
  BURST.forEach(b => {
    const el = document.createElement('div');
    el.className = 'spice';
    el.style.width = b.w * (portrait ? .62 : 1) + 'px';
    if (b.blur) el.style.filter = `blur(${b.blur}px)`;
    el.innerHTML = `<img src="assets/img/${b.n}.webp" alt="">`;
    $(b.front ? '.burst-front' : '.burst-back').append(el);

    const originX = heroX * (1 - ease(Math.min(1, (b.at - 2) / 9)));   // where the glass is right then
    const originY = portrait ? -60 : -190;                            // surface of the tea
    const kx = portrait ? .46 : 1, ky = portrait ? .75 : 1;
    gsap.set(el, { x: originX, y: originY, scale: .12, rotation: 0, autoAlpha: 0 });
    tl.set(el, { autoAlpha: 1 }, b.at);

    if (b.hang) {
      const x = b.x * kx, y = b.y * (portrait ? .5 : 1) + (portrait ? 30 : 0);
      tl.to(el, { x, duration: 8, ease: 'power2.out' }, b.at)
        .to(el, { y: y - 240, scale: 1, rotation: b.r * .6, duration: 3.4, ease: 'power2.out' }, b.at)
        .to(el, { y, rotation: b.r, duration: 4.6, ease: 'sine.inOut' }, b.at + 3.4)
        .to(el, { y: y + 24, rotation: b.r + 18, duration: 22.5 - b.at - 8 }, b.at + 8)
        .to(el, { y: y + 1300, rotation: b.r + 200, duration: 6, ease: 'power2.in' }, 22.5);
    } else {
      tl.to(el, { x: originX * .5 + b.x * kx, duration: 12, ease: 'power1.out' }, b.at)
        .to(el, { rotation: b.r, duration: 12 }, b.at)
        .to(el, { scale: 1, duration: 2.6, ease: 'power2.out' }, b.at)
        .to(el, { y: originY + b.y * ky, duration: 4, ease: 'power2.out' }, b.at)
        .to(el, { y: 900, duration: 8, ease: 'power2.in' }, b.at + 4);
    }
    tl.set(el, { autoAlpha: 0 }, 29);
  });
}

function build(portrait) {
  const heroX = portrait ? 0 : 240;            // glass stands beside the painted sun
  const glass = $('.glass'), box = $('.spices');
  box.replaceChildren();
  const spices = SPICES.map(s => {
    const el = document.createElement('div');
    el.className = 'spice';
    el.style.width = s.w * (portrait ? .62 : 1) + 'px';
    if (s.blur) el.style.filter = `blur(${s.blur}px)`;
    el.innerHTML = `<img src="assets/img/${s.n}.webp" alt="">`;
    box.append(el);
    const k = portrait ? .46 : 1;
    return { ...s, el, x: s.x * k, y: s.y * (portrait ? .85 : 1) };
  });
  const near = spices.filter(s => !s.blur), far = spices.filter(s => s.blur);

  gsap.set('.stall .world img', { x: portrait ? -360 : 0 });
  gsap.set(glass, { x: heroX, y: portrait ? 0 : 38, scale: portrait ? .8 : 1 });
  gsap.set('.steam', { opacity: 1 });
  gsap.set(spices.map(s => s.el), { x: i => spices[i].x, y: -1400, rotation: i => spices[i].r - 160 });

  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '.story', start: 'top top', end: 'bottom bottom', scrub: .7, invalidateOnRefresh: true },
  });
  const show = (sel, at, until) => {
    tl.fromTo(sel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 2 }, at);
    if (until) tl.to(sel, { autoAlpha: 0, duration: 2 }, until);
  };

  /* 0-14: the stall scrolls away, the glass does not */
  tl.to('.copy-hero', { yPercent: portrait ? 0 : -60, autoAlpha: 0, duration: 5 }, 1)
    .to('.stall', { yPercent: -100, duration: 12 }, 2)
    .fromTo('.doors', { autoAlpha: 1, yPercent: 100 }, { yPercent: 0, duration: 12 }, 2)
    .to(glass, { x: 0, y: portrait ? 40 : -20, rotation: -7, scale: portrait ? .62 : .9, duration: 9, ease: 'power1.inOut' }, 2)
    .to(glass, { rotation: 5, duration: 8, ease: 'sine.inOut' }, 11)
  /* 22-30: shutters open, the glass lands on the stool */
    .addLabel('menu', 16)
    .to('.door-l', { xPercent: -104, duration: 8, ease: 'power2.in' }, 22)
    .to('.door-r', { xPercent: 104, duration: 8, ease: 'power2.in' }, 22)
    .set('.doors', { autoAlpha: 0 }, 30)
    .to(glass, { rotation: 0, scale: 1, y: 0, duration: 7, ease: 'power2.inOut' }, 23);

  addBurst(tl, portrait, heroX);

  /* 26-46: spices tumble down, hang, then dive into the tea */
  near.forEach((s, i) => {
    tl.to(s.el, { y: s.y, rotation: s.r, duration: 8, ease: 'power2.out' }, 25 + i * .7)
      .to(s.el, { y: s.y + 26, rotation: s.r + 24, duration: 8 }, 33 + i * .7)
      .to(s.el, { x: (i % 3 - 1) * 45, duration: 4.5, ease: 'sine.inOut' }, 40.5 + i * .45)
      .to(s.el, { y: -205, scale: .22, rotation: s.r + 200, duration: 4.5, ease: 'back.in(1.4)' }, 40.5 + i * .45)
      .to(s.el, { autoAlpha: 0, duration: .4 }, 44.7 + i * .45);
  });
  far.forEach((s, i) => {
    tl.to(s.el, { y: s.y, rotation: s.r, duration: 9, ease: 'power2.out' }, 27 + i)
      .to(s.el, { y: s.y + 1700, rotation: s.r + 90, duration: 9, ease: 'power1.in' }, 39 + i);
  });
  show('.copy-spices', 31, 44);
  tl.addLabel('spices', 36);

  /* 49-90: film. Frame 0 is the same picture as the still scene, so the swap is invisible */
  tl.to('.steam', { opacity: 0, duration: 2 }, 46)
    .to(film, { opacity: 1, duration: .6 }, 48.6)
    .set(glass, { autoAlpha: 0 }, 49.3)
    .fromTo(state, { frame: 0 }, { frame: FRAMES.pour - 1, duration: 19, onUpdate: drawFrame }, 49.3)
    .to(state, { frame: TOTAL - 1, duration: 19, onUpdate: drawFrame }, 70);
  show('.copy-milk', 51, 65);
  show('.copy-dunk', 70, 85);

  /* 86-100: spices pour in from above for the last word */
  // (kept to the right and the corners, clear of the headline and the splash)
  spices.filter(s => s.x > 0 || s.y > 200).forEach((s, i) => {
    const push = s.blur ? 1 : s.x < 0 ? .85 : (portrait ? 1.1 : 1.25);
    tl.set(s.el, { x: s.x * push, y: -1100, scale: 1, autoAlpha: 1, rotation: s.r - 200 }, 85.5)
      .to(s.el, { y: s.y, rotation: s.r, duration: 7, ease: 'power2.out' }, 86 + i * .8);
  });
  addShower(tl, portrait);
  show('.copy-end', 89);
  tl.to({}, { duration: 1 }, 99);

  return tl;
}

/* ---------- navigation ---------- */
function wireNav(getTimeline) {
  document.querySelectorAll('[data-label]').forEach(a => a.addEventListener('click', e => {
    const tl = getTimeline();
    if (!tl) return;
    e.preventDefault();
    scrollTo({ top: tl.scrollTrigger.labelToScroll(a.dataset.label), behavior: 'smooth' });
  }));
}

/* ---------- order ---------- */
const MENU = [
  ['Kadak masala', 20, 2], ['Adrak', 20, 0], ['Elaichi', 25, 0], ['Gur', 25, 0], ['Glucose biscuit', 5, 0],
].map(([name, price, qty]) => ({ name, price, qty }));

function wireOrder() {
  const form = $('.counter'), list = $('.lines'), status = $('.status');
  list.innerHTML = MENU.map((m, i) => `<li><b>${m.name}</b><span class="price">₹${m.price}</span>
    <div class="step" data-i="${i}"><button type="button" data-d="-1" aria-label="One less ${m.name}">−</button>
    <output aria-label="${m.name} quantity"></output><button type="button" data-d="1" aria-label="One more ${m.name}">+</button></div></li>`).join('');
  const render = () => {
    list.querySelectorAll('.step').forEach(el => {
      const { qty } = MENU[el.dataset.i];
      $('output', el).textContent = qty;
      $('[data-d="-1"]', el).disabled = qty === 0;
    });
    $('#total').textContent = '₹' + MENU.reduce((s, m) => s + m.price * m.qty, 0);
  };
  list.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const m = MENU[b.parentElement.dataset.i];
    m.qty = Math.min(20, Math.max(0, m.qty + +b.dataset.d));
    status.textContent = '';
    render();
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const items = MENU.filter(m => m.qty);
    // TODO: send `items` to a real ordering backend. Nothing leaves the page today.
    status.textContent = items.length
      ? `Order placed: ${items.map(m => `${m.qty} ${m.name}`).join(', ')}.`
      : 'Add at least one chai, then place the order.';
  });
  render();
}

/* ---------- start ---------- */
let timeline = null;
wireOrder();
wireNav(() => timeline);
if (reduced) {
  document.documentElement.classList.add('still');
  fit();
  addEventListener('resize', fit);
} else {
  gsap.registerPlugin(ScrollTrigger);
  fit();
  addEventListener('resize', fit);
  startSteam($('.steam'));
  loadFrames();
  gsap.matchMedia().add({ portrait: '(max-aspect-ratio: 1/1)', wide: '(min-aspect-ratio: 1/1)' }, ctx => {
    timeline = build(ctx.conditions.portrait);
  });
  gsap.ticker.add(() => {
    if (!timeline) return;
    const t = timeline.time();
    const past = timeline.scrollTrigger.scroll() > timeline.scrollTrigger.end + innerHeight * .9;
    $('.nav').classList.toggle('on-light', t > 27 && !past);
  });
}
