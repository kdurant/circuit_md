import { fail, isTwoPin, pinMaps } from './model.js';
import { compileCircuit } from './netlist.js';
import { closeLoops, hasPath, layoutCircuit } from './layout.js';
import { placeComponents, step, textWidth } from './placement.js';
import { routeWires } from './router.js';

function makeDiagram(circuit, labels) {
    const { parts, links, netlist } = circuit;
    const points = [];
    const wires = [];
    const shared = new Map();
    const loops = [];

    function getPoint(id, line, nodeOnly = false) {
        const [name, pin] = id.split('.');
        const part = !nodeOnly && parts.get(name);
        const key = part ? name : id;
        const reuse = part || (!labels && id !== 'GND');
        let point = shared.get(key);
        if (!point || !reuse) {
            point = { name: key, kind: null, ...part, line, ports: new Map() };
            if (part && !isTwoPin(part.kind)) point.pins = pinMaps[part.kind];
            points.push(point);
            if (reuse) shared.set(key, point);
        }
        return { point, port: part ? pinMaps[part.kind][pin] : null };
    }

    function connect(start, end, vertical, line) {
        const a = start.point, b = end.point;
        const out = vertical ? 'down' : 'right';
        const input = vertical ? 'up' : ['leftTop', 'leftBottom'].includes(end.port) ? end.port : 'left';
        const expectedStart = isTwoPin(a.kind) ? 'right' : out;
        const expectedEnd = isTwoPin(b.kind) ? 'left' : input;
        if ((start.port && start.port !== expectedStart) || (end.port && end.port !== expectedEnd)) {
            fail(line, '引脚方向不符，请检查连线顺序和方向');
        }
        if (a.ports.has(out) || b.ports.has(input)) fail(line, '同一端口不能重复接线');
        for (const point of [a, b]) {
            if (isTwoPin(point.kind) && point.ports.size && point.vertical !== vertical) fail(line, '请在节点处转弯');
            if (isTwoPin(point.kind)) point.vertical = vertical;
        }
        a.ports.set(out, b);
        b.ports.set(input, a);
        wires.push({ a, b, vertical, input });
    }

    function makeCorner(line) {
        const point = { name: '', implicit: true, line, ports: new Map() };
        points.push(point);
        return { point };
    }

    if (labels) {
        // 每个引脚单独引出网络标签，保持元件朝向，不把分支误画成额外引脚。
        for (const { name, pins } of netlist.components) {
            const { line } = parts.get(name);
            for (const pin of pins) {
                if (pin.net === null) continue;
                const terminal = getPoint(`${name}.${pin.name}`, line);
                const label = getPoint(pin.net, line, true);
                const { port } = terminal;
                const outgoing = port === 'down' || port === 'right';
                const vertical = port === 'down' || port === 'up';
                if (outgoing) connect(terminal, label, vertical, line);
                else connect(label, terminal, vertical, line);
            }
        }
    } else {
        // 先确定入脚方向，使分行书写时的元件朝向不依赖连线出现顺序。
        const incoming = new Map();
        for (const { a, b, vertical } of links) {
            if (a.endsWith('.1')) incoming.set(a.slice(0, -2), !vertical);
            if (b.endsWith('.1')) incoming.set(b.slice(0, -2), vertical);
        }
        for (const { a, b, line, vertical } of links) {
            let start = getPoint(a, line);
            const target = shared.get(b.split('.')[0]);
            if (target && target !== start.point && isTwoPin(target.kind) &&
                (!start.point.kind || isTwoPin(start.point.kind)) && hasPath(start.point, target)) {
                loops.push({ start, end: getPoint(b, line), line, vertical });
                continue;
            }
            const axis = incoming.get(start.point.name);
            if (isTwoPin(start.point.kind) && start.port === 'left') {
                // 例如 V1.1 -- R1：从电源上端拐向右侧，电源本体放在拐角下方。
                const corner = makeCorner(line);
                connect(corner, start, !vertical, line);
                start = corner;
            } else if (axis !== undefined && axis !== vertical) {
                const corner = makeCorner(line);
                connect(start, corner, axis, line);
                start = corner;
            }
            let end = getPoint(b, line);
            if (isTwoPin(end.point.kind) && end.port === 'right') {
                const corner = makeCorner(line);
                connect(end, corner, !vertical, line);
                end = corner;
            }
            connect(start, end, vertical, line);
        }
    }
    let size = points.length ? layoutCircuit(points, wires) : { columns: 0, rows: 0 };
    if (loops.length) size = closeLoops(points, wires, loops, size);
    return { points, wires, netlist, size, warnings: circuit.warnings, mode: labels ? 'labels' : 'grid' };
}

function makeAutoDiagram(circuit) {
    const { netlist } = circuit;
    const components = netlist.components.filter(part => part.pins.some(pin => pin.net !== null));
    if (!components.length) return makeDiagram(circuit, false);
    const points = placeComponents({ components, nets: netlist.nets });
    const wires = routeWires(points, netlist.nets);
    const extents = points.map(point => point.bounds);
    for (const wire of wires) {
        for (const { x, y } of wire.cells) extents.push({ left: x, right: x, top: y, bottom: y });
        if (wire.label) {
            const { textX, textY } = wire.label;
            const half = textWidth(wire.name) / (2 * step);
            extents.push({ left: textX - half, right: textX + half, top: textY - 1, bottom: textY + 1 });
        }
    }
    const left = Math.min(...extents.map(r => r.left)) - 2;
    const top = Math.min(...extents.map(r => r.top)) - 2;
    const columns = Math.max(...extents.map(r => r.right)) + 2 - left;
    const rows = Math.max(...extents.map(r => r.bottom)) + 2 - top;
    return { mode: 'auto', points, wires, netlist, warnings: circuit.warnings, size: { columns, rows, left, top, step } };
}

export function parseCircuit(source, options = {}) {
    const circuit = compileCircuit(source, options);
    const layout = options.layout ?? circuit.layout;
    if (layout && !['auto', 'manual'].includes(layout)) throw new SyntaxError('布局模式请使用 auto 或 manual');
    if (circuit.parts.size && (layout === 'auto' || (!layout && circuit.useLabels))) {
        return makeAutoDiagram(circuit);
    }
    if (!circuit.useLabels) {
        try {
            return makeDiagram(circuit, false);
        } catch (error) {
            if (!circuit.explicitPins || !(error instanceof SyntaxError)) throw error;
        }
    }
    return makeDiagram(circuit, true);
}
