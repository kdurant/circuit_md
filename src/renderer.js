import * as symbolLibrary from './symbols.js';
import { parseSpice } from './spice.js';

export function escapeXml(text) {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

// KiCad 默认经典配色：暗红符号、浅黄器件底色、绿色导线与节点、青色参数、黑色标号。
// 浏览器可能暂时保留尚未导出配色的旧版图符模块。
const { symbols, symbolColor = '#840000' } = symbolLibrary;
const fillColor = '#FFFFC2';
const wireColor = '#009600';
const fieldColor = '#006464';
const labelColor = '#0F0F0F';
const pageColor = '#F5F4EF';

function drawSubcircuit(point) {
    const { bodyWidth, bodyHeight, pins } = point;
    const halfWidth = bodyWidth / 2;
    const body = `<rect x="${-halfWidth}" y="${-bodyHeight / 2}" width="${bodyWidth}" height="${bodyHeight}" fill="${fillColor}"/>`;
    const pinNames = pins.map(({ name, x, y }) => {
        const left = x === -halfWidth, right = x === halfWidth;
        const top = y === -bodyHeight / 2;
        const anchor = left ? 'start' : right ? 'end' : 'middle';
        const textX = x + (left ? 9 : right ? -9 : 0), textY = y + (left || right ? 5 : top ? 18 : -10);
        return `<text x="${textX}" y="${textY}" text-anchor="${anchor}" fill="${symbolColor}" stroke="none">${escapeXml(name)}</text>`;
    }).join('');
    return body + pinNames;
}

function drawPoint(point) {
    const { name, kind, value } = point;
    if (name === 'GND') return `<path d="M0 0v8.67h8.67L0 17.33L-8.67 8.67H0" stroke="${symbolColor}"/>`;
    const backdrop = (kind === 'V' || kind === 'I')
        ? `<ellipse rx="17.33" ry="17.33" fill="${fillColor}" stroke="none"/>`
        : kind === 'E' ? `<path d="M0 -17.33L17.33 0 0 17.33 -17.33 0Z" fill="${fillColor}" stroke="none"/>`
        : kind === 'OPAMP' ? `<path d="M-34.67 -34.67L34.67 0L-34.67 34.67Z" fill="${fillColor}" stroke="none"/>` : '';
    const transform = `rotate(${point.angle ?? 90})${point.flipY ? ' scale(1 -1)' : ''}`;
    const symbol = kind === 'X' ? drawSubcircuit(point) : backdrop + symbols[kind];
    const shape = `<g stroke="${symbolColor}" color="${symbolColor}" fill="none" data-name="${escapeXml(name)}"><g data-kind="${kind}" transform="${transform}">${symbol}</g></g>`;
    const defaultX = kind === 'V' || kind === 'I' || kind === 'F' ? 23
        : kind === 'C' ? 19 : kind === 'L' ? 12 : kind === 'D' ? 15 : 15;
    const labelX = point.labelX ?? defaultX;
    const labelY = point.labelY ?? -4;
    const labelAnchor = point.labelAnchor ?? 'start';
    const labelText = kind === 'OPAMP' ? value : `${name} ${value}`;
    const label = `<tspan x="${labelX}" y="${labelY}" font-weight="600">${escapeXml(labelText)}</tspan>`;
    return `${shape}<text fill="${fieldColor}" stroke="none" text-anchor="${labelAnchor}">${label}</text>`;
}

function drawSpice({ layout }) {
    const paths = layout.wires.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
    const groups = layout.components.map(({ cx, cy, ...point }) =>
        `<g transform="translate(${cx} ${cy})">${drawPoint(point)}</g>`);
    const ground = layout.ground
        ? `<g transform="translate(${layout.ground.x} ${layout.ground.y})">${drawPoint({ name: 'GND' })}</g>`
        : '';
    const port = layout.referencePort;
    const terminal = port ? `<circle cx="${port.x}" cy="${port.y}" r="4" fill="${pageColor}"/>` : '';
    const dots = layout.dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${wireColor}" stroke="none"/>`).join('');
    const labels = layout.labels.map(({ text, x, y, anchor }) =>
        `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${labelColor}" stroke="none" font-weight="600">${escapeXml(text)}</text>`).join('');
    const captions = (layout.captions ?? []).map(({ text, x, y, anchor }) =>
        `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${labelColor}" stroke="none" font-size="17" font-weight="700">${escapeXml(text)}</text>`).join('');
    return { width: layout.width, height: layout.height, body: `<path d="${paths}"/>${ground}${terminal}${groups.join('')}${dots}${labels}${captions}` };
}

export function renderCircuit(source, options) {
    const diagram = parseSpice(source, options);
    const { width, height, body } = drawSpice(diagram);
    const title = diagram.title ? `<title>${escapeXml(diagram.title)}</title>` : '';
    const background = `<rect x="0" y="0" width="${width}" height="${height}" fill="${pageColor}" stroke="none"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(source.trim())}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="max-width:100%;height:auto" fill="none" stroke="${wireColor}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" font-family="'Noto Sans','DejaVu Sans',Arial,sans-serif" font-size="16">${title}${background}${body}</svg>`;
}
