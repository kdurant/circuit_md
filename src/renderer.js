import { symbols } from './symbols.js';
import { parseCircuit } from './diagram.js';

export function escapeXml(text) {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function drawPoint(point) {
    const { name, kind, value, ports } = point;
    if (name === 'GND') return '<path d="M0 0v8m-14 0h28m-23 6H9m-13 6h8"/>';
    const vertical = point.vertical ?? (point.pins ? kind !== 'OPAMP' : ports.has('up'));
    const x = vertical ? 30 : 0;
    const y = vertical ? -4 : kind === 'OPAMP' ? -58 : -48;
    const anchor = vertical ? 'start' : 'middle';
    const shape = kind
        ? `<g data-kind="${kind}" transform="rotate(${point.angle ?? (vertical && !point.pins ? 90 : 0)})">${symbols[kind]}</g>`
        : `<circle r="${ports.size >= 3 ? 4 : 3}" fill="currentColor" stroke="none"/>`;
    const label = kind
        ? `<tspan x="${x}" y="${y}" font-weight="600">${name}</tspan><tspan x="${x}" dy="18">${escapeXml(value)}</tspan>`
        : `<tspan x="${vertical ? 10 : 0}" y="-12" font-weight="600">${escapeXml(name)}</tspan>`;
    return `${shape}<text fill="currentColor" stroke="none" text-anchor="${anchor}">${label}</text>`;
}

function drawAuto({ points, wires, size }) {
    const { columns, rows, left, top, step } = size;
    const groups = [];
    for (const { name, paths, label, cells, junctions, crossings } of wires) {
        const bridges = new Set(crossings.map(p => `${p.x},${p.y}`));
        const pathsData = paths.map(path => {
            let result = `M${path[0].x * step} ${path[0].y * step}`;
            for (let i = 1; i < path.length; i++) {
                const { x, y } = path[i];
                const horizontal = path[i - 1].y === y;
                if (bridges.has(`${x},${y}`)) {
                    // 跨线桥只画在后通过的导线上，保留另一条导线的连续性。
                    const dx = Math.sign(x - path[i - 1].x) * 5;
                    const dy = Math.sign(y - path[i - 1].y) * 5;
                    result += horizontal ? `H${x * step - dx}` : `V${y * step - dy}`;
                    result += `A5 5 0 0 ${dx + dy > 0 ? 1 : 0} ${x * step + dx} ${y * step + dy}`;
                    continue;
                }
                if (i + 1 < path.length && (horizontal ? path[i + 1].y === y : path[i + 1].x === x)) continue;
                result += horizontal ? `H${x * step}` : `V${y * step}`;
            }
            return result;
        }).join('');
        const dots = junctions.map(p => `<circle cx="${p.x * step}" cy="${p.y * step}" r="3.5" fill="currentColor"/>`);
        if (label) {
            if (label.ground) {
                dots.push(`<g transform="translate(${label.x * step} ${label.y * step})">${drawPoint({ name })}</g>`);
            } else {
                dots.push(`<text x="${label.textX * step}" y="${label.textY * step + 5}" text-anchor="middle" fill="currentColor" stroke="none" font-weight="600">${escapeXml(name)}</text>`);
                if (cells.length === 1) dots.push(`<circle cx="${label.x * step}" cy="${label.y * step}" r="3" fill="currentColor"/>`);
            }
        }
        groups.push(`<g data-net="${escapeXml(name)}"><path d="${pathsData}"/>${dots.join('')}</g>`);
    }
    for (const p of points) groups.push(`<g transform="translate(${p.x * step} ${p.y * step})">${drawPoint(p)}</g>`);
    return { width: columns * step, height: rows * step, body: `<g transform="translate(${-left * step} ${-top * step})">${groups.join('')}</g>` };
}

function drawManual({ points, wires, size: { columns, rows } }) {
    let pitch = 136;
    for (const point of points) {
        for (const label of [point.name, point.value ?? '']) {
            const width = Array.from(label).reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 10 : 15), 0);
            pitch = Math.max(pitch, width * 2 + 76);
        }
    }
    const width = columns * pitch;
    const height = rows * 96 + 16;
    for (const point of points) {
        point.x = (point.x + 0.5) * pitch;
        point.y = point.y * 96 + 64;
    }
    const paths = wires.map(({ a, b, vertical, input }) => {
        const from = a.kind ? 26 : 0, to = b.kind ? 26 : 0;
        if (input === 'leftTop' || input === 'leftBottom') {
            const pinY = b.y + (input === 'leftTop' ? -14 : 14);
            return `M${a.x + from} ${a.y}H${b.x - 48}V${pinY}`;
        }
        return vertical ? `M${a.x} ${a.y + from}V${b.y - to}` : `M${a.x + from} ${a.y}H${b.x - to}`;
    });
    const groups = points.filter(p => !p.implicit).map(p => `<g transform="translate(${p.x} ${p.y})">${drawPoint(p)}</g>`);
    return { width, height, body: `<path d="${paths.join('')}"/>${groups.join('')}` };
}

export function renderCircuit(source, options) {
    const diagram = parseCircuit(source, options);
    if (!diagram.points.length) return '';
    const { width, height, body } = diagram.mode === 'auto' ? drawAuto(diagram) : drawManual(diagram);
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(source.trim())}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="max-width:100%;height:auto" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" font-family="system-ui,sans-serif" font-size="14">${body}</svg>`;
}
