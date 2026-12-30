import { symbols } from './symbols.js';
import { parseSpice } from './spice.js';

export function escapeXml(text) {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

const activeKinds = new Set(['V', 'I']);
const passiveColor = '#0d8950';
const activeColor = '#bc3038';

function drawPoint(point) {
    const { name, kind, value } = point;
    if (name === 'GND') return `<path d="M0 0v8m-14 0h28m-23 6H9m-13 6h8" stroke="${passiveColor}"/>`;
    const active = activeKinds.has(kind);
    const color = active ? activeColor : passiveColor;
    const backdrop = active ? '<ellipse rx="21" ry="21" fill="#ffeba6" stroke="none"/>' : '';
    const shape = `<g stroke="${color}" color="${color}" fill="none" data-name="${escapeXml(name)}"><g data-kind="${kind}" transform="rotate(${point.angle ?? 90})">${backdrop}${symbols[kind]}</g></g>`;
    const label = `<tspan x="30" y="-4" font-weight="600">${escapeXml(value)}</tspan>`;
    return `${shape}<text fill="#111" stroke="none" text-anchor="start">${label}</text>`;
}

function drawSpice({ layout }) {
    const paths = layout.wires.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
    const groups = layout.components.map(({ cx, cy, ...point }) =>
        `<g transform="translate(${cx} ${cy})">${drawPoint(point)}</g>`);
    const ground = layout.ground
        ? `<g transform="translate(${layout.ground.x} ${layout.ground.y})">${drawPoint({ name: 'GND' })}</g>`
        : '';
    const dots = layout.dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#235c8b" stroke="none"/>`).join('');
    const labels = layout.labels.map(({ text, x, y, anchor }) =>
        `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="#111" stroke="none" font-weight="600">${escapeXml(text)}</text>`).join('');
    return { width: layout.width, height: layout.height, body: `<path d="${paths}"/>${ground}${groups.join('')}${dots}${labels}` };
}

export function renderCircuit(source, options) {
    const diagram = parseSpice(source, options);
    const { width, height, body } = drawSpice(diagram);
    const title = diagram.title ? `<title>${escapeXml(diagram.title)}</title>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(source.trim())}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="max-width:100%;height:auto" fill="none" stroke="#235c8b" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" font-family="'Times New Roman','Noto Serif CJK SC','Songti SC',serif" font-size="16">${title}${body}</svg>`;
}
