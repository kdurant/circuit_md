import { isTwoPin, pinMaps } from './model.js';
import { findBranchGroups } from './branches.js';

// 14 像素正好是运放两输入端间距的一半。位置和走线均使用整数格。
export const step = 14;
export const isSupply = name => /^(VCC|VDD|VBAT|AVCC|DVDD|VSS|\+?\d+V\d*)$/i.test(name);

export function textWidth(text) {
    return Array.from(text).reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 10 : 15), 0);
}

const directions = {
    left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1],
    leftTop: [-1, 0, -1], leftBottom: [-1, 0, 1]
};

function getRotation(part, feedback, verticalNets) {
    if (!isTwoPin(part.kind)) return 0;
    const [a, b] = part.pins.map(pin => pin.net);
    if (feedback) return a === feedback.output ? 180 : 0;
    if (a === 'GND' || isSupply(b)) return 270;
    if (b === 'GND' || isSupply(a)) return 90;
    if (verticalNets.has(a) || verticalNets.has(b)) return 90;
    return 0;
}

// 从晶体管的上下引脚沿无分支串联链传递方向，避免负载绕到基极一侧。
function getVerticalNets({ components, nets }) {
    const series = new Set(nets.filter(net => net.pins.length === 2 && !isSupply(net.name) && net.name !== 'GND').map(net => net.name));
    const vertical = new Set();
    const neighbors = new Map();
    for (const { kind, pins } of components) {
        for (const pin of pins) {
            if (!series.has(pin.net)) continue;
            if (isTwoPin(kind)) {
                const other = pins.find(p => p !== pin).net;
                if (!neighbors.has(pin.net)) neighbors.set(pin.net, []);
                if (series.has(other)) neighbors.get(pin.net).push(other);
            } else if (['up', 'down'].includes(pinMaps[kind][pin.name])) {
                vertical.add(pin.net);
            }
        }
    }
    for (const net of vertical) {
        for (const next of neighbors.get(net) ?? []) vertical.add(next);
    }
    return vertical;
}

function getTerminals(part, angle) {
    return part.pins.map(pin => {
        const port = pinMaps[part.kind][pin.name];
        let [dx, dy, offset = 0] = directions[port];
        for (let turn = 0; turn < angle; turn += 90) [dx, dy] = [-dy, dx];
        return { id: `${part.name}.${pin.name}`, net: pin.net, dx, dy, offset };
    });
}

function getBounds(point) {
    const { x, y, kind, vertical, value, name } = point;
    const width = Math.max(textWidth(name), textWidth(value));
    const half = Math.max(2, Math.ceil(width / (2 * step)));
    const dual = point.terminals.some(pin => pin.offset);
    return {
        left: x - Math.max(dual ? 4 : 2, vertical ? 2 : half),
        right: x + (vertical ? Math.ceil((30 + width) / step) : half),
        top: y - (vertical ? 2 : kind === 'OPAMP' ? 5 : 4),
        bottom: y + 2
    };
}

function overlaps(a, b, gap = 2) {
    return a.left <= b.right + gap && b.left <= a.right + gap &&
        a.top <= b.bottom + gap && b.top <= a.bottom + gap;
}

export function getPinExit(point, { dx, dy, offset }) {
    const { left, right, top, bottom } = point.bounds;
    return {
        x: dx ? (dx < 0 ? left - 1 : right + 1) : point.x,
        y: dy ? (dy < 0 ? top - 1 : bottom + 1) : point.y + offset
    };
}

function getFootprint(point) {
    return [point.bounds, ...point.terminals.map(pin => {
        const { x, y } = getPinExit(point, pin);
        return { left: x, right: x, top: y, bottom: y };
    })];
}

// 单个双端元件跨接水平信号线和电源轨时，按整段支路居中。
// 保留靠近电源轨一侧的布线边界，避免元件移动后母线也跟着移动。
function centerBranches(points, byNet) {
    for (const point of points) {
        if (point.grouped || !point.vertical || !isTwoPin(point.kind)) continue;
        const rail = point.terminals.find(pin =>
            (pin.dy === 1 && pin.net === 'GND') || (pin.dy === -1 && isSupply(pin.net)));
        if (!rail) continue;
        const signal = point.terminals.find(pin => pin !== rail);
        const tap = byNet.get(signal.net)?.find(({ other }) => other.dx !== 0 && !other.offset);
        if (!tap) continue;
        const signalY = tap.owner.y;
        const edge = rail.dy === 1 ? 'bottom' : 'top';
        const railY = point.bounds[edge] + rail.dy;
        const y = Math.round((signalY + railY) / 2);
        if ((point.y - y) * rail.dy <= 0) continue;
        const bounds = getBounds({ ...point, y });
        bounds[edge] = point.bounds[edge];
        // 为上下引脚各留一格，不能侵入相邻元件或挡住它的出线。
        const footprint = getFootprint({ ...point, y, bounds });
        const occupied = points.some(other => point !== other &&
            getFootprint(other).some(box => footprint.some(area => overlaps(area, box, 0))));
        if (!occupied) {
            point.y = y;
            point.bounds = bounds;
        }
    }
}

// 以最长支路确定两端母线的距离，各支路平分自己的可用长度。
// 每列为最长的位号和参数预留空间，避免长文字破坏列对齐。
function placeGroup({ from, to, branches, tapped }, left) {
    const vertical = isSupply(from) || to === 'GND';
    const parts = branches.flat().map(edge => edge.part);
    const width = Math.max(...parts.map(p => Math.max(textWidth(p.name), textWidth(p.value))));
    const pitch = vertical ? Math.max(tapped ? 16 : 12, Math.ceil((30 + width) / step) + 6) : 10;
    const spacing = vertical ? (tapped ? 18 : 10) : Math.max(14, 2 * Math.ceil(width / (2 * step)) + 6);
    const length = Math.max(...branches.map(branch => branch.length)) * spacing;
    const points = [];
    for (const [column, branch] of branches.entries()) {
        for (const [i, { part, reverse }] of branch.entries()) {
            const angle = (vertical ? 90 : 0) + (reverse ? 180 : 0);
            const inset = Math.round((Math.min(i, branch.length - 1 - i) + 0.5) * length / branch.length);
            const position = i < branch.length / 2 ? inset : length - inset;
            const x = left + (vertical ? column * pitch : position);
            const y = vertical ? position : column * pitch;
            const point = { ...part, x, y, angle, vertical, grouped: true, terminals: getTerminals(part, angle) };
            point.bounds = getBounds(point);
            // 首尾引脚对齐至公共母线，短支路两侧对称留白。
            if (i === 0) {
                if (vertical) point.bounds.top = 1;
                else point.bounds.left = left + 1;
            }
            if (i === branch.length - 1) {
                if (vertical) point.bounds.bottom = length - 1;
                else point.bounds.right = left + length - 1;
            }
            points.push(point);
        }
    }
    return points;
}

function getTap(entries) {
    const column = entries?.filter(({ owner }) => owner.grouped && owner.vertical);
    if (column?.length !== 2) return null;
    const [a, b] = column.map(entry => entry.owner);
    if (a.x !== b.x) return null;
    return { x: a.x, y: Math.round((a.y + b.y) / 2) };
}

// 从有源器件向外展开。先排信号链，再排仅通过电源或地相连的支路。
export function placeComponents(netlist) {
    const verticalNets = getVerticalNets(netlist);
    const amplifiers = netlist.components.filter(part => part.kind === 'OPAMP').map(part => ({
        name: part.name, input: part.pins[1].net, output: part.pins[2].net
    }));
    const points = [];
    const byNet = new Map();
    function register(point) {
        for (const pin of point.terminals) {
            if (pin.net === null) continue;
            if (!byNet.has(pin.net)) byNet.set(pin.net, []);
            byNet.get(pin.net).push({ owner: point, other: pin });
        }
        points.push(point);
    }
    for (const group of findBranchGroups(netlist, isSupply)) {
        const left = points.length ? Math.max(...points.map(p => p.bounds.right)) + 9 : 0;
        placeGroup(group, left).forEach(register);
    }
    const grouped = new Set(points.map(p => p.name));
    const pending = netlist.components.filter(p => !grouped.has(p.name)).map(part => {
        const feedback = isTwoPin(part.kind) && amplifiers.find(amp =>
            amp.input && amp.output && amp.input !== amp.output && part.pins.some(p => p.net === amp.input) && part.pins.some(p => p.net === amp.output));
        const angle = getRotation(part, feedback, verticalNets);
        const terminals = getTerminals(part, angle);
        const vertical = isTwoPin(part.kind) ? angle % 180 !== 0 : part.kind !== 'OPAMP';
        return { ...part, angle, vertical, terminals, feedback };
    });
    const signalPitch = Math.max(14, ...pending.filter(p => !p.vertical).map(p =>
        2 * Math.ceil(Math.max(textWidth(p.name), textWidth(p.value)) / (2 * step)) + 6));
    while (pending.length) {
        let best;
        const nextColumn = points.length ? Math.max(...points.map(p => p.bounds.right)) + 10 : 0;
        for (const point of pending) {
            const amp = point.feedback && points.find(p => p.name === point.feedback.name);
            let score = point.kind === 'OPAMP' ? 4 : !isTwoPin(point.kind) ? 3 : point.vertical ? 1 : 2;
            let x = nextColumn;
            let y = 0;
            for (const pin of point.terminals) {
                for (const { owner, other } of byNet.get(pin.net) ?? []) {
                    const rail = isSupply(pin.net) || pin.net === 'GND';
                    const opposite = pin.dx * other.dx + pin.dy * other.dy === -1;
                    const weight = (rail ? 6 : 20) + (opposite ? 4 : 0) + (owner.kind === 'OPAMP' ? 2 : 0);
                    if (weight <= score) continue;
                    score = weight;
                    x = owner.x + (other.dx - pin.dx) * 7;
                    y = owner.y + (other.dy - pin.dy) * 7 + other.offset - pin.offset;
                    if (opposite && pin.dy) y = owner.y + other.dy * 9;
                    if (opposite && pin.dx) x = owner.x + other.dx * signalPitch;
                    if (owner.kind === 'OPAMP' && other.offset === 1 && pin.dy === -1) {
                        const feedback = points.find(p => p.feedback?.name === owner.name);
                        if (feedback) {
                            x = owner.x - 5;
                            y = feedback.y + 7;
                        }
                    }
                    if (other.dx === pin.dx && other.dy === pin.dy) {
                        if (pin.dy) x += 12;
                        else y += 10;
                    }
                }
            }
            if (!point.vertical && isTwoPin(point.kind)) {
                const [a, b] = point.pins.map(pin => getTap(byNet.get(pin.net)));
                if (a && b && a.x !== b.x && a.y === b.y) {
                    x = Math.round((a.x + b.x) / 2);
                    y = a.y;
                    score = 35;
                    point.angle = a.x < b.x ? 0 : 180;
                    point.terminals = getTerminals(point, point.angle);
                }
            }
            if (amp) {
                score = 40;
                x = amp.x;
                y = amp.y + 9;
            }
            if (!best || score > best.score) best = { point, x, y, score };
        }
        const { point, x, y } = best;
        pending.splice(pending.indexOf(point), 1);
        point.x = x;
        point.y = y;
        point.bounds = getBounds(point);
        while (points.some(p => overlaps(p.bounds, point.bounds))) {
            if (point.vertical) point.x += 11;
            else point.y += 10;
            point.bounds = getBounds(point);
        }
        register(point);
    }
    centerBranches(points, byNet);
    return points;
}
