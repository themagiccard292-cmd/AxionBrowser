/* AX Browser — inline icon set (24px grid, stroke icons) */
(function (g) {
  const P = {
    back: 'M19 12H5M12 19l-7-7 7-7', forward: 'M5 12h14M12 5l7 7-7 7', reload: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
    close: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-2',
    shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z', download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    sparkle: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
    dots: 'M12 5h.01M12 12h.01M12 19h.01', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
    volume: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13', mute: 'M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6',
    pin: 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z', panel: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM15 4v16',
    copy: 'M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h10', send: 'm22 2-7 20-4-9-9-4zM22 2 11 13', stop: 'M7 7h10v10H7z',
    trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    sliders: 'M3 6h8M15 6h6M3 12h4M11 12h10M3 18h12M19 18h2M13 4v4M9 10v4M17 16v4',
    folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', chevron: 'm6 9 6 6 6-6',
    external: 'M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    reader: 'M2 5h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
    check: 'm5 12 5 5 10-10', bookmark: 'M6 3h12v18l-6-4-6 4z', history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 8v4l3 2',
    chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z', file: 'M6 3h8l5 5v13H6zM14 3v5h5', refresh: 'M4 4v6h6M20 20v-6h-6M20 9A8 8 0 0 0 6 6L4 10M4 15a8 8 0 0 0 14 3l2-4',
    moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', puzzle: 'M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4H4a2 2 0 1 1 0-4h2V6h4z',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', up: 'm18 15-6-6-6 6', warn: 'M12 3 2 20h20zM12 10v5M12 18h.01',
    printer: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z', zoom: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5M8 11h6M11 8v6',
    window: 'M3 5h18v14H3zM3 9h18', ghost: 'M5 21V11a7 7 0 0 1 14 0v10l-3-2-2 2-2-2-2 2-2-2zM9.5 11h.01M14.5 11h.01',
    keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10'
  };
  const FILLED = { dots: 1 };
  function icon(name, cls) {
    const d = P[name] || P.globe;
    return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"' + (FILLED[name] ? ' stroke-width="3"' : '') + '/></svg>';
  }
  g.AXIcons = { icon, names: Object.keys(P) };
})(window);
