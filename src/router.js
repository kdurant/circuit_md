import { getPinExit, isSupply, step, textWidth } from './placement.js';

const moves = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const key = (x, y) => `${x},${y}`;
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// 最小堆：优先走短路径，同长度时优先少转弯。
function push(queue, item) {
    let i = queue.length;
    while (i > 0) {
        const parent = (i - 1) >> 1;
        if (queue[parent].priority <= item.priority) break;
        queue[i] = queue[parent];
        i = parent;
    }
    queue[i] = item;
}

function pop(queue) {
    const first = queue[0], tail = queue.pop();
    if (!queue.length) return first;
    let i = 0;
    while (i * 2 + 1 < queue.length) {
        let child = i * 2 + 1;
        if (queue[child + 1]?.priority < queue[child].priority) child++;
        if (queue[child].priority >= tail.priority) break;
        queue[i] = queue[child];
        i = child;
    }
    queue[i] = tail;
    return first;
}

// 从新引脚搜索到已有线树。状态包含进入方向，异网只允许直线垂直穿越。
export function findPath(start, targets, board) {
    const { blocked, occupied, left, right, top, bottom } = board;
    const queue = [{ ...start, cost: 0, axis: start.dx ? 0 : 1 }];
    const visited = new Set();
    const goals = [...targets.values()];
    const xMin = Math.min(...goals.map(p => p.x)), xMax = Math.max(...goals.map(p => p.x));
    const yMin = Math.min(...goals.map(p => p.y)), yMax = Math.max(...goals.map(p => p.y));
    while (queue.length) {
        const current = pop(queue);
        const id = key(current.x, current.y);
        if (targets.has(id)) {
            const path = [];
            for (let p = current; p; p = p.prev) path.push({ x: p.x, y: p.y });
            return path;
        }
        const state = `${id},${current.axis}`;
        if (visited.has(state)) continue;
        visited.add(state);
        for (const [dx, dy] of moves) {
            const axis = dx ? 0 : 1;
            if (current.crossing && axis !== current.axis) continue;
            const x = current.x + dx, y = current.y + dy;
            if (x < left || x > right || y < top || y > bottom) continue;
            const next = key(x, y);
            if (blocked.has(next) && !targets.has(next)) continue;
            const other = occupied.get(next);
            if (other && (other.axis !== 1 - axis || current.crossing)) continue;
            const target = targets.get(next);
            const endBend = target?.dx !== undefined && axis !== (target.dx ? 0 : 1);
            const cost = current.cost + 1 + (axis === current.axis ? 0 : 4) + (endBend ? 4 : 0) + (other ? board.crossingCost : 0);
            const estimate = Math.max(0, xMin - x, x - xMax) + Math.max(0, yMin - y, y - yMax);
            push(queue, { x, y, axis, crossing: !!other, cost, priority: cost + estimate, prev: current });
        }
    }
    throw new SyntaxError(`网络 ${start.net} 无可用走线路径，请调整连接或使用 layout manual`);
}

// 电源和地优先走外侧的直母线。任一引线受阻时，整条网络交回寻路器。
function makeBus(name, terminals, board) {
    const sign = name === 'GND' ? 1 : isSupply(name) ? -1 : 0;
    if (!sign || terminals.length < 2 || terminals.some(p => p.dy !== sign)) return null;
    const xs = terminals.map(p => p.x);
    if (new Set(xs).size !== xs.length) return null;
    const left = Math.min(...xs), right = Math.max(...xs);
    let level = Math.max(...terminals.map(p => sign * p.y));
    for (const { bounds } of board.points) {
        if (bounds.left > right || bounds.right < left) continue;
        level = Math.max(level, (sign === 1 ? bounds.bottom : -bounds.top) + 1);
    }
    const y = sign * level;
    const taps = new Set(terminals.map(p => key(p.x, p.y)));
    const paths = [];
    const bus = [];
    for (let x = left; x <= right; x++) bus.push({ x, y });
    paths.push(bus);
    for (const pin of terminals) {
        if (pin.y === y) continue;
        const drop = [];
        for (let i = pin.y; i !== y; i += sign) drop.push({ x: pin.x, y: i });
        drop.push({ x: pin.x, y });
        paths.push(drop);
    }
    for (const path of paths) {
        for (const p of path) {
            const id = key(p.x, p.y);
            if (!taps.has(id) && (board.blocked.has(id) || board.occupied.has(id))) return null;
        }
    }
    return paths;
}

function addEdge(tree, a, b) {
    for (const [p, q] of [[a, b], [b, a]]) {
        const id = key(p.x, p.y);
        if (!tree.has(id)) tree.set(id, { x: p.x, y: p.y, edges: new Set() });
        tree.get(id).edges.add(key(q.x, q.y));
    }
}

function routeNet(net, terminals, board) {
    const tree = new Map();
    const paths = [];
    for (const pin of terminals) {
        const near = { x: pin.x - pin.dx, y: pin.y - pin.dy };
        addEdge(tree, pin, near);
        paths.push([pin.contact, { x: pin.x, y: pin.y }]);
    }
    const bus = makeBus(net.name, terminals, board);
    const pending = bus ? [] : terminals.slice(1);
    const targets = new Map();
    function addTarget(p) {
        const id = key(p.x, p.y);
        if (!board.occupied.has(id)) targets.set(id, p);
    }
    function connect(path) {
        for (let i = 1; i < path.length; i++) addEdge(tree, path[i - 1], path[i]);
        path.forEach(addTarget);
        paths.push(path);
    }
    if (bus) bus.forEach(connect);
    else addTarget(terminals[0]);
    while (pending.length) {
        let closest = Infinity, index = 0;
        for (const [i, pin] of pending.entries()) {
            for (const target of targets.values()) {
                const d = distance(pin, target);
                if (d < closest) {
                    closest = d;
                    index = i;
                }
            }
        }
        const [pin] = pending.splice(index, 1);
        connect(findPath(pin, targets, board));
    }
    const junctions = [];
    const cells = [];
    const crossings = [];
    for (const [id, cell] of tree) {
        if (!targets.has(id)) {
            // 已有异网在此穿越，两条直线都不能再接入分支。
            if (board.occupied.has(id)) {
                crossings.push({ x: cell.x, y: cell.y });
                board.occupied.set(id, { axis: null, crossing: true });
            }
            continue;
        }
        const { x, y, edges } = cell;
        const horizontal = edges.has(key(x - 1, y)) && edges.has(key(x + 1, y));
        const vertical = edges.has(key(x, y - 1)) && edges.has(key(x, y + 1));
        if (edges.size > 2) junctions.push({ x, y });
        const axis = edges.size !== 2 ? null : horizontal ? 0 : vertical ? 1 : null;
        board.occupied.set(id, { axis });
        cells.push({ x, y, degree: edges.size });
    }
    return { name: net.name, paths, junctions, cells, crossings };
}

function placeLabel(wire, board, ground = wire.name === 'GND') {
    const { name, cells } = wire;
    const supply = isSupply(name);
    const width = ground ? 2 : Math.ceil(textWidth(name) / step);
    const center = (Math.min(...cells.map(c => c.x)) + Math.max(...cells.map(c => c.x))) / 2;
    const rank = cell => ground ? -cell.y : supply ? cell.y : -cell.degree;
    cells.sort((a, b) => rank(a) - rank(b) || Math.abs(a.x - center) - Math.abs(b.x - center));
    // 优先贴在线上，无空间时从线树向外搜索最短的标签引线。
    const queue = cells.filter(c => !board.occupied.get(key(c.x, c.y))?.crossing);
    const visited = new Set();
    for (const cell of queue) {
        const { x, y } = cell;
        const choices = ground ? [[-1, 1]] : [
            [-width / 2, -1], [1, -1], [-width - 1, -1], [1, 0], [-width - 1, 0],
            [-width / 2, 1]
        ];
        for (const [dx, dy] of choices) {
            const area = [];
            for (let i = Math.floor(x + dx); i <= Math.ceil(x + dx + width); i++) {
                area.push(key(i, y + dy));
                if (ground) area.push(key(i, y + 2));
            }
            if (area.some(id => board.blocked.has(id) || board.occupied.has(id) || board.labelMargin.has(id))) continue;
            const lead = [];
            let origin = cell;
            while (origin.prev) {
                lead.push(origin);
                origin = origin.prev;
            }
            if (lead.some(p => area.includes(key(p.x, p.y)))) continue;
            area.forEach(id => board.blocked.add(id));
            for (let i = Math.floor(x + dx) - 1; i <= Math.ceil(x + dx + width) + 1; i++) {
                for (let j = -1; j <= 1; j++) board.labelMargin.add(key(i, y + dy + j));
            }
            if (lead.length) {
                wire.paths.push([...lead, origin].map(p => ({ x: p.x, y: p.y })));
                for (const p of lead) {
                    board.blocked.add(key(p.x, p.y));
                    cells.push({ x: p.x, y: p.y });
                }
            }
            if ((lead.length || ground) && origin.degree === 2) wire.junctions.push({ x: origin.x, y: origin.y });
            return { x, y, textX: x + dx + width / 2, textY: y + dy, ground };
        }
        for (const [dx, dy] of moves) {
            const nx = x + dx, ny = y + dy, id = key(nx, ny);
            if (nx < board.left || nx > board.right || ny < board.top || ny > board.bottom) continue;
            if (visited.has(id) || board.blocked.has(id) || board.occupied.has(id)) continue;
            visited.add(id);
            queue.push({ x: nx, y: ny, prev: cell });
        }
    }
    // 狭窄回路容不下完整接地符号时，保留可读的 GND 网络名。
    if (ground) return placeLabel(wire, board, false);
    throw new SyntaxError(`网络 ${name} 缺少标签空间，请调整布局`);
}

function scoreWires(wires) {
    let bends = 0, length = 0, crossings = 0;
    for (const wire of wires) {
        crossings += wire.crossings.length;
        for (const path of wire.paths) {
            for (let i = 1; i < path.length; i++) {
                length += distance(path[i - 1], path[i]);
                if (i > 1 && path[i].x !== path[i - 2].x && path[i].y !== path[i - 2].y) bends++;
            }
        }
    }
    return { cost: length + 6 * bends + 36 * crossings, bends, crossings };
}

export function routeWires(points, nets) {
    const blocked = new Set();
    const board = { points, left: 0, right: 0, top: 0, bottom: 0 };
    const byNet = new Map(nets.map(net => [net.name, []]));
    for (const point of points) {
        const { left, right, top, bottom } = point.bounds;
        board.left = Math.min(board.left, left - 10);
        board.right = Math.max(board.right, right + 10);
        board.top = Math.min(board.top, top - 10);
        board.bottom = Math.max(board.bottom, bottom + 10);
        for (let x = left; x <= right; x++) {
            for (let y = top; y <= bottom; y++) blocked.add(key(x, y));
        }
        for (const pin of point.terminals) {
            if (pin.net === null) continue;
            const { dx, dy, offset } = pin;
            const length = (offset ? 48 : 26) / step;
            pin.contact = { x: point.x + dx * length, y: point.y + dy * length + offset };
            Object.assign(pin, getPinExit(point, pin));
            blocked.add(key(pin.x, pin.y));
            byNet.get(pin.net).push(pin);
        }
    }
    const ordered = nets.filter(net => net.pins.length).sort((a, b) => b.pins.length - a.pins.length);
    const rail = net => net.name === 'GND' || isSupply(net.name);
    const railFirst = [...ordered].sort((a, b) => Number(rail(b)) - Number(rail(a)));
    const orders = [railFirst, [...railFirst].reverse(), ordered];
    let best, failure;
    // 每轮使用独立的占用表，失败后换序重布；已有简洁路径时不做额外搜索。
    for (const [attempt, order] of orders.entries()) {
        const trial = {
            ...board, blocked: new Set(blocked), occupied: new Map(), labelMargin: new Set(),
            crossingCost: [24, 36, 52][attempt]
        };
        try {
            const wires = order.map(net => routeNet(net, byNet.get(net.name), trial));
            for (const wire of [...wires].sort((a, b) => Number(b.name === 'GND') - Number(a.name === 'GND'))) {
                if (!wire.name.startsWith('N$')) wire.label = placeLabel(wire, trial);
            }
            const score = scoreWires(wires);
            if (!best || score.cost < best.cost) best = { ...score, wires };
            if (!score.crossings && score.bends <= wires.length) break;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            failure = error;
        }
    }
    if (!best) throw failure;
    return best.wires;
}
