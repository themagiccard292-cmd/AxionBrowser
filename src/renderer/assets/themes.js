/* AX Browser — shared theme engine. Loaded by the shell and every ax:// page. */
(function (g) {
  'use strict';
  const T = (name, dark, v) => ({ name, dark, vars: {
    '--bg': v[0], '--bg2': v[1], '--surface': v[2], '--surface2': v[3], '--text': v[4], '--muted': v[5],
    '--faint': v[6], '--border': v[7], '--accent': v[8], '--accent-ink': v[9], '--signal': v[10] } });

  //            bg       bg2      surface  surface2 text     muted    faint    border   accent   accent-ink signal
  const THEMES = {
    dusk:     T('Dusk',      true,  ['#1A1D31','#252945','#20243C','#2C3152','#E8EAF8','#A1A7CC','#6B719B','#343A5E','#7C8CFF','#0F1230','#FFB86B']),
    chalk:    T('Chalk',     false, ['#E6E9F2','#FFFFFF','#F4F6FB','#DADFEC','#191D33','#565D82','#8990AE','#C8CEE0','#3E4DE8','#FFFFFF','#D9730D']),
    graphite: T('Graphite',  true,  ['#1D1E21','#2B2D31','#25272B','#33363B','#E9E9EB','#A0A2A9','#6F727A','#3B3E44','#4CC2B0','#06201C','#F2B84B']),
    moss:     T('Moss',      true,  ['#17211C','#21302A','#1C2821','#283730','#E4EEE7','#94A99C','#62786B','#2F4237','#B7D96A','#1A2308','#FF9F6B']),
    rosewood: T('Rosewood',  true,  ['#271A20','#36242C','#2E1F26','#402C35','#F4E7EB','#B89AA5','#85646F','#4B343E','#FF8FA8','#3A0F1B','#FFD27A']),
    oled:     T('Midnight',  true,  ['#000000','#121217','#0A0A0E','#1A1A21','#EDEDF2','#9A9AA8','#62626F','#24242C','#7DD3FC','#04202E','#FDBA74'])
  };

  const FONTS = {
    geist: "'Geist Variable', 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
    system: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
    serif: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
    mono: "ui-monospace, 'Cascadia Code', Consolas, monospace"
  };

  function rgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function luminance(hex) {
    const c = rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function vars(a) {
    const t = THEMES[a.theme] || THEMES.dusk;
    const v = Object.assign({}, t.vars);
    if (a.accent && /^#[0-9a-f]{6}$/i.test(a.accent)) {
      v['--accent'] = a.accent;
      v['--accent-ink'] = luminance(a.accent) > 0.38 ? '#0C0E1A' : '#FFFFFF';
    }
    v['--accent-soft'] = 'color-mix(in srgb, ' + v['--accent'] + ' 18%, transparent)';
    v['--accent-line'] = 'color-mix(in srgb, ' + v['--accent'] + ' 45%, transparent)';
    v['--hover'] = 'color-mix(in srgb, ' + v['--text'] + ' 9%, transparent)';
    v['--active'] = 'color-mix(in srgb, ' + v['--text'] + ' 15%, transparent)';
    v['--danger'] = t.dark ? '#FF7A8A' : '#C62840';
    v['--ok'] = t.dark ? '#6EE7A8' : '#13803F';
    v['--shadow'] = t.dark ? '0 10px 30px rgba(0,0,0,.45)' : '0 10px 30px rgba(30,40,80,.18)';
    v['--r'] = (a.radius == null ? 10 : a.radius) + 'px';
    v['--r-sm'] = Math.max(2, Math.round((a.radius == null ? 10 : a.radius) * 0.6)) + 'px';
    v['--font'] = FONTS[a.font] || FONTS.geist;
    const compact = a.density === 'compact';
    v['--tab-h'] = compact ? '32px' : '38px';
    v['--bar-h'] = compact ? '38px' : '44px';
    v['--motion'] = a.animations === false ? '0ms' : '140ms';
    return { vars: v, dark: t.dark };
  }

  function apply(settings, root) {
    root = root || document.documentElement;
    const a = (settings && settings.appearance) || {};
    const r = vars(a);
    for (const k in r.vars) root.style.setProperty(k, r.vars[k]);
    root.dataset.scheme = r.dark ? 'dark' : 'light';
    root.style.colorScheme = r.dark ? 'dark' : 'light';
    root.dataset.density = a.density || 'comfortable';
    let el = document.getElementById('ax-custom-css');
    if (!el) { el = document.createElement('style'); el.id = 'ax-custom-css'; document.head.appendChild(el); }
    el.textContent = a.customCSS || '';
    return r;
  }

  g.AXTheme = { THEMES, FONTS, apply, vars, luminance };
})(typeof window !== 'undefined' ? window : globalThis);
