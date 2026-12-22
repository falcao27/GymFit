// Ilustrações que mostram onde medir (SVG próprio, usa as cores do tema).
// Um único corpo (200 × 440), de frente ou de costas; cada medida só muda o recorte e a marca.
// O lado direito da pessoa fica à esquerda na vista de frente e à direita na vista de costas.
const TORSO = 'M99 60H110C111 71 115 75 125 78C139 81 147 88 147 101C146 112 138 118 135 127C135 146 129 160 127 176C126 190 133 204 135 220C137 236 137 252 134 270C131 295 126 308 125 322C129 338 128 354 124 374C121 390 118 402 118 414C124 422 131 427 128 433H108C105 426 107 419 107 412C106 395 107 380 107 366C105 350 107 336 107 322C107 300 103 265 101.500 236L99 233Z';
const ARM = 'M130 82C146 82 152 92 153 106C155 125 158 140 159 156C164 172 167 190 167 212C172 220 173 233 169 243C166 249 160 247 159 239C157 229 158 220 159 213C155 195 150 178 147 162C143 145 139 130 134 114Z';
const SHORTS = 'M99 203L132 206C136 220 137 238 136 254L103 258L101.500 236L99 233Z';
const FLEXED = 'M62 97L20 106L33 60'; // braço direito dobrado (vista de frente)
const mirror = (s) => `<g transform="matrix(-1 0 0 1 200 0)">${s}</g>`;

function figure(back, flexed) {
  const parts = `<path d="${TORSO}"/>${mirror(`<path d="${TORSO}"/>`)}<path d="${ARM}"/>${flexed ? '' : mirror(`<path d="${ARM}"/>`)}
    <path d="M90 46H110V66H90Z"/><ellipse cx="100" cy="33" rx="17" ry="22"/>`;
  const bent = (w) => (flexed ? `<path d="${FLEXED}" fill="none" stroke-width="${19 + w}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="34" cy="50" r="${9 + w / 2}" stroke="none"/>` : '');
  const inner = back
    ? '<path d="M100 78V196M116 98C126 102 128 114 119 128M84 98C74 102 72 114 81 128M93 316Q86 320 80 316M107 316Q114 320 120 316"/>'
    : '<path d="M104 80Q114 77 125 82M96 80Q86 77 75 82M100 98V120M100 122Q116 128 130 116M100 122Q84 128 70 116M110 318Q116 324 121 318M90 318Q84 324 79 318"/><ellipse cx="100" cy="182" rx="1.600" ry="2.600"/>';
  // Contorno por baixo e preenchimento por cima: as partes se juntam sem linha no meio.
  return `<g class="g-line"><g stroke-width="3">${parts}</g>${flexed ? `<g style="fill:var(--g-line)">${bent(3)}</g>` : ''}</g>
    <g class="g-skin" stroke="none">${parts}</g>${flexed ? `<g style="fill:var(--g-skin);stroke:var(--g-skin)">${bent(0)}</g>` : ''}
    <g class="g-shorts"><path d="${SHORTS}"/>${mirror(`<path d="${SHORTS}"/>`)}</g><g class="g-inner">${inner}</g>`;
}

const arrow = (x, y, deg, len = 13) => `<g transform="translate(${x} ${y}) rotate(${deg})"><path d="M${-len} 0H-2M-6 -3.500L-1.500 0L-6 3.500"/></g>`;
// Dobra: faixa no sentido da prega + setas de onde o adipômetro pinça. angle: 0 = prega vertical.
const fold = (x, y, angle) => `<g class="g-mark" transform="translate(${x} ${y}) rotate(${angle})"><ellipse rx="3" ry="9"/>${arrow(-4, 0, 0)}${arrow(4, 0, 180)}</g>`;
// Fita métrica dando a volta no corpo.
const tape = (x1, x2, y, sag = 4) => { const d = `M${x1} ${y}Q${(x1 + x2) / 2} ${y + sag * 2} ${x2} ${y}`; return `<path class="g-tape" d="${d}"/><path class="g-ticks" d="${d}"/>`; };
// Largura do osso: dois pontos e as hastes do paquímetro/adipômetro.
const width = (x, y, half, angle) => `<g class="g-mark" transform="translate(${x} ${y}) rotate(${angle})"><circle cx="${-half}" r="2.200"/><circle cx="${half}" r="2.200"/>${arrow(-half - 2, 0, 0, 11)}${arrow(half + 2, 0, 180, 11)}</g>`;

// recorte: [x, y, lado] (sempre quadrado)
const G = {
  'folds.triceps': { back: 1, box: [94, 72, 100], mark: fold(147, 124, -4) },
  'folds.biceps': { box: [6, 72, 100], mark: fold(53, 124, 4) },
  'folds.subscapular': { back: 1, box: [84, 76, 100], mark: fold(121, 134, -45) },
  'folds.suprailiac': { box: [38, 140, 100], mark: fold(80, 192, -70) },
  'folds.chest': { box: [38, 66, 100], mark: fold(72, 108, -45) },
  'folds.abdomen': { box: [44, 134, 100], mark: fold(79, 182, 0) },
  'folds.thigh': { box: [32, 226, 110], mark: fold(80, 284, 2) },
  'per.neck': { box: [50, 6, 100], mark: tape(89, 111, 62, 2) },
  'per.shoulder': { box: [35, 40, 130], mark: tape(46, 154, 100) },
  'per.armRelaxed': { box: [6, 72, 100], mark: tape(42, 63, 126, 2) },
  'per.armFlexed': { flexed: 1, box: [4, 36, 100], mark: '<g transform="rotate(78 41 101.500)">' + tape(30, 52, 100, 2) + '</g>' },
  'per.forearm': { box: [-4, 130, 100], mark: tape(35, 51, 176, 2) },
  'per.chestRelaxed': { box: [40, 56, 120], mark: tape(65, 135, 114) },
  'per.chestInhaled': { box: [40, 56, 120], mark: tape(65, 135, 114) + `<g class="g-mark">${arrow(82, 98, 225, 14)}${arrow(118, 98, -45, 14)}</g>` },
  'per.waist': { box: [40, 118, 120], mark: tape(73, 127, 170) },
  'per.abdomen': { box: [40, 122, 120], mark: tape(73, 127, 180) },
  'per.hip': { box: [40, 160, 120], mark: tape(64, 136, 222) },
  'per.thigh': { box: [28, 226, 110], mark: tape(67, 96, 276, 3) },
  'per.calf': { box: [30, 312, 110], mark: tape(72, 95, 350, 2) },
  'per.wrist': { box: [-6, 168, 90], mark: width(37, 212, 5, 4) },
  'per.elbow': { box: [-3, 110, 100], mark: width(47, 158, 6.5, 4) },
};

/** SVG da medida (ex.: 'folds.triceps', 'per.waist'). */
export function guideSvg(key, label) {
  const g = G[key];
  if (!g) return '';
  const [x, y, s] = g.box;
  return `<svg class="guide" viewBox="${x} ${y} ${s} ${s}" role="img" aria-label="Onde medir: ${label}">${figure(g.back, g.flexed)}${g.mark}</svg>`;
}

export const PER_HOW = {
  neck: 'Logo abaixo do pomo de adão, fita reta.',
  shoulder: 'Na parte mais larga dos ombros, braços soltos.',
  armRelaxed: 'No meio entre ombro e cotovelo, braço solto.',
  armFlexed: 'Braço dobrado e contraído, no ponto mais largo.',
  forearm: 'No ponto mais largo, abaixo do cotovelo.',
  chestRelaxed: 'Na linha dos mamilos, após soltar o ar.',
  chestInhaled: 'Na mesma linha, com o peito cheio de ar.',
  waist: 'Na parte mais fina, entre a costela e o quadril.',
  abdomen: 'Na altura do umbigo, sem encolher a barriga.',
  hip: 'Na parte mais larga dos glúteos, pés juntos.',
  thigh: 'No meio da coxa, com o peso nas duas pernas.',
  calf: 'No ponto mais largo da panturrilha.',
  wrist: 'Largura entre os dois ossos do punho.',
  elbow: 'Dobre o cotovelo e meça a largura entre os dois ossos.',
};
