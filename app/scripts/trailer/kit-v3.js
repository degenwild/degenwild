// Trailer kit v3, injected into the live site by record-v3.mjs. Not part of the app.
// Clean, premium overlays: masked line reveals for title cards, a section tag (lower third), a logo screen, and a
// "camera" (eased zoom/pan via CSS transforms on <html> and on pinned open <dialog>s). Dialog backdrops go pure black
// so nothing of the lobby shows behind the game pop-ups.
(() => {
  if (window.T) return;
  const W = innerWidth, H = innerHeight;
  const EASE = 'cubic-bezier(.22,1,.36,1)'; // fast out, soft settle
  const css = document.createElement('style');
  css.textContent = `
    html,body{overflow:hidden!important;scrollbar-width:none}
    html.tk-black dialog::backdrop{background:radial-gradient(ellipse at 50% 50%,#2b0609 0%,#0b0203 45%,#000 75%)!important;backdrop-filter:none!important}
    .match-close,.match-kicker,.match-actions,.match-receipt,.jp-replay-proof,.jp-replay-players{visibility:hidden!important}
    dialog.match-dialog{box-shadow:0 0 120px #ff202b40,0 30px 90px #000!important}
    #tk{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none;overflow:hidden;font-family:'Barlow Condensed',Inter,sans-serif;color:#fff}
    #tk .scr{position:absolute;inset:0;background:#000;opacity:0;z-index:4;transition:opacity .25s}
    #tk .scr.on{opacity:1}
    #tk .scr::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 60% 55% at 50% 52%,#3b0a0e 0%,#140405 50%,#000 80%)}
    #tk .card{position:absolute;inset:0;display:grid;place-items:center;z-index:5}
    #tk .txt{text-align:center;font-weight:900;font-style:italic;text-transform:uppercase;line-height:.9;letter-spacing:1px}
    #tk .m{display:block;overflow:hidden;padding:0 30px 8px}
    #tk .m>span{display:block;transform:translateY(110%);transition:transform .7s ${EASE}}
    #tk .on .m>span{transform:none}
    #tk .out .m>span{transform:translateY(-110%);transition:transform .35s cubic-bezier(.6,0,.8,.3)}
    #tk .card .m{font-size:210px}
    #tk .r{color:#ff3038;text-shadow:0 0 50px #ff303870}
    #tk .g{color:#ffd166;text-shadow:0 0 50px #ffd16670}
    #tk .rule{width:220px;height:8px;background:#ff3038;margin:34px auto 0;transform:scaleX(0);transition:transform .6s .25s ${EASE};box-shadow:0 0 30px #ff3038}
    #tk .on .rule{transform:scaleX(1)}
    #tk .out .rule{transform:scaleX(0);transition:transform .25s}
    #tk .tag{position:absolute;left:110px;bottom:120px;z-index:5;padding-left:34px}
    [role="tooltip"]{opacity:0!important}
    html:not(.tk-black) .jp-replay-players{visibility:visible!important}
    html:not(.tk-black) .jp-replay-proof{display:none!important}
    #tk .tag.tr::after{content:"";position:absolute;inset:-60px -70px -60px -160px;z-index:-1;background:radial-gradient(closest-side,#000e 35%,#0000)}
    #tk .tag.tr{left:auto;right:110px;bottom:auto;top:160px;padding-left:0;padding-right:34px;text-align:right}
    #tk .tag.tr::before{left:auto;right:0}
    #tk .tag::before{content:"";position:absolute;left:0;top:8px;bottom:12px;width:10px;background:#ff3038;box-shadow:0 0 26px #ff3038;transform:scaleY(0);transform-origin:top;transition:transform .5s ${EASE}}
    #tk .tag.on::before{transform:none}
    #tk .tag.out::before{transform:scaleY(0);transition:transform .3s}
    #tk .tag .k{font:800 34px 'Barlow Condensed';letter-spacing:10px;color:#ff3038;padding:0 0 4px}
    #tk .tag .k>span{transition-delay:.08s}
    #tk .tag .b{font:900 italic 168px/0.86 'Barlow Condensed';text-transform:uppercase;letter-spacing:1px;text-shadow:0 8px 50px #000,0 0 2px #000}
    #tk .tag .b>span{transition-delay:.14s}
    #tk .tag .b .new{display:inline-block;margin-left:26px;padding:8px 18px 6px;vertical-align:top;transform:translateY(22px) rotate(-4deg);background:#ff3038;color:#fff;font:900 italic 52px/1 'Barlow Condensed';letter-spacing:4px;box-shadow:0 0 34px #ff3038aa;text-shadow:none}
    #tk .tag .s{font:700 40px 'Barlow Condensed';letter-spacing:7px;text-transform:uppercase;color:#e9dede;text-shadow:0 4px 24px #000}
    #tk .tag .s>span{transition-delay:.26s}
    #tk .logo{position:absolute;inset:0;z-index:5;display:grid;place-items:center;align-content:center;gap:26px}
    #tk .logo img{width:820px;filter:drop-shadow(0 0 70px #ff303888);opacity:0;transform:scale(1.14) rotate(-3deg);filter:blur(14px) drop-shadow(0 0 70px #ff303888);transition:transform .9s ${EASE},opacity .35s,filter .6s ${EASE}}
    #tk .logo.on img{opacity:1;transform:scale(1) rotate(-3deg);filter:blur(0) drop-shadow(0 0 70px #ff303888)}
    #tk .logo .m{font:800 italic 64px 'Barlow Condensed';letter-spacing:16px;text-transform:uppercase;text-align:center}
    #tk .logo .m.u{font:700 46px Inter,sans-serif;letter-spacing:5px;color:#d9cccc;text-transform:none}
    #tk .logo .m>span{transition-delay:.35s}
    #tk .logo .m.u>span{transition-delay:.55s}
    #tk .logo b{color:#ff3038}
    #tk .cur{position:absolute;left:0;top:0;width:46px;height:46px;z-index:7;opacity:0;filter:drop-shadow(0 6px 14px #000d);transition:opacity .25s}
    #tk .ripple{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:4px solid #ff3038;box-shadow:0 0 24px #ff3038;z-index:7;animation:tkrip .55s cubic-bezier(.2,.8,.3,1) forwards}
    @keyframes tkrip{to{transform:scale(4.5);opacity:0}}
    .tk-joined{background:#ff3038!important;color:#fff!important;border-color:#ff3038!important;box-shadow:0 0 30px #ff3038aa!important;transform:scale(1.06);transition:transform .25s cubic-bezier(.2,1.4,.4,1)}
    .tk-row{box-shadow:0 0 0 2px #ff3038,0 0 50px #ff303855!important;transition:box-shadow .3s}
    #tk .streak{position:absolute;left:-60%;top:0;bottom:0;width:40%;z-index:6;background:linear-gradient(90deg,transparent,#ff303826,#ffffff30,#ff303826,transparent);transform:skewX(-18deg);opacity:0}
    #tk .streak.go{animation:tkstreak .9s cubic-bezier(.5,0,.3,1)}
    @keyframes tkstreak{0%{left:-60%;opacity:1}100%{left:130%;opacity:1}}
    #tk .sparks{position:absolute;inset:0;z-index:4;opacity:0;transition:opacity .4s}
    #tk .sparks.on{opacity:1}
    #tk .sparks i{position:absolute;bottom:-20px;width:4px;height:4px;border-radius:50%;background:#ff5a2a;box-shadow:0 0 10px #ff3038,0 0 22px #ff7a1f;animation:tkspark linear infinite}
    @keyframes tkspark{to{transform:translateY(-115vh) translateX(var(--dx));opacity:0}}
  `;
  document.head.appendChild(css);
  if (!window.__TK_SITE_BACKDROP) document.documentElement.classList.add('tk-black');
  const tk = document.createElement('div');
  tk.id = 'tk';
  tk.setAttribute('popover', 'manual');
  tk.innerHTML = `<div class="scr"></div><div class="sparks"></div><div class="card"></div><div class="logo"></div><div class="tag"></div><div class="streak"></div>
    <svg class="cur" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6L9.6 20z" fill="#fff" stroke="#ff3038" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  document.body.appendChild(tk);
  const $ = (s) => tk.querySelector(s);
  const sparks = $('.sparks');
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('i');
    s.style.left = `${Math.random() * 100}%`;
    s.style.setProperty('--dx', `${(Math.random() - 0.5) * 200}px`);
    s.style.animationDuration = `${5 + Math.random() * 5}s`;
    s.style.animationDelay = `${-Math.random() * 9}s`;
    s.style.opacity = `${0.3 + Math.random() * 0.5}`;
    sparks.appendChild(s);
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const realNow = window.__realNow ?? Date.now;
  const events = [];
  const mark = (label) => events.push([label, realNow() / 1000]);
  const top = () => { try { tk.hidePopover(); } catch {} tk.showPopover(); };
  const lines = (arr) => arr.map(([t, c = '']) => `<span class="m ${c}"><span>${t}</span></span>`).join('');
  const reveal = async (el) => { el.classList.remove('on', 'out'); void el.offsetWidth; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); el.classList.add('on'); };
  // Clear the content after the out-move, or the lines would slide back down through the mask on their way to the start.
  const hide = async (el, ms = 380) => { el.classList.add('out'); await sleep(ms); el.innerHTML = ''; el.classList.remove('on', 'out'); };

  let cx = W / 2, cy = H / 2, cs = 1;
  const camTargets = () => [document.documentElement, ...document.querySelectorAll('dialog[open]')];
  const applyCam = (ms, ease) => {
    for (const el of camTargets()) {
      const isRoot = el === document.documentElement;
      // Pin dialogs where they opened, so the camera math stays in un-zoomed viewport coordinates.
      if (!isRoot && !el.dataset.tkLeft) {
        const b = el.getBoundingClientRect();
        el.dataset.tkLeft = String(b.left);
        el.dataset.tkTop = String(b.top);
        el.style.setProperty('position', 'fixed', 'important');
        el.style.setProperty('inset', 'auto', 'important');
        el.style.setProperty('margin', '0', 'important');
        // A CSS-zoomed dialog (sharp close-ups) multiplies its own left/top/translate by the zoom: divide it back out.
        const z = Number(el.style.zoom) || 1;
        el.style.setProperty('left', `${b.left / z}px`, 'important');
        el.style.setProperty('top', `${b.top / z}px`, 'important');
        el.style.setProperty('animation', 'none', 'important');
      }
      const r = isRoot ? { left: 0, top: 0 } : { left: Number(el.dataset.tkLeft), top: Number(el.dataset.tkTop) };
      const z = isRoot ? 1 : Number(el.style.zoom) || 1;
      const tx = (W / 2 - cs * cx) / z, ty = (H / 2 - cs * cy) / z;
      el.style.setProperty('transform-origin', isRoot ? '0 0' : `${-r.left / z}px ${-r.top / z}px`, 'important');
      el.style.setProperty('transition', `transform ${ms}ms ${ease}`, 'important');
      el.style.setProperty('transform', `translate(${tx}px,${ty}px) scale(${cs})`, 'important');
    }
  };

  window.T = {
    events, sleep, top, mark,
    async title(arr, opts = {}) {
      top();
      const s = $('.scr'), c = $('.card');
      s.classList.add('on');
      c.innerHTML = `<div class="txt">${lines(arr)}${opts.rule === false ? '' : '<div class="rule"></div>'}</div>`;
      const ms = c.querySelectorAll('.m>span');
      ms.forEach((m, i) => (m.style.transitionDelay = `${(opts.delays?.[i] ?? i * 0.16)}s`));
      await reveal(c);
    },
    async untitle(keepScreen = false) { await hide($('.card')); if (!keepScreen) $('.scr').classList.remove('on'); },
    async tag(kicker, big, sub, pos = '') {
      top();
      const t = $('.tag');
      t.className = `tag ${pos}`;
      t.innerHTML = `${kicker ? `<div class="m k"><span>${kicker}</span></div>` : ''}<div class="m b"><span>${big}</span></div>${sub ? `<div class="m s"><span>${sub}</span></div>` : ''}`;
      await reveal(t);
    },
    untag() { return hide($('.tag')); },
    async logo(src, sub, url) {
      top();
      $('.scr').classList.add('on');
      sparks.classList.add('on');
      const l = $('.logo');
      l.innerHTML = `<img src="${src}"><span class="m"><span>${sub}</span></span>${url ? `<span class="m u"><span>${url}</span></span>` : ''}`;
      await l.querySelector('img').decode().catch(() => {});
      await reveal(l);
      const st = $('.streak'); st.classList.remove('go'); void st.offsetWidth; st.classList.add('go');
    },
    async unlogo(keepScreen = false) { await hide($('.logo')); if (!keepScreen) { sparks.classList.remove('on'); $('.scr').classList.remove('on'); } },
    /** Camera: put un-zoomed viewport point (x, y) at the screen centre, at zoom s. */
    cam(s, x = W / 2, y = H / 2, ms = 700, ease = EASE) {
      cs = s; cx = x; cy = y;
      const minX = W / (2 * s), maxX = W - W / (2 * s);
      cx = Math.min(Math.max(cx, minX), maxX);
      // Root page: may pan below the fold (the page is taller than the viewport). Dialogs: stay inside the viewport.
      const docH = document.querySelector('dialog[open]') ? H : Math.max(H, document.documentElement.scrollHeight);
      const minY = H / (2 * s), maxY = docH - H / (2 * s);
      cy = Math.min(Math.max(cy, minY), maxY);
      applyCam(ms, ease);
      return sleep(ms);
    },
    /** Centre of an element in un-zoomed viewport coordinates. */
    at(sel) {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const tx = W / 2 - cs * cx, ty = H / 2 - cs * cy;
      return { x: (r.left + r.width / 2 - tx) / cs, y: (r.top + r.height / 2 - ty) / cs, w: r.width / cs, h: r.height / cs };
    },
    camTo(sel, s, dx = 0, dy = 0, ms = 700) { const p = this.at(sel); if (p) return this.cam(s, p.x + dx, p.y + dy, ms); },
    /** Fake cursor: glide (screen coordinates) to an element's centre; returns that point. */
    async cursorTo(sel, ms = 650, from) {
      top();
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      const c = $('.cur'), r = el.getBoundingClientRect();
      if (from) { c.style.transition = 'none'; c.style.transform = `translate(${from[0]}px,${from[1]}px)`; void c.offsetWidth; }
      c.style.transition = `transform ${ms}ms cubic-bezier(.45,0,.2,1),opacity .25s`;
      c.style.opacity = '1';
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      c.style.transform = `translate(${x - 6}px,${y - 4}px)`;
      await sleep(ms);
      return { x, y };
    },
    hideCursor() { $('.cur').style.opacity = '0'; },
    ripple(x, y) { const d = document.createElement('div'); d.className = 'ripple'; d.style.left = `${x}px`; d.style.top = `${y}px`; tk.appendChild(d); setTimeout(() => d.remove(), 700); },
    /** DOM-only "join": relabel the button and light up its row. Never clicks anything. */
    fakeJoin(btn) { btn.textContent = 'Joined ✓'; btn.classList.add('tk-joined'); btn.closest('.battle-row')?.classList.add('tk-row'); },
    camReset() { cs = 1; cx = W / 2; cy = H / 2; for (const el of camTargets()) { el.style.removeProperty('transform'); el.style.removeProperty('transition'); } },
  };
  top();
})();
