// Workspaces Lite Fast — workspace icons.
// Original line icons on a 24×24 grid, drawn with a thin round stroke (1.6 in the UI).
// Used by the popup (inline SVG) and by the background (toolbar icon via Path2D).
// "." entries are dots (drawn as filled circles).

globalThis.WS_ICONS = {
  film:     ['M4 10h16v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z', 'M4.2 10 3.6 6.6 18.9 4l.6 3.4z', 'M8.2 5.9l1.9 3.2', 'M12.9 5.1l1.9 3.2'],
  camera:   ['M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20V19H4z', 'M12 16.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  cube:     ['M12 3.5l8 4.5v8L12 20.5 4 16V8z', 'M4 8l8 4.5L20 8', 'M12 12.5v8'],
  layers:   ['M12 4l8.5 4.3L12 12.6 3.5 8.3z', 'M3.5 12.3l8.5 4.3 8.5-4.3', 'M3.5 16.2l8.5 4.3 8.5-4.3'],
  play:     ['M4 6h16v12H4z', 'M10.2 9.3v5.4l4.6-2.7z'],
  image:    ['M4 5.5h16v13H4z', 'M4 15.5l4.8-4.3 4 3.6 2.7-2.3 4.5 3.8', '.15.5 9.5'],
  palette:  ['M12 3.5a8.5 8.5 0 1 0 0 17c1.1 0 1.7-.7 1.7-1.6 0-1.1-.9-1.5-.9-2.5 0-.9.7-1.5 1.6-1.5H17a3.5 3.5 0 0 0 3.5-3.5C20.5 7.1 16.7 3.5 12 3.5z', '.8 11', '.11 7.6', '.15.5 8.6'],
  code:     ['M8.5 8l-4 4 4 4', 'M15.5 8l4 4-4 4', 'M13.5 5.5l-3 13'],
  terminal: ['M3.5 5.5h17v13h-17z', 'M7 9.7l3 2.5-3 2.5', 'M12.5 15H17'],
  folder:   ['M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z'],
  briefcase:['M3.5 8h17v11h-17z', 'M9 8V5.5h6V8', 'M3.5 13h17'],
  mail:     ['M3.5 6h17v12h-17z', 'M3.5 7l8.5 6.5L20.5 7'],
  chat:     ['M4 5.5h16v10.5H10.5L6 19.5V16H4z', 'M8 10.5h8'],
  book:     ['M5 5a1.5 1.5 0 0 1 1.5-1.5H19v14H6.5A1.5 1.5 0 0 0 5 19z', 'M5 19a1.5 1.5 0 0 0 1.5 1.5H19v-3'],
  globe:    ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M3.5 12h17', 'M12 3.5c2.4 2.4 3.4 5.2 3.4 8.5s-1 6.1-3.4 8.5c-2.4-2.4-3.4-5.2-3.4-8.5s1-6.1 3.4-8.5z'],
  home:     ['M4 11.2L12 4.5l8 6.7', 'M6 9.6v9.9h12V9.6', 'M10 19.5v-5h4v5'],
  cart:     ['M3 4.5h2.4l2.2 10.5h10.6l2.1-7.5H6.4', '.9.5 19.3', '.16.5 19.3'],
  gamepad:  ['M7.5 8h9a4.5 4.5 0 0 1 4.5 4.5v1a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.3A3 3 0 0 1 3 13.5v-1A4.5 4.5 0 0 1 7.5 8z', 'M7.8 10v3.4', 'M6.1 11.7h3.4', '.15.7 11', '.17.6 12.6'],
  ball:     ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 8.6l3.1 2.3-1.2 3.6h-3.8l-1.2-3.6z', 'M12 8.6V3.6', 'M15.1 10.9l4.7-1.5', 'M13.9 14.5l2.9 4', 'M10.1 14.5l-2.9 4', 'M8.9 10.9 4.2 9.4'],
  music:    ['M9 17.5V6l10-2.2v11.4', 'M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', 'M19 15.2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'],
  coffee:   ['M5 9h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5z', 'M16 10.5h1.3a2.5 2.5 0 0 1 0 5H16', 'M8.5 3.5V6', 'M12 3.5V6'],
  heart:    ['M12 19.5s-8-4.7-8-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3c0 5.5-8 10.2-8 10.2z'],
  star:     ['M12 3.8l2.5 5.2 5.6.8-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.8z'],
  bolt:     ['M13.2 3.5L5.5 13.5h6l-.8 7 7.8-10.2h-6z'],
  wrench:   ['M14.8 4a4.5 4.5 0 0 0-4.2 6L4.7 15.9a1.9 1.9 0 0 0 2.7 2.7l5.9-5.9a4.5 4.5 0 0 0 6-4.2l-2.6 2.6-2.8-.4-.4-2.8z'],
  pin:      ['M12 20.5s6.5-5.8 6.5-11a6.5 6.5 0 0 0-13 0c0 5.2 6.5 11 6.5 11z', 'M12 11.7a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'],
  flask:    ['M9.5 3.5h5', 'M10.3 3.5v5.3L5.1 17.6A2 2 0 0 0 6.8 20.5h10.4a2 2 0 0 0 1.7-2.9l-5.2-8.8V3.5', 'M7.4 14.5h9.2'],
  plane:    ['M10.6 13.4 4 11.2l1.5-1.5 7.2.9 4.1-4.1a1.9 1.9 0 0 1 2.7 2.7l-4.1 4.1.9 7.2-1.5 1.5-2.2-6.6-3.1 3.1.3 2.2-1.1 1.1-1.5-2.9-2.9-1.5 1.1-1.1 2.2.3z'],
};

globalThis.WS_ICON_ORDER = Object.keys(globalThis.WS_ICONS);

// Inline SVG markup (popup). Only fixed, trusted path strings from the table above.
globalThis.wsIconSvg = function (name, size = 16, color = 'currentColor', stroke = 1.6) {
  const parts = globalThis.WS_ICONS[name] || globalThis.WS_ICONS.folder;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', color);
  svg.setAttribute('stroke-width', String(stroke)); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  for (const d of parts) {
    if (d[0] === '.') {
      const [x, y] = d.slice(1).split(' ').map(Number);
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', '1.3');
      c.setAttribute('fill', color); c.setAttribute('stroke', 'none');
      svg.append(c);
    } else {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
  }
  return svg;
};

// Draws an icon on a canvas 2D context, fitting the 24×24 grid into a box.
globalThis.wsIconDraw = function (g, name, x, y, box, color, lineWidth = 2) {
  const parts = globalThis.WS_ICONS[name] || globalThis.WS_ICONS.folder;
  const k = box / 24;
  g.save();
  g.translate(x, y); g.scale(k, k);
  g.strokeStyle = color; g.fillStyle = color;
  g.lineWidth = lineWidth; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const d of parts) {
    if (d[0] === '.') {
      const [cx, cy] = d.slice(1).split(' ').map(Number);
      g.beginPath(); g.arc(cx, cy, 1.4, 0, Math.PI * 2); g.fill();
    } else {
      g.stroke(new Path2D(d));
    }
  }
  g.restore();
};
