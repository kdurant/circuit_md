import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNetlist, parseCircuit, renderCircuit } from '../src/index.js';
import { routeWires } from '../src/router.js';

const divider = `R1[R, 10kΩ]
R2[R, 1kΩ]
net VCC = R1.1
net OUT = R1.2, R2.1
net GND = R2.2`;

const feedback = `U1[OPAMP, LM358]
Rf[R, 10kΩ]
Rg[R, 1kΩ]
net VIN = U1.IN+
net FB = U1.IN-, Rf.1, Rg.1
net OUT = U1.OUT, Rf.2
net GND = Rg.2`;

// 通过实际绘制的线段重建连通图，而非只检查网络表。
function checkRoutes(diagram) {
    const contacts = new Map(diagram.points.flatMap(p => p.terminals.map(t => [t.id, t.contact])));
    const id = p => `${p.x},${p.y}`;
    const usedEdges = new Set();
    for (const wire of diagram.wires) {
        const graph = new Map();
        for (const path of wire.paths) {
            for (let i = 1; i < path.length; i++) {
                const a = path[i - 1], b = path[i];
                assert.ok((a.x === b.x) !== (a.y === b.y), '线段必须水平或竖直且非零长');
                const edge = [id(a), id(b)].sort().join(':');
                assert.ok(!usedEdges.has(edge), '不允许重叠导线');
                usedEdges.add(edge);
                for (const [from, to] of [[a, b], [b, a]]) {
                    if (!graph.has(id(from))) graph.set(id(from), new Set());
                    graph.get(id(from)).add(id(to));
                }
            }
        }
        const pins = diagram.netlist.nets.find(n => n.name === wire.name).pins;
        const reached = new Set([id(contacts.get(pins[0]))]);
        for (const cell of reached) for (const next of graph.get(cell)) reached.add(next);
        for (const pin of pins) assert.ok(reached.has(id(contacts.get(pin))), `${pin} 未连通`);
        assert.equal(reached.size, graph.size);
        for (const cell of wire.cells) {
            for (const { bounds: box } of diagram.points) {
                assert.ok(cell.x < box.left || cell.x > box.right || cell.y < box.top || cell.y > box.bottom, '导线穿过元件或参数');
            }
        }
        for (const [cell, neighbors] of graph) {
            if (neighbors.size >= 3) assert.ok(wire.junctions.some(p => id(p) === cell));
        }
        if (!wire.name.startsWith('N$')) assert.ok(wire.label);
    }
}

test('纯 net 默认自动布局，分压器上电源下接地，切换模式不改变网络表', () => {
    const auto = parseCircuit(divider);
    assert.equal(auto.mode, 'auto');
    assert.equal(auto.points[0].x, auto.points[1].x);
    assert.ok(auto.points[0].y < auto.points[1].y);
    assert.equal(parseCircuit(`layout manual\n${divider}`).mode, 'labels');
    assert.deepEqual(auto.netlist, buildNetlist(`layout manual\n${divider}`));
    assert.throws(() => parseCircuit(`layout other\n${divider}`), /第 1 行/);
    assert.throws(() => parseCircuit(`layout auto\nlayout manual\n${divider}`), /第 2 行/);
    checkRoutes(auto);
});

test('并行支路自动分列并使用带连接点的共享母线', () => {
    const source = 'R1[R, 1k]\nR2[R, 1k]\nR3[R, 1k]\nVCC | R1 | GND\nVCC | R2 | GND\nVCC | R3 | GND';
    assert.throws(() => renderCircuit(source, { layout: 'manual' }), /重复接线/);
    const auto = parseCircuit(`layout auto\n${source}`);
    assert.equal(new Set(auto.points.map(p => p.x)).size, 3);
    assert.ok(auto.wires.every(w => w.junctions.length >= 1));
    checkRoutes(auto);
});

test('两侧接地支路的元件在水平信号线与共用地线之间居中', () => {
    const diagram = parseCircuit(`layout auto
R1[R, 1kΩ]
R2[R, 2kΩ]
R3[R, 2kΩ]
C1[C, 100nF]
VIN -- R1 | R2 | C1 | GND
VIN | R3 | GND`);
    const ground = diagram.wires.find(wire => wire.name === 'GND');
    for (const [branch, series] of [['R3', 'R1'], ['C1', 'R2']]) {
        const component = diagram.points.find(p => p.name === branch);
        const signalY = diagram.points.find(p => p.name === series).y;
        const groundY = ground.cells.find(cell => cell.x === component.x).y;
        assert.equal(component.y - signalY, groundY - component.y);
    }
    checkRoutes(diagram);
});

test('反馈支路和多级滤波器的走线连通、避障且可重复', () => {
    for (const source of [feedback, 'R1[R, 1k]\nR2[R, 2k]\nC1[C, 1µF]\nC2[C, 2µF]\nIN--R1--A--R2--OUT\nA|C1|GND\nOUT|C2|GND']) {
        const auto = parseCircuit(source, { layout: 'auto' });
        checkRoutes(auto);
        assert.equal(renderCircuit(source, { layout: 'auto' }), renderCircuit(source, { layout: 'auto' }));
    }
});

test('异网垂直穿越不产生连接点', () => {
    const points = [[-24, 0, 1, 0], [24, 0, -1, 0], [0, -24, 0, 1], [0, 24, 0, -1]].map(([x, y, dx, dy]) => ({
        x, y, bounds: { left: x - 2, right: x + 2, top: y - 2, bottom: y + 2 },
        terminals: [{ dx, dy, offset: 0, net: dx ? 'X' : 'Y' }]
    }));
    const wires = routeWires(points, [{ name: 'X', pins: ['A', 'B'] }, { name: 'Y', pins: ['C', 'D'] }]);
    assert.deepEqual(wires.flatMap(wire => wire.crossings), [{ x: 0, y: 0 }]);
    for (const wire of wires) {
        assert.ok(wire.paths.flat().some(p => p.x === 0 && p.y === 0));
        assert.equal(wire.junctions.length, 0);
    }
});

test('不同长度支路等距排布，电源轨对齐，反向二极管保持极性', () => {
    const diagram = parseCircuit(`layout auto
R1[R, 1kΩ]
R2[R, 2kΩ]
R3[R, 3kΩ]
R4[R, 4.7kΩ]
D1[D, 1N4148]
C1[C, 100nF / 50V]
VCC | R1 | R2 | R3 | GND
VCC | R4 | D1.2
D1.1 | GND
VCC | C1 | GND`);
    const { points, wires } = diagram;
    const top = wires.find(w => w.name === 'VCC');
    const bottom = wires.find(w => w.name === 'GND');
    const mid = (top.label.y + bottom.label.y) / 2;
    for (const wire of [top, bottom]) {
        assert.ok(wire.cells.every(cell => cell.y === wire.label.y));
    }
    const columns = [...new Set(points.map(p => p.x))].sort((a, b) => a - b);
    assert.equal(columns.length, 3);
    assert.equal(columns[1] - columns[0], columns[2] - columns[1]);
    for (const x of columns) {
        const ys = points.filter(p => p.x === x).map(p => p.y).sort((a, b) => a - b);
        assert.equal(ys[0] + ys.at(-1), 2 * mid);
        if (ys.length === 3) assert.equal(ys[1], mid);
    }
    const diode = points.find(p => p.name === 'D1');
    assert.ok(diode.terminals.find(pin => pin.net === 'GND').dy > 0);
    assert.equal(diode.angle, 270);
    for (const a of points) {
        for (const b of points) {
            if (a.x < b.x) assert.ok(a.bounds.right < b.bounds.left);
        }
    }
    checkRoutes(diagram);
});

test('电桥横向负载位于两个分压中点之间，无多余交叉', () => {
    const diagram = parseCircuit(`layout auto
R1[R, 1kΩ]
R2[R, 1kΩ]
R3[R, 1kΩ]
R4[R, 1kΩ]
RL[R, 10kΩ]
VCC | R1 | A | R2 | GND
VCC | R3 | B | R4 | GND
B -- RL -- A`);
    const { R1, R2, R3, R4, RL } = Object.fromEntries(diagram.points.map(p => [p.name, p]));
    assert.equal(R1.x, R2.x);
    assert.equal(R3.x, R4.x);
    assert.equal(RL.x * 2, R1.x + R3.x);
    assert.equal(RL.y * 2, R1.y + R2.y);
    assert.ok(diagram.wires.every(wire => wire.crossings.length === 0));
    checkRoutes(diagram);
});

test('电源和地的引脚高低不齐时，使用外侧直母线并垂直引出', () => {
    const points = [0, 6, -3].map((y, i) => {
        const x = i * 12;
        return {
            x, y, bounds: { left: x - 2, right: x + 2, top: y - 2, bottom: y + 2 },
            terminals: [{ dx: 0, dy: -1, offset: 0, net: 'VDD' }, { dx: 0, dy: 1, offset: 0, net: 'GND' }]
        };
    });
    const wires = routeWires(points, ['VDD', 'GND'].map(name => ({ name, pins: ['A', 'B', 'C'] })));
    for (const wire of wires) {
        const y = wire.name === 'VDD' ? -6 : 9;
        const rail = wire.cells.filter(cell => cell.y === y);
        assert.equal(new Set(rail.map(cell => cell.x)).size, 25);
        assert.equal(wire.label.y, y);
        assert.equal(wire.crossings.length, 0);
    }
});
