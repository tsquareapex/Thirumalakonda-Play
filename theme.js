/* Look and feel: interior / veneer themed icons, artwork and stickers (all drawn as SVG, no image files needed).
   Colours live in style.css. Loaded before app.js. */

/* ---------- icons: 24 x 24 line icons, they take the colour of the text around them ---------- */
const ICONS = {
  dash: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  sdash: '<path d="M3 21V10l6 4v-4l6 4V5h3v16Z"/><path d="M7 18h2M12 18h2"/>',
  customers: '<path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3"/><path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3Z"/><path d="M5 18v2M19 18v2"/>',
  vendors: '<path d="M2 6h11v10H2Z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6"/>',
  sbill: '<path d="M12 3 4 7v10l8 4 8-4V7Z"/><path d="m4 7 8 4 8-4M12 11v10"/>',
  bills: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  returns: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  dues: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 21h4"/>',
  route: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
  staff: '<path d="M3 17h18"/><path d="M5 17a7 7 0 0 1 14 0"/><path d="M10 10V6h4v4"/>',
  reports: '<path d="M4 20V11M10 20V4M16 20v-7"/><path d="M2 20h20"/>',
  admin: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 21h4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chat: '<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9.5h8M8 12.5h5"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7Z"/>',
  download: '<path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M5 20h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2.5l2.2 11h10l2-8H7"/>',
  coins: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4Z"/><path d="M4 7V6a2 2 0 0 1 2-2h10"/><circle cx="16" cy="13.5" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 4.5 5"/>',
  truck: '<path d="M2 6h11v10H2Z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  swatch: '<rect x="4" y="3" width="7" height="18" rx="1.5"/><path d="m11 7 5.5-2.2 3 7.8L14 18"/>',
  board: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M6 10c3-1 5 1 8 0s4 0 4 0M6 14c3-1 5 1 8 0"/>',
  hinge: '<rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/><path d="M10 8h4M10 16h4"/>',
  wardrobe: '<rect x="4" y="3" width="16" height="17" rx="1"/><path d="M12 3v17M9.5 11v2M14.5 11v2M6 20v2M18 20v2"/>'
};
const ic = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* ---------- wood grain made on the fly (used for the material tiles and the page background) ---------- */
const grain = (base, [r, g, b], fx = 0.004, fy = 0.11, seed = 3, w = 360, h = 240) => "url('data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><filter id='g' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='${fx} ${fy}' numOctaves='4' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 1.7 -0.6'/></filter><rect width='100%' height='100%' fill='${base}'/><rect width='100%' height='100%' filter='url(#g)' opacity='.8'/></svg>`).replace(/'/g, '%27') + "')";

/* ---------- premium seal (sticker) ---------- */
function sealArt(top = 'PREMIUM', bottom = 'QUALITY') {
  const pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, r = i % 2 ? 44 : 49; pts.push((50 + r * Math.cos(a)).toFixed(1) + ',' + (50 + r * Math.sin(a)).toFixed(1)); }
  return `<svg class="seal" viewBox="0 0 100 100" role="img" aria-label="${top} ${bottom}"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0c2"/><stop offset=".45" stop-color="#f2a33a"/><stop offset="1" stop-color="#b86a0a"/></linearGradient></defs>
  <polygon points="${pts.join(' ')}" fill="url(#sg)"/><circle cx="50" cy="50" r="38" fill="none" stroke="#5a3200" stroke-opacity=".55" stroke-width="1.4"/><circle cx="50" cy="50" r="34" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".8"/>
  <path d="M50 24l3.2 6.6 7.2 1-5.2 5 1.3 7.2L50 40.4l-6.5 3.4 1.3-7.2-5.2-5 7.2-1Z" fill="#5a3200" transform="translate(0 -1) scale(1 1)"/>
  <text x="50" y="58" text-anchor="middle" font-family="Poppins,Segoe UI,sans-serif" font-weight="800" font-size="11" fill="#3b2000" letter-spacing=".6">${top}</text>
  <text x="50" y="70" text-anchor="middle" font-family="Poppins,Segoe UI,sans-serif" font-weight="700" font-size="8.5" fill="#3b2000" letter-spacing="1.4">${bottom}</text></svg>`;
}

/* ---------- hero artwork: slatted wood wall, pendant lamps, cabinets with brass handles, a stack of veneer sheets ---------- */
function heroArt() {
  let slats = '', seams = '', sheets = '';
  for (let x = 400, n = 0; x < 780; x += 20, n++) slats += `<rect x="${x}" y="0" width="16" height="262" fill="url(#hs)" opacity="${n % 3 === 0 ? .8 : n % 3 === 1 ? 1 : .9}"/><rect x="${x + 2}" y="0" width="1.4" height="262" fill="#fff" opacity=".12"/>`;
  for (let x = 470; x < 780; x += 78) seams += `<rect x="${x}" y="186" width="2" height="76" fill="#1a0e06" opacity=".55"/><rect x="${x + 56}" y="198" width="4" height="26" rx="1.5" fill="url(#hb)"/>`;
  const tones = ['#e8cf9f', '#c99a5d', '#e2c48d', '#a8774a', '#ddb97c', '#b98a55', '#ecd5a8', '#9b6a3e'];
  tones.forEach((c, i) => { const y = 252 - i * 7, dx = [0, 3, -2, 4, -3, 2, -1, 3][i]; sheets += `<rect x="${378 + dx}" y="${y}" width="104" height="6.5" rx="1" fill="${c}"/><rect x="${378 + dx}" y="${y}" width="104" height="1.4" fill="#fff" opacity=".35"/>`; });
  const lamp = (x, len) => `<line x1="${x}" y1="0" x2="${x}" y2="${len}" stroke="#0b1424" stroke-width="2"/><circle cx="${x}" cy="${len + 40}" r="62" fill="url(#hg)"/><path d="M${x - 28} ${len + 34} Q${x} ${len - 14} ${x + 28} ${len + 34}Z" fill="#101c33" stroke="#f2a33a" stroke-width="1.4"/><ellipse cx="${x}" cy="${len + 35}" rx="28" ry="4" fill="#f2a33a"/><circle cx="${x}" cy="${len + 40}" r="6.5" fill="#ffe6a8"/>`;
  return `<svg class="art" viewBox="0 0 780 262" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs>
  <linearGradient id="hs" x1="0" x2="1"><stop offset="0" stop-color="#5e3b20"/><stop offset=".5" stop-color="#9a6538"/><stop offset="1" stop-color="#6b4325"/></linearGradient>
  <linearGradient id="hb" x1="0" x2="1"><stop offset="0" stop-color="#fff0c2"/><stop offset=".5" stop-color="#e0a23a"/><stop offset="1" stop-color="#8a5208"/></linearGradient>
  <linearGradient id="hc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d4326"/><stop offset="1" stop-color="#3f2515"/></linearGradient>
  <radialGradient id="hg"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".75"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient></defs>
  <linearGradient id="hf" x1="0" x2="1"><stop offset="0" stop-color="#13264a"/><stop offset="1" stop-color="#13264a" stop-opacity="0"/></linearGradient>
  <rect x="380" width="400" height="262" fill="#3a2414"/>${slats}<rect x="380" width="150" height="262" fill="url(#hf)"/>
  ${lamp(500, 56)}${lamp(590, 104)}${lamp(690, 72)}
  <rect x="440" y="176" width="340" height="86" fill="url(#hc)"/><rect x="440" y="170" width="340" height="8" fill="#efe4d0"/><rect x="440" y="178" width="340" height="3" fill="#000" opacity=".25"/>${seams}
  ${sheets}</svg>`;
}

/* ---------- small artwork for the side bar: armchair, floor lamp and a potted plant in gold line art ---------- */
const promoArt = () => `<svg viewBox="0 0 220 84" fill="none" stroke="#f2a33a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M100 30v8a9 9 0 0 1-9 9H46a9 9 0 0 1-9-9V30a9 9 0 0 1 9-9h45a9 9 0 0 1 9 9Z" transform="translate(6 4)"/><rect x="40" y="38" width="62" height="22" rx="7"/><rect x="28" y="38" width="16" height="30" rx="7"/><rect x="98" y="38" width="16" height="30" rx="7"/><path d="M40 68v10M102 68v10"/>
  <path d="M150 78V30M150 30c-14 0-20-6-22-12h44c-2 6-8 12-22 12Z"/><path d="M142 78h16"/><circle cx="150" cy="30" r="1.6" fill="#f2a33a"/>
  <path d="M190 78c-6 0-9-4-9-9h18c0 5-3 9-9 9Z"/><path d="M190 69c0-8-6-12-12-14M190 69c0-9 4-15 11-18M190 69c1-6 8-9 13-9"/></svg>`;

/* ---------- material "stickers": a swatch of each material the shop sells ---------- */
const MATERIALS = [
  ['Plywood Sheets', 'board', '#d9ae72', [.45, .28, .1], .004, .11, 3],
  ['Veneer & Laminates', 'swatch', '#8a5a36', [.2, .09, .03], .003, .16, 8],
  ['MDF Boards', 'dash', '#cfae84', [.55, .4, .22], .02, .02, 5],
  ['Kitchen Fittings', 'hinge', '#4a5a78', [.1, .14, .25], .002, .5, 2],
  ['Wardrobe Accessories', 'wardrobe', '#4a2c1a', [.1, .05, .02], .004, .09, 11],
  ['Decorative Sheets', 'sbill', '#e8d2a6', [.6, .42, .2], .005, .07, 6]
];
const materialsStrip = () => `<div class="materials" aria-label="Materials we supply">${MATERIALS.map(([n, i, base, ink, fx, fy, seed]) => `<div class="mat" style="background-image:${grain(base, ink, fx, fy, seed)}">${ic(i)}<span>${n}</span></div>`).join('')}</div>`;

/* ---------- dashboard banner ---------- */
const heroBanner = (title, sub, button, go, compact) => `<section class="herob ${compact ? 'compact' : ''}">${heroArt()}<div class="herotxt"><h2>${title}</h2><p>${sub}</p>${button ? `<button class="cta" data-act="go" data-v="${go}">${button} ${ic('arrow')}</button>` : ''}</div><div class="sticker">${sealArt()}</div></section>`;

/* the page background: a faint wood grain over cream */
document.documentElement.style.setProperty('--veneer', grain('#f6f1e8', [.5, .33, .14], .003, .13, 4, 700, 500));
