import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNetlist, parseCircuit, parseSource, renderCircuit } from '../src/index.js';

const rc = 'R1[R, 1kΩ]\nC1[C, 100nF]\n';

test('无接地闭环：单行、分行和显式引脚共用同一组网络与回线', () => {
    const header = `layout manual\nV1[V, 5V]\n${rc}`;
    const expected = [['R1.1', 'V1.1'], ['C1.1', 'R1.2'], ['C1.2', 'V1.2']];
    for (const body of ['V1 -- R1 | C1 -- V1', 'V1 -- R1\nR1 | C1\nC1 -- V1', 'V1.1 -- R1 | C1 -- V1.2']) {
        const source = header + body;
        const { mode, netlist, points, wires, warnings } = parseCircuit(source);
        assert.equal(mode, 'grid');
        assert.deepEqual(warnings, []);
        assert.deepEqual(netlist.nets.map(n => n.pins), expected);
        assert.deepEqual(parseCircuit(source, { layout: 'auto' }).netlist, netlist);
        assert.equal(points.filter(p => p.kind).length, 3);
        assert.ok(points.every(p => p.ports.size === 2));
        const edges = wires.map(({ a, b }) => `${a.x},${a.y}-${b.x},${b.y}`);
        assert.ok(edges.includes('0,2-1,2') && edges.includes('1,2-2,2'));
        const svg = renderCircuit(source);
        assert.equal(svg.match(/data-kind="V"/g).length, 1);
        assert.doesNotMatch(svg, /GND|N\$|M0 0v8m-14/);
    }
});

test('手动回线可以向上走，也可从命名节点接回已有元件', () => {
    const header = `layout manual\nV1[V, 5V]\n${rc}`;
    const upright = parseCircuit(header + 'V1 | R1 -- C1 | V1');
    assert.equal(upright.mode, 'grid');
    assert.equal(upright.wires.filter(w => w.vertical && w.a.x === 2).length, 2);
    const named = parseCircuit(header + 'V1 -- R1 | C1 | RET -- V1');
    assert.equal(named.mode, 'grid');
    assert.deepEqual(named.netlist.nets.find(n => n.name === 'RET').pins, ['C1.2', 'V1.2']);
    assert.ok(named.points.every(p => p.ports.size === 2));
});

test('电源位号可重复作为端点，接地行顺序不影响极性和手动布局', () => {
    const header = `layout manual\nV1[V, 5V]\n${rc}`;
    for (const body of ['V1 -- R1 | C1 | GND\nV1 | GND', 'V1 | GND\nV1 -- R1 | C1 | GND',
        'V1 -- R1\nR1 | C1\nC1 | GND\nV1 | GND', 'V1.1 -- R1 | C1 | GND\nV1.2 | GND']) {
        const diagram = parseCircuit(header + body);
        assert.equal(diagram.mode, 'grid');
        assert.deepEqual(diagram.warnings, []);
        assert.deepEqual(diagram.netlist.nets.find(n => n.pins.includes('V1.1')).pins, ['R1.1', 'V1.1']);
        assert.deepEqual(diagram.netlist.nets.find(n => n.name === 'GND').pins, ['C1.2', 'V1.2']);
        const positions = diagram.points.filter(p => p.kind).map(p => [p.name, p.x, p.y, p.vertical]);
        assert.deepEqual(positions.sort(), [['C1', 2, 1, true], ['R1', 1, 0, false], ['V1', 0, 1, true]]);
        assert.deepEqual(parseCircuit(header + body, { layout: 'auto' }).netlist, diagram.netlist);
    }
});

test('双端元件预留后文的显式引脚，空闲引脚用完后要求明确分支', () => {
    const header = 'R1[R, 1kΩ]\nR2[R, 2kΩ]\nR1 -- R2\n';
    const normal = buildNetlist(header);
    assert.deepEqual(normal.nets[0].pins, ['R1.2', 'R2.1']);
    const reversed = buildNetlist(header + 'R1.2 -- OUT\nnet IN = R2.1');
    assert.deepEqual(reversed.nets[0].pins, ['R1.1', 'R2.2']);
    assert.throws(() => buildNetlist(header + 'IN -- R1\nR1 -- OUT'), /第 5 行.*均已连接/);
    assert.throws(() => buildNetlist('R1[R, 1kΩ]\nnet IN = R1'), /指定引脚/);
});

test('简写、显式引脚和命名网络编译为同一份可序列化的网络表', () => {
    const expected = {
        components: [
            { name: 'R1', kind: 'R', value: '1kΩ', pins: [{ name: '1', net: 'VIN' }, { name: '2', net: 'OUT' }] },
            { name: 'C1', kind: 'C', value: '100nF', pins: [{ name: '1', net: 'OUT' }, { name: '2', net: 'GND' }] }
        ],
        nets: [
            { name: 'VIN', aliases: [], pins: ['R1.1'] },
            { name: 'OUT', aliases: [], pins: ['C1.1', 'R1.2'] },
            { name: 'GND', aliases: [], pins: ['C1.2'] }
        ]
    };
    for (const body of [
        'VIN -- R1 -- OUT\nOUT | C1 | GND',
        'VIN -- R1.1\nR1.2 -- OUT\nOUT | C1.1\nC1.2 | GND',
        'net VIN = R1.1\nnet OUT = R1.2, C1.1\nnet GND = C1.2',
        'VIN -- R1 -- OUT\nnet OUT = C1.1\nC1.2 | GND'
    ]) {
        const source = rc + body;
        assert.deepEqual(JSON.parse(JSON.stringify(buildNetlist(source))), expected);
        assert.deepEqual(parseCircuit(source).netlist, expected);
        assert.equal(renderCircuit(source).match(/data-kind=/g).length, 2);
    }
});

test('合并导线别名和所有地符号，保留串联元件之间的匿名网络', () => {
    const data = buildNetlist(rc + 'D1[D, 1N4148]\nIN--A--R1--D1--GND\nA|C1|GND');
    assert.deepEqual(data.nets, [
        { name: 'IN', aliases: ['A'], pins: ['C1.1', 'R1.1'] },
        { name: 'N$1', aliases: [], pins: ['D1.1', 'R1.2'] },
        { name: 'GND', aliases: [], pins: ['C1.2', 'D1.2'] }
    ]);
});

test('显式引脚允许扇出，反馈网络只生成一个运放', () => {
    const source = rc + `U1[OPAMP, LM358]
VIN -- R1.1
R1.2 -- U1.IN-
R1.2 -- C1.1
C1.2 -- GND
U1.IN+ -- GND
U1.OUT -- VOUT`;
    const { mode, netlist } = parseCircuit(source);
    assert.equal(mode, 'labels');
    assert.deepEqual(netlist.nets.find(n => n.pins.includes('R1.2')).pins, ['C1.1', 'R1.2', 'U1.IN-']);
    assert.equal(renderCircuit(source).match(/data-kind="OPAMP"/g).length, 1);
});

test('网格位置矛盾不阻止网络表提取', () => {
    const source = rc + 'A--R1--B\nA--C1--B';
    assert.throws(() => renderCircuit(source), /重复接线/);
    assert.deepEqual(buildNetlist(source).nets.map(n => n.pins), [['C1.1', 'R1.1'], ['C1.2', 'R1.2']]);
});

test('引脚和网络错误带行号，语法树保留声明位置', () => {
    const source = 'load[R, 1k]\nnet IN = load.1\n';
    assert.equal(parseSource(source).statements[0].line, 2);
    for (const [body, reason] of [
        ['net OUT = load.1, load.2', /第 3 行.*网络冲突/],
        ['net OUT = load.3', /第 3 行.*引脚/],
        ['net OUT = missing.1', /第 3 行.*未声明/],
        ['net OUT = load.2,', /第 3 行.*不能为空/],
        ['net load = load.2', /第 3 行.*名称冲突/]
    ]) assert.throws(() => buildNetlist(source + body), reason);
});

test('未连接引脚保留 null，自动布线和手动标签均不生成虚假网络', () => {
    const source = `R1[R, 1kΩ]
C1[C, 1µF]
LED1[LED, 红色]
U1[OPAMP, LM358]
net IN = R1.1, U1.IN+
net GND = R1.2, C1.2`;
    const warnings = [];
    const data = buildNetlist(source, { onWarning: warning => warnings.push(warning) });
    assert.deepEqual(warnings.map(w => w.line), [2, 3, 4]);
    assert.deepEqual(data.components[2].pins.map(pin => pin.net), [null, null]);
    assert.deepEqual(data.nets.map(net => net.name), ['IN', 'GND']);
    for (const layout of ['auto', 'manual']) {
        const diagram = parseCircuit(source, { layout });
        assert.deepEqual(diagram.warnings, warnings);
        assert.deepEqual(diagram.netlist, data);
        const svg = renderCircuit(source, { layout });
        assert.equal(svg.match(/data-kind=/g).length, 3);
        assert.doesNotMatch(svg, /data-kind="LED"|NaN|undefined|data-net="null"/);
    }
});
