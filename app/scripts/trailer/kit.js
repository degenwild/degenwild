// Trailer kit, injected into the live site by record.mjs. Not part of the app.
// Gives the recorder: title cards, letterbox, vignette, a fake cursor, and a "camera" (zoom/pan via CSS transforms).
(() => {
  if (window.T) return;
  const W = innerWidth, H = innerHeight;
  const css = document.createElement('style');
  css.textContent = `
    html,body{overflow:hidden!important;scrollbar-width:none}
    #tk{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;overflow:hidden;font-family:'Barlow Condensed',Inter,sans-serif}
    #tk .bar{position:absolute;left:0;right:0;height:0;background:#000;transition:height .9s cubic-bezier(.65,0,.35,1);z-index:5}
    #tk .bar.t{top:0}#tk .bar.b{bottom:0}
    #tk .vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 55%,#000a 100%);z-index:2}
    #tk .grain{position:absolute;inset:-50%;opacity:.07;z-index:3;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");animation:tkgrain .4s steps(4) infinite}
    @keyframes tkgrain{0%{transform:translate(0,0)}25%{transform:translate(-3%,2%)}50%{transform:translate(2%,-3%)}75%{transform:translate(-2%,-1%)}100%{transform:translate(1%,3%)}}
    #tk .card{position:absolute;inset:0;background:#000;display:grid;place-items:center;opacity:0;z-index:4;transition:opacity .25s}
    #tk .card.on{opacity:1}
    #tk .card .txt{text-align:center;color:#fff;font-weight:900;font-style:italic;text-transform:uppercase;line-height:.86;letter-spacing:2px}
    #tk .card .l{display:block;font-size:200px;opacity:0;filter:blur(14px);letter-spacing:60px;transform:scale(1.18);animation:tkin .9s cubic-bezier(.16,1,.3,1) forwards}
    #tk .card .l.s{font-size:64px;font-style:normal;letter-spacing:18px;color:#bdb3b3;font-weight:800;margin-top:26px}
    #tk .card .l.r{color:#ff3038;text-shadow:0 0 60px #ff303880}
    #tk .card .l.g{color:#ffd166;text-shadow:0 0 60px #ffd16680}
    #tk .card .l:nth-child(2){animation-delay:.18s}#tk .card .l:nth-child(3){animation-delay:.36s}#tk .card .l:nth-child(4){animation-delay:.54s}
    @keyframes tkin{to{opacity:1;filter:blur(0);letter-spacing:2px;transform:scale(1)}}
    #tk .card.out .txt{animation:tkout .35s ease-in forwards}
    @keyframes tkout{to{opacity:0;transform:scale(.92);filter:blur(8px)}}
    #tk .flash{position:absolute;inset:0;background:#fff;opacity:0;z-index:6}
    #tk .flash.go{animation:tkflash .38s ease-out}
    #tk .flash.red{background:#ff3038}
    @keyframes tkflash{0%{opacity:.55}100%{opacity:0}}
    #tk .sweep{position:absolute;top:0;bottom:0;width:30%;left:-40%;z-index:4;background:linear-gradient(90deg,transparent,#ff303855,#fff6,#ff303855,transparent);transform:skewX(-20deg)}
    #tk .sweep.go{animation:tksweep .8s cubic-bezier(.65,0,.35,1)}
    @keyframes tksweep{to{left:120%}}
    #tk .sparks i{position:absolute;bottom:-20px;width:4px;height:4px;border-radius:50%;background:#ff5a2a;box-shadow:0 0 10px #ff3038,0 0 22px #ff7a1f;animation:tkspark linear infinite}
    @keyframes tkspark{to{transform:translateY(-115vh) translateX(var(--dx));opacity:0}}
    #tk .logo{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:34px;z-index:4;opacity:0;transition:opacity .4s;background:radial-gradient(ellipse at center,#3a0d10 0%,#0a0606 55%,#000 100%)}
    #tk .logo.on{opacity:1}
    #tk .logo img{width:760px;filter:drop-shadow(0 0 60px #ff303890);transform:scale(1.6) rotate(-6deg);opacity:0;transition:transform 1.4s cubic-bezier(.16,1,.3,1),opacity .5s}
    #tk .logo.on img{transform:scale(1) rotate(-3deg);opacity:1}
    #tk .logo .sub{color:#fff;font:800 italic 58px 'Barlow Condensed';letter-spacing:14px;text-transform:uppercase;opacity:0;transform:translateY(20px);transition:all .8s .7s}
    #tk .logo .sub b{color:#ff3038}
    #tk .logo .url{color:#bdb3b3;font:700 34px Inter,sans-serif;letter-spacing:4px;opacity:0;transition:opacity .8s 1.3s}
    #tk .logo.on .sub,#tk .logo.on .url{opacity:1;transform:none}
    #tk .lower{position:absolute;left:90px;bottom:110px;z-index:4;color:#fff;font:900 italic 92px/0.9 'Barlow Condensed';text-transform:uppercase;letter-spacing:2px;text-shadow:0 6px 40px #000;opacity:0;transform:translateX(-60px);transition:all .6s cubic-bezier(.16,1,.3,1)}
    #tk .lower.on{opacity:1;transform:none}
    #tk .lower em{font-style:italic;color:#ff3038;display:block}
    #tk .lower::before{content:"";position:absolute;left:-28px;top:6px;bottom:6px;width:8px;background:#ff3038}
    #tk.fast .card .l{animation:tkslam .2s cubic-bezier(.2,1.4,.4,1) forwards;letter-spacing:2px;filter:blur(6px);transform:scale(1.9)}
    #tk.fast .card .l:nth-child(2){animation-delay:.06s}#tk.fast .card .l:nth-child(3){animation-delay:.12s}
    @keyframes tkslam{to{opacity:1;filter:blur(0);transform:scale(1)}}
    #tk.fast .card{transition:none}
    #tk.fast .logo{transition:none}
    #tk.fast .logo img{transition:transform .28s cubic-bezier(.2,1.4,.4,1),opacity .12s}
    #tk.fast .logo .sub{transition:all .25s .2s}
    #tk.fast .logo .url{transition:opacity .25s .35s}
    #tk .cur{position:absolute;left:0;top:0;width:34px;height:34px;z-index:7;opacity:0;transition:transform .9s cubic-bezier(.65,0,.35,1),opacity .3s;filter:drop-shadow(0 4px 10px #000c)}
    #tk .ripple{position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;border:3px solid #ff3038;z-index:7;animation:tkrip .6s ease-out forwards}
    @keyframes tkrip{to{transform:scale(4);opacity:0}}
  `;
  document.head.appendChild(css);
  const tk = document.createElement('div');
  tk.id = 'tk';
  tk.setAttribute('popover', 'manual');
  tk.innerHTML = `<div class="vig"></div><div class="grain"></div><div class="sparks"></div>
    <div class="card"><div class="txt"></div></div><div class="logo"></div><div class="lower"></div>
    <div class="sweep"></div><div class="flash"></div><div class="bar t"></div><div class="bar b"></div>
    <svg class="cur" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6L9.6 20z" fill="#fff" stroke="#ff3038" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  document.body.appendChild(tk);
  const $ = (s) => tk.querySelector(s);
  const sparks = $('.sparks');
  for (let i = 0; i < 46; i++) {
    const s = document.createElement('i');
    s.style.left = `${Math.random() * 100}%`;
    s.style.setProperty('--dx', `${(Math.random() - 0.5) * 200}px`);
    s.style.animationDuration = `${4 + Math.random() * 5}s`;
    s.style.animationDelay = `${-Math.random() * 8}s`;
    s.style.opacity = `${0.4 + Math.random() * 0.6}`;
    sparks.appendChild(s);
  }
  sparks.style.display = 'none';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const events = []; // [label, ms since T.t0] for the sound design
  const mark = (label) => events.push([label, Math.round(performance.now() - (window.T?.t0 ?? 0)), Date.now() / 1000]);
  const top = () => {
    try { tk.hidePopover(); } catch {}
    tk.showPopover();
  };
  let cx = W / 2, cy = H / 2, cs = 1;
  const camTargets = () => [document.documentElement, ...document.querySelectorAll('dialog[open]')];
  const applyCam = (ms, ease) => {
    for (const el of camTargets()) {
      // Dialogs: pin them where they opened (so they don't re-centre when their content grows), and always use that
      // un-zoomed position as the origin. Reading the live rect after a zoom would aim the next shot off target.
      if (el !== document.documentElement && !el.dataset.tkLeft) {
        const b = el.getBoundingClientRect();
        el.dataset.tkLeft = String(b.left);
        el.dataset.tkTop = String(b.top);
        el.style.setProperty('position', 'fixed', 'important');
        el.style.setProperty('inset', 'auto', 'important');
        el.style.setProperty('margin', '0', 'important');
        el.style.setProperty('left', `${b.left}px`, 'important');
        el.style.setProperty('top', `${b.top}px`, 'important');
      }
      const r = el === document.documentElement ? { left: 0, top: 0 } : { left: Number(el.dataset.tkLeft), top: Number(el.dataset.tkTop) };
      const tx = W / 2 - cs * cx, ty = H / 2 - cs * cy;
      const isRoot = el === document.documentElement;
      // Root: origin at the page's top-left. Dialog: origin at the viewport's top-left (so both move as one shot).
      el.style.setProperty('transform-origin', isRoot ? '0 0' : `${-r.left}px ${-r.top}px`, 'important');
      el.style.setProperty('transition', `transform ${ms}ms ${ease}`, 'important');
      el.style.setProperty('transform', `translate(${tx}px,${ty}px) scale(${cs})`, 'important');
      if (!isRoot) el.style.setProperty('animation', 'none', 'important');
    }
  };
  window.T = {
    t0: performance.now(),
    events,
    sleep,
    top,
    mark,
    bars(on) { top(); tk.querySelectorAll('.bar').forEach((b) => (b.style.height = on ? '62px' : '0')); },
    sparks(on) { sparks.style.display = on ? '' : 'none'; },
    async card(lines, ms = 1600, opts = {}) {
      top();
      mark('card');
      const c = $('.card'), t = $('.txt');
      t.innerHTML = lines.map(([txt, cls = '']) => `<span class="l ${cls}">${txt}</span>`).join('');
      c.classList.remove('out');
      c.classList.add('on');
      if (opts.sparks) this.sparks(true);
      // Flash once the card is fully black, so it reads as a light hit on the text, not a washed-out page.
      await sleep(260);
      if (opts.flash !== false) this.flash(true);
      await sleep(Math.max(0, ms - 260));
      if (opts.keep) return;
      c.classList.add('out');
      await sleep(300);
      c.classList.remove('on', 'out');
      this.sparks(false);
      await sleep(250);
    },
    async uncard() {
      const c = $('.card');
      c.classList.add('out');
      await sleep(300);
      c.classList.remove('on', 'out');
      this.sparks(false);
      await sleep(250);
    },
    flash(red = false) { const f = $('.flash'); f.classList.remove('go'); f.classList.toggle('red', red); void f.offsetWidth; f.classList.add('go'); },
    sweep() { top(); mark('sweep'); const s = $('.sweep'); s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); },
    async logo(src, sub, url, ms) {
      top();
      mark('logo');
      const l = $('.logo');
      l.innerHTML = `<img src="${src}"><div class="sub">${sub}</div>${url ? `<div class="url">${url}</div>` : ''}`;
      await sleep(60);
      this.sparks(true);
      l.classList.add('on');
      this.flash();
      await sleep(ms);
    },
    async unlogo() { $('.logo').classList.remove('on'); this.sparks(false); await sleep(450); },
    lower(html) { top(); const l = $('.lower'); if (!html) { l.classList.remove('on'); return; } mark('lower'); l.innerHTML = html; l.classList.add('on'); },
    /** Camera: put viewport point (x, y) of the un-zoomed page at the screen centre, at zoom s. */
    cam(s, x = W / 2, y = H / 2, ms = 1200, ease = 'cubic-bezier(.65,0,.35,1)') {
      cs = s; cx = x; cy = y;
      // Keep the frame filled: clamp so no empty edge shows.
      const minX = W / (2 * s), maxX = W - W / (2 * s);
      cx = Math.min(Math.max(cx, minX), maxX);
      const docH = Math.max(H, document.documentElement.scrollHeight);
      const minY = H / (2 * s), maxY = docH - H / (2 * s);
      cy = Math.min(Math.max(cy, minY), maxY);
      applyCam(ms, ease);
      return sleep(ms);
    },
    /** Point of an element's centre in un-zoomed page coordinates. */
    at(sel, dy = 0) {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      // Undo the current camera to get page coordinates.
      const tx = W / 2 - cs * cx, ty = H / 2 - cs * cy;
      return { x: (r.left + r.width / 2 - tx) / cs, y: (r.top + r.height / 2 - ty) / cs + dy, w: r.width / cs, h: r.height / cs };
    },
    camReset() { cs = 1; cx = W / 2; cy = H / 2; for (const el of camTargets()) { el.style.removeProperty('transform'); el.style.removeProperty('transition'); } },
    async cursorTo(sel, ms = 900) {
      top();
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      const c = $('.cur');
      const r = el.getBoundingClientRect();
      c.style.transition = `transform ${ms}ms cubic-bezier(.65,0,.35,1),opacity .3s`;
      c.style.opacity = '1';
      c.style.transform = `translate(${r.left + r.width / 2 - 4}px,${r.top + r.height / 2 - 2}px)`;
      await sleep(ms);
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    ripple(x, y) { mark('click'); const d = document.createElement('div'); d.className = 'ripple'; d.style.left = `${x}px`; d.style.top = `${y}px`; tk.appendChild(d); setTimeout(() => d.remove(), 700); },
    hideCursor() { $('.cur').style.opacity = '0'; },
  };
  top();
})();
