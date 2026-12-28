import { fail } from './model.js';
import { findPath } from './router.js';

const offsets = { left: [-1, 0], up: [0, -1], leftTop: [-1, -1], leftBottom: [-1, 1] };

// 只有两端已经位于同一绘图子图时，才需要回线，而非继续扩展网格。
export function hasPath(start, end) {
    const seen = new Set([start]);
    for (const point of seen) {
        if (point === end) return true;
        for (const next of point.ports.values()) seen.add(next);
    }
    return false;
}

function getExit({ point, port }, line) {
    const sign = port === 'left' ? -1 : 1;
    const dx = point.vertical ? 0 : sign;
    const dy = point.vertical ? sign : 0;
    const side = point.vertical ? (dy < 0 ? 'up' : 'down') : port;
    if (point.ports.has(side)) fail(line, `${point.name} 的引脚已连接，请用命名节点分支`);
    return { x: point.x + dx, y: point.y + dy, dx, dy };
}

// 回线只经过空格，沿元件的引脚方向进出。复用正交寻路，不移动已放置的元件。
export function closeLoops(points, wires, loops, size) {
    const blocked = new Set(points.map(p => `${p.x},${p.y}`));
    const board = { blocked, occupied: new Map(), left: -2, top: -2, right: size.columns + 1, bottom: size.rows + 1 };
    for (const { start, end, line, vertical } of loops) {
        const first = start.point, last = end.point;
        const from = first.kind ? getExit(start, line) : first;
        const to = getExit(end, line);
        const path = [first];
        const direct = to.x === first.x && to.y === first.y &&
            (!first.kind || (from.x === last.x && from.y === last.y));
        if (!direct) {
            const target = `${to.x},${to.y}`;
            if ((first.kind && blocked.has(`${from.x},${from.y}`)) || blocked.has(target)) fail(line, '回线引脚被挡住，请调整方向');
            // 水平回线优先沿左右方向展开，竖直回线优先沿上下方向展开。
            const route = findPath({ x: from.x, y: from.y, dx: vertical ? 0 : 1, net: `${first.name} → ${last.name}` },
                new Map([[target, to]]), board).reverse();
            if (!first.kind) route.shift();
            for (const { x, y } of route) {
                const corner = { x, y, name: '', implicit: true, line, ports: new Map() };
                points.push(corner);
                path.push(corner);
                blocked.add(`${x},${y}`);
            }
        }
        path.push(last);
        for (let i = 1; i < path.length; i++) {
            let a = path[i - 1], b = path[i];
            if (a.x > b.x || a.y > b.y) [a, b] = [b, a];
            const upright = a.x === b.x;
            const input = upright ? 'up' : 'left';
            a.ports.set(upright ? 'down' : 'right', b);
            b.ports.set(input, a);
            wires.push({ a, b, vertical: upright, input });
        }
    }
    // 回线可能向左或向上延伸至原画布以外。
    const left = Math.min(...points.map(p => p.x)), top = Math.min(...points.map(p => p.y));
    for (const p of points) {
        p.x -= left;
        p.y -= top;
    }
    return { columns: Math.max(...points.map(p => p.x)) + 1, rows: Math.max(...points.map(p => p.y)) + 1 };
}

export function layoutCircuit(points, wires) {
    // 同侧双输入分别占据相邻列的上、下两行，逆向遍历时取相反偏移。
    const neighbors = new Map(points.map(point => [point, []]));
    for (const { a, b, input } of wires) {
        const [dx, dy] = offsets[input];
        neighbors.get(b).push([a, dx, dy]);
        neighbors.get(a).push([b, -dx, -dy]);
    }
    let rows = 0;
    let columns = 0;
    // 沿连线逐格定位，互不相连的子图纵向排列。
    for (const start of points) {
        if (start.x !== undefined) continue;
        const queue = [start];
        const occupied = new Map();
        start.x = start.y = 0;
        let xMin = 0, xMax = 0, yMin = 0, yMax = 0;
        for (const point of queue) {
            const key = `${point.x},${point.y}`;
            if (occupied.has(key)) fail(point.line, `${point.name} 与 ${occupied.get(key)} 重叠，请调整连线方向`);
            occupied.set(key, point.name);
            xMin = Math.min(xMin, point.x);
            xMax = Math.max(xMax, point.x);
            yMin = Math.min(yMin, point.y);
            yMax = Math.max(yMax, point.y);
            for (const [next, dx, dy] of neighbors.get(point)) {
                const x = point.x + dx, y = point.y + dy;
                if (next.x === undefined) {
                    next.x = x;
                    next.y = y;
                    queue.push(next);
                } else if (next.x !== x || next.y !== y) {
                    fail(next.line, `${next.name} 位置冲突，请检查各路径的格数`);
                }
            }
        }
        for (const point of queue) {
            point.x -= xMin;
            point.y += rows - yMin;
        }
        rows += yMax - yMin + 2;
        columns = Math.max(columns, xMax - xMin + 1);
    }
    return { columns, rows: rows - 1 };
}
