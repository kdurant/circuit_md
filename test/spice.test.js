import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import installCircuit, { buildNetlist, parseCircuit, renderCircuit } from '../src/index.js';
import { escapeXml } from '../src/renderer.js';

const example = `.title KiCad schematic
.op

V1 /Vout Net-_R1-Pad1_ DC 30 
V2 /Vout Net-_R2-Pad1_ DC 20 
R3 /Vout GND 4k
R2 Net-_R2-Pad1_ GND 5k
R1 Net-_R1-Pad1_ GND 2k
.end`;

test('SPICE 网表自动识别并渲染为并联支路原理图', () => {
    const diagram = parseCircuit(example);
    assert.equal(diagram.mode, 'spice');
    assert.equal(diagram.title, 'KiCad schematic');
    assert.deepEqual(diagram.warnings, []);
    const positions = Object.fromEntries(diagram.layout.components.map(c => [c.name, c]));
    assert.equal(positions.V1.cx, positions.R1.cx);
    assert.equal(positions.V2.cx, positions.R2.cx);
    assert.ok(positions.V1.cx < positions.V2.cx && positions.V2.cx < positions.R3.cx);
    assert.ok(positions.V1.cy < positions.R1.cy);
    assert.equal(positions.R3.cy, (positions.V1.cy + positions.R1.cy) / 2);
    assert.equal(positions.V1.angle, 90);
    assert.deepEqual(diagram.layout.labels.map(label => label.text), ['/Vout']);

    const svg = renderCircuit(example);
    assert.equal(svg.match(/data-kind="V"/g).length, 2);
    assert.equal(svg.match(/data-kind="R"/g).length, 3);
    assert.match(svg, /data-name="V1"/);
    assert.match(svg, /30 V/);
    assert.match(svg, /20 V/);
    assert.match(svg, /2 kΩ/);
    assert.match(svg, /4 kΩ/);
    assert.match(svg, /\/Vout/);
    assert.match(svg, /<title>KiCad schematic<\/title>/);
    assert.doesNotMatch(svg, /<text[^>]*>[^<]*Net-_R1-Pad1_/);
});

test('SPICE 网表导出网络表，标准节点 0 视作 GND', () => {
    const source = `* divider
V1 VIN 0 DC 10
R1 VIN MID 1k
R2 MID 0 1k
.end`;
    const netlist = buildNetlist(source);
    assert.deepEqual(netlist.nets.map(net => [net.name, net.pins]), [
        ['VIN', ['R1.1', 'V1.1']],
        ['GND', ['R2.2', 'V1.2']],
        ['MID', ['R1.2', 'R2.1']]
    ]);
    const svg = renderCircuit(source);
    assert.match(svg, /10 V/);
    assert.match(svg, /MID/);
    assert.match(svg, /data-kind="V"/);
    assert.equal(renderCircuit(source).match(/data-kind="R"/g).length, 2);
});

test('Markdown 支持 spice 代码块，并在 circuit 块中自动识别 SPICE', () => {
    const md = new MarkdownIt().use(installCircuit);
    const html = md.render('```spice\n' + example + '\n```\n```js\nconst x = 1\n```');
    assert.match(html, /<div class="circuit"><svg/);
    assert.match(html, /data-kind="R"/);
    assert.match(html, /language-js/);
    const inline = md.render('```circuit\n' + example + '\n```');
    assert.match(inline, /<div class="circuit"><svg/);
});

test('SPICE 串联、串并联网络、续行和器件取值', () => {
    const ladder = `V1 in 0 DC 5
R1 in mid
+ 1k
R2 mid 0 1k
C1 mid 0 100n
L1 mid out 1m
D1 out 0 1N4148`;
    const diagram = parseCircuit(ladder);
    assert.equal(diagram.mode, 'spice');
    assert.equal(diagram.layout.components.length, 6);
    assert.deepEqual(diagram.layout.components.map(c => c.value).sort(), ['5 V', '1 kΩ', '1 kΩ', '100 nF', '1 mH', '1N4148'].sort());
    const svg = renderCircuit(ladder);
    assert.equal(svg.match(/data-kind="R"/g).length, 2);
    assert.match(svg, /100 nF/);
    assert.match(svg, /1 mH/);
    assert.match(svg, /1N4148/);
});

test('SPICE .control 控制块整段忽略，不当作器件或错误', () => {
    const source = `.title 带控制块
.control
op
print v(in)
let gain = 2
.endc

V1 in 0 DC 5
R1 in out 1k
C1 out 0 100n
.end`;
    const diagram = parseCircuit(source);
    assert.equal(diagram.title, '带控制块');
    assert.deepEqual(diagram.layout.components.map(c => c.name).sort(), ['V1', 'R1', 'C1'].sort());
    assert.match(renderCircuit(source), /data-kind="C"/);
});

test('SPICE 语法错误和不支持的结构给出带行号的提示', () => {
    assert.throws(() => renderCircuit('R1 a b 1k'), /第 1 行.*接地节点/);
    assert.throws(() => renderCircuit('V1 in 0 5\nK1 c b e model'), /第 2 行.*暂不支持.*K1/);
    assert.throws(() => renderCircuit('V1 in 0 5\n.subckt foo a b\n.ends'), /第 2 行.*暂不支持.*混合/);
    assert.throws(() => renderCircuit('.op\n.end'), /SPICE 网表中没有可绘制的元件/);
});

test('独立源标签保留 AC 幅值，纯直流标签保持不变', () => {
    const source = `V1 in 0 AC 20
R1 in b 12k
R2 b 0 45k
C1 b 0 1u
L1 b 0 60m
.control
    ac dec 200 1 100k
    print vm(b) vp(b)
.endc
.end`;
    assert.match(renderCircuit(source), />V1 AC 20 V<\/tspan>/);
    assert.match(renderCircuit(source.replace('AC 20', 'DC 20')), />V1 20 V<\/tspan>/);
    assert.match(renderCircuit('I1 in 0 DC 0 ac=1m\nR1 in 0 1k'), />I1 DC 0 A · AC 1 mA<\/tspan>/);
    assert.match(renderCircuit('V1 in 0 DC 0 AC 1 SIN(0 1 1k)\nR1 in 0 1k'), />V1 SIN · AC 1 V<\/tspan>/);
});

test('压控开关分开绘制触点回路和脉冲控制支路', () => {
    const source = `V1 src 0 DC 5
S1 src n1 ctrl 0 SW1
R1 n1 out 1k
C1 out 0 1u
R2 out 0 10k
V2 ctrl 0 PULSE(0 1 1m 1n 1n 5m 20m)
.model SW1 SW(RON=1m ROFF=1G VT=0.5 VH=0)
.control
    tran 1u 20m
    plot v(ctrl)
    plot v(out)
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    assert.deepEqual(netlist.components.find(c => c.name === 'S1').pins, [
        { name: '1', net: 'src' }, { name: '2', net: 'n1' },
        { name: 'C+', net: 'ctrl' }, { name: 'C-', net: 'GND' }
    ]);
    const parts = Object.fromEntries(layout.components.map(c => [c.name, c]));
    assert.deepEqual(Object.keys(parts).sort(), ['C1', 'R1', 'R2', 'S1', 'V1', 'V2']);
    assert.ok(parts.V1.cx < parts.S1.cx && parts.S1.cx < parts.R1.cx && parts.R1.cx < parts.C1.cx);
    assert.equal(parts.S1.cy, parts.R1.cy);
    assert.match(renderCircuit(source), /data-kind="S".*<circle/);
    assert.match(renderCircuit(source), />S1 SW1<\/tspan>/);
    const hasControlWire = (sign, endY) => layout.wires.some(([x1, y1, x2, y2]) =>
        Math.abs(x1 - (parts.S1.cx + sign * 17.33)) < 0.01 && x2 === x1 &&
        y1 === parts.S1.cy + 42 && endY(y2));
    assert.ok(hasControlWire(-1, y => y < parts.V2.cy));
    assert.ok(hasControlWire(1, y => y === layout.ground.y));
    const opposite = parseCircuit(source.replace('ctrl 0 SW1', '0 ctrl SW1')).layout;
    assert.ok(opposite.components.find(c => c.name === 'V2').cx > opposite.components.find(c => c.name === 'S1').cx);
    assert.throws(() => parseCircuit(source.replace('.model SW1 SW', '.model OTHER SW')), /第 2 行.*需要已声明的.*SW1/);
});

test('F 源通过电压源位号读取控制电流，按输出端顺序绘制箭头', () => {
    const source = `I1 0 v1 DC 20
R1 v1 0 1
R2 v1 nx 0.5
VS1 nx 0 DC 0
F1 v2 v1 vs1 4
R3 v2 0 0.2
I2 v2 0 DC 7
.control
    op
    let ix = i(vs1)
    print v(v1) v(v2) ix
    quit
.endc`;
    const { layout, netlist } = parseCircuit(source);
    assert.equal(layout.components.length, 7);
    assert.equal(layout.components.find(component => component.name === 'F1').angle, 180);
    assert.deepEqual(netlist.components.find(component => component.name === 'F1'), {
        name: 'F1', kind: 'F', value: '4 × I(VS1)', controlSource: 'VS1',
        pins: [{ name: '1', net: 'v2' }, { name: '2', net: 'v1' }]
    });
    const svg = renderCircuit(source);
    const [, fSymbol] = /data-kind="F" transform="rotate\(180\)">([^]*?)<\/g>/.exec(svg) ?? [];
    assert.ok(fSymbol);
    assert.match(fSymbol, /fill="none" stroke="#840000"/);
    assert.match(fSymbol, /fill="#840000" stroke="none"/);
    assert.doesNotMatch(fSymbol, /#FFFFC2/);
    assert.match(svg, />F1 4 × I\(VS1\)<\/tspan>/);
    assert.match(renderCircuit('F1 out 0 VS1 2\nVS1 in 0 0\nR1 in out 1k'), /data-kind="F" transform="rotate\(90\)"/);
    assert.throws(() => parseCircuit(source.replace('vs1 4', 'R1 4')), /第 5 行.*控制支路 R1.*独立电压源/);
});

test('单个 E 源的三端子电路可作为理想反相运放实例渲染', () => {
    const source = `* Design an inverting amplifier with a voltage gain of -10.
.subckt OPAMP vp vn out
    E1 out 0 vp vn 1e6
.ends OPAMP
V1 in 0 DC 0 SIN(0 100m 1k) AC 1
R1 in vn 1k
R2 vn out 10k
X1 0 vn out OPAMP
.control
    tran 1u 3m
    plot v(in) v(out)
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    assert.deepEqual(layout.components.map(c => [c.name, c.kind]), [
        ['X1', 'OPAMP'], ['V1', 'V'], ['R1', 'R'], ['R2', 'R']
    ]);
    assert.deepEqual(netlist.components.find(c => c.name === 'X1').pins, [
        { name: 'vp', net: 'GND' }, { name: 'vn', net: 'vn' }, { name: 'out', net: 'out' }
    ]);
    assert.match(renderCircuit(source), />X1 OPAMP<\/tspan>/);
    assert.ok(layout.labels.some(label => label.text === 'out'));
    const reordered = source.replace('OPAMP vp vn out', 'OPAMP out vp vn').replace('X1 0 vn out OPAMP', 'X1 out 0 vn opamp');
    assert.deepEqual(parseCircuit(reordered).layout, layout);
    const withLoad = source.replace('.control', 'RL out 0 10k\n.control');
    assert.ok(parseCircuit(withLoad).layout.components.some(c => c.name === 'RL'));
    assert.throws(() => parseCircuit(source.replace('X1 0 vn out OPAMP', 'X1 0 vn out UNKNOWN')), /第 8 行.*未定义.*UNKNOWN/);
    assert.throws(() => parseCircuit(source.replace('X1 0 vn out', 'X1 0 vn')), /第 8 行.*端口数不匹配/);
    assert.throws(() => parseCircuit(source.replace('.control', 'C1 out 0 1n\n.control')), /第 9 行.*额外支路 C1/);
});

test('反相运放可绘制串联 R/C 输入与并联 R/C 反馈', () => {
    const definition = '.subckt OPAMP vp vn out\nE1 out 0 vp vn 1e6\n.ends OPAMP';
    const cases = [
        ['R1 in vn 10k', 'R2 vn out 1Meg\nC1 vn out 100n IC=0'],
        ['C1 in vn 10n', 'R1 vn out 10k'],
        ['R1 in vn 1k', 'R2 vn out 10k\nC1 vn out 10n'],
        ['C1 in n1 100n\nR1 n1 vn 1k', 'R2 vn out 10k'],
        ['R1 n1 vn 1k\nC1 in n1 1u', 'R2 vn out 10k\nC2 vn out 1n']
    ];
    for (const [input, feedback] of cases) {
        const source = `${definition}\nV1 in 0 AC 1\n${input}\n${feedback}\nX1 0 vn out OPAMP`;
        const { layout, netlist } = parseCircuit(source);
        const positions = Object.fromEntries(layout.components.map(c => [c.name, c]));
        assert.deepEqual(Object.keys(positions).sort(), netlist.components.map(c => c.name).sort());
        if (input.includes('n1')) {
            assert.ok(positions.C1.cx < positions.R1.cx && positions.C1.cy === positions.R1.cy);
            const n1 = layout.labels.find(label => label.text === 'n1');
            const junctionX = n1.x - 10;
            assert.ok(layout.wires.some(([, y1, x2, y2]) =>
                x2 === junctionX && y1 === positions.C1.cy && y1 === y2));
            assert.ok(layout.wires.some(([x1, y1, , y2]) =>
                x1 === junctionX && y1 === positions.R1.cy && y1 === y2));
        }
        if (feedback.includes('\n')) {
            const feedbackCap = positions[feedback.split('\n')[1].split(' ')[0]];
            assert.equal(feedbackCap.cx, positions.R2.cx);
            assert.ok(feedbackCap.cy < positions.R2.cy);
            assert.equal(layout.dots.filter(([, y]) => y === positions.R2.cy).length, 2);
        }
    }
});

test('差分运放按拓扑排列两路输入，与电压源出现顺序无关', () => {
    const source = `.subckt OPAMP vp vn out
    E1 out 0 vp vn 1e6
.ends OPAMP
V1 in1 0 DC 1.2
R1 in1 vn 10k
R2 vn out 100k
V2 in2 0 DC 1.5
R3 in2 vp 10k
R4 vp 0 100k
X1 vp vn out OPAMP
.control
    op
    let vdiff = v(in2) - v(in1)
    print v(vp) v(vn) v(out)
.endc
.end`;
    const { layout } = parseCircuit(source);
    const points = Object.fromEntries(layout.components.map(point => [point.name, point]));
    assert.deepEqual(Object.keys(points).sort(), ['R1', 'R2', 'R3', 'R4', 'V1', 'V2', 'X1']);
    const pinX = points.X1.cx - 52;
    assert.ok(points.R1.cy < points.X1.cy && points.R3.cy > points.X1.cy);
    for (const name of ['R1', 'R3']) {
        const { cx, cy } = points[name];
        assert.ok(layout.wires.some(([x1, y1, x2, y2]) => x1 > cx && x2 === pinX && y1 === cy && y2 === cy));
    }
    assert.ok(layout.dots.some(([x, y]) => x === points.R4.cx && y === points.R3.cy));
    assert.ok(layout.wires.some(([x1, , x2, y2]) => x1 === points.R4.cx && x2 === x1 && y2 === layout.ground.y));
    const reordered = source.replace('V1 in1 0 DC 1.2', 'V2 in2 0 DC 1.5').replace('V2 in2 0 DC 1.5\nR3', 'V1 in1 0 DC 1.2\nR3');
    assert.deepEqual(parseCircuit(reordered).layout, layout);
    assert.match(renderCircuit(source), />X1 OPAMP<\/tspan>/);
});

test('反相求和运放将各路输入电阻接到同一条反馈母线', () => {
    const source = `.subckt OPAMP vp vn out
    E1 out 0 vp vn 1e6
.ends OPAMP
V1 in1 0 DC 1
R1 in1 vn 10k
V2 in2 0 DC 2
R2 in2 vn 10k
V3 in3 0 DC 3
R3 in3 vn 10k
R4 vn out 10k
X1 0 vn out OPAMP
.control
    op
    print v(in1) v(in2) v(in3) v(vn) v(out)
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    const points = Object.fromEntries(layout.components.map(c => [c.name, c]));
    assert.deepEqual(Object.keys(points).sort(), ['R1', 'R2', 'R3', 'R4', 'V1', 'V2', 'V3', 'X1']);
    assert.deepEqual(netlist.nets.find(net => net.name === 'vn').pins, ['R1.2', 'R2.2', 'R3.2', 'R4.1', 'X1.vn']);
    assert.ok(points.R1.cy < points.R2.cy && points.R2.cy < points.R3.cy);
    const junctionX = layout.labels.find(label => label.text === 'vn').x - 10;
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === junctionX && x2 === junctionX && y1 === points.R1.cy && y2 === points.R3.cy));
    for (const name of ['R2', 'R3']) {
        assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
            x1 > points[name].cx && x2 === junctionX && y1 === points[name].cy && y2 === y1));
    }
    assert.ok(layout.dots.some(([x, y]) => x === junctionX && y === points.R2.cy));
    assert.ok(layout.labels.some(label => label.text === 'in3'));
    assert.match(renderCircuit(source), />V3 3 V<\/tspan>/);
    assert.throws(() => parseCircuit(source.replace('R2 in2 vn 10k\n', '')), /第 6 行.*V2.*输入电阻/);
});

test('电压跟随器直接回授，并保留独立参考支路', () => {
    const source = `.subckt OPAMP vp vn out
    E1 out 0 vp vn 1e6
.ends OPAMP
V1 src 0 DC 0 SIN(0 1 1k)
R1 src in 10k
X1 in out out OPAMP
R2 out 0 100
R3 src ref 10k
R4 ref 0 100
.control
    tran 1u 3m
    plot v(src) v(out) v(ref)
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    assert.deepEqual(netlist.components.find(c => c.name === 'X1').pins.map(pin => pin.net), ['in', 'out', 'out']);
    assert.deepEqual(layout.components.map(c => c.name).sort(), ['R1', 'R2', 'R3', 'R4', 'V1', 'X1']);
    assert.deepEqual(layout.labels.map(label => label.text).sort(), ['in', 'out', 'ref', 'src']);
    const points = Object.fromEntries(layout.components.map(c => [c.name, c]));
    assert.equal(points.V1.cx, Math.min(...layout.components.map(c => c.cx)));
    assert.ok(points.R3.cy > points.R1.cy);
    const tap = layout.dots.find(([x, y]) => x > points.V1.cx && x < points.R1.cx && y === points.R1.cy);
    assert.ok(tap && layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === tap[0] && x2 === x1 && y1 === tap[1] && y2 === points.R3.cy));
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        Math.abs(x1 - (points.X1.cx - 52)) < 0.01 && x2 < x1 && y1 === y2 && y1 < points.X1.cy));
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === points.R2.cx && x2 === x1 && y1 < points.X1.cy && y2 === points.X1.cy));
    assert.match(renderCircuit(source), />X1 OPAMP<\/tspan>/);
    const direct = source.replace('R1 src in 10k\n', '').replace('X1 in out', 'X1 src out')
        .replace('R2 out 0 100\nR3 src ref 10k\nR4 ref 0 100\n', '');
    assert.deepEqual(parseCircuit(direct).layout.components.map(c => c.name), ['X1', 'V1']);
});

test('参数化单极点运放忽略参数并正确绘制非反相接法', () => {
    const source = `.subckt OPAMP vp vn out params: AOL=100k GBW=10Meg ROUT=10
    E1 n1 0 vp vn {AOL}
    R1 n1 n2 1k
    C1 n2 0 {AOL/(6.283185307*1k*GBW)}
    E2 n3 0 n2 0 1
    R2 n3 out {ROUT}
.ends OPAMP
V1 in 0 DC 0 SIN(0 100m 1k) AC 1
R1 vn 0 1k
R2 vn out 9k
X1 in vn out OPAMP AOL=100k GBW=10Meg
.control
    tran 1u 3m
    plot v(in) v(out)
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    assert.deepEqual(netlist.components.find(c => c.name === 'X1').pins, [
        { name: 'vp', net: 'in' }, { name: 'vn', net: 'vn' }, { name: 'out', net: 'out' }
    ]);
    assert.deepEqual(layout.components.map(c => c.name), ['X1', 'V1', 'R1', 'R2']);
    const points = Object.fromEntries(layout.components.map(c => [c.name, c]));
    const inputPinX = points.X1.cx - 52;
    const plusWire = layout.wires.find(([x1, y1, x2, y2]) =>
        x1 === points.V1.cx && x2 === inputPinX && y1 === y2);
    assert.ok(plusWire && plusWire[1] < points.X1.cy);
    const minusWire = layout.wires.find(([x1, y1, x2, y2]) =>
        x1 === points.R1.cx && x2 === inputPinX && y1 === y2);
    assert.ok(minusWire && minusWire[1] > points.X1.cy);
    assert.equal(points.V1.cx, Math.min(...layout.components.map(c => c.cx)));
    assert.ok(layout.wires.every(([x1, , x2]) => x1 >= points.V1.cx && x2 >= points.V1.cx));
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === points.R1.cx && x2 === x1 && y1 > points.R1.cy && y2 === layout.ground.y));
    assert.ok(points.R2.cy > minusWire[1]);
    assert.match(renderCircuit(source), /data-kind="OPAMP" transform="rotate\(0\) scale\(1 -1\)"/);
    const differentValues = source.replace('params: AOL=100k GBW=10Meg ROUT=10', 'AOL = 200k GBW = 20Meg ROUT = 20')
        .replace('OPAMP AOL=100k GBW=10Meg\n', 'OPAMP params: AOL = 300k\n+ GBW=30Meg\n');
    assert.deepEqual(parseCircuit(differentValues).layout, layout);
    assert.match(renderCircuit(source), />X1 OPAMP<\/tspan>/);

    const directOutput = source.replace(' GBW=10Meg ROUT=10', ' GBW=10Meg')
        .replace('E2 n3 0 n2 0 1\n    R2 n3 out {ROUT}', 'E2 out 0 n2 0 1')
        .replace('DC 0 SIN(0 100m 1k) AC 1', 'PULSE(0 100m 1u 1n 1n 5u 10u)')
        .replace('X1 in vn out OPAMP AOL=100k GBW=10Meg', 'X1 in vn out OPAMP');
    assert.deepEqual(parseCircuit(directOutput).netlist.components.find(c => c.name === 'X1'),
        netlist.components.find(c => c.name === 'X1'));
    assert.match(renderCircuit(directOutput), />X1 OPAMP<\/tspan>/);
    assert.match(renderCircuit(directOutput), />V1 PULSE<\/tspan>/);
    const loadedLayout = parseCircuit(directOutput.replace('.control', 'RL out 0 10k\n.control')).layout;
    const load = loadedLayout.components.find(c => c.name === 'RL');
    const feedback = loadedLayout.components.find(c => c.name === 'R2');
    assert.ok(loadedLayout.dots.some(([x, y]) => x === load.cx && y === feedback.cy));
    assert.ok(loadedLayout.wires.some(([x1, y1, x2, y2]) =>
        x1 === load.cx && x2 === x1 && y1 === feedback.cy && y2 === load.cy - 26));
    assert.throws(() => parseCircuit(directOutput.replace('C1 n2 0', 'C1 n2 vp')), /不符合.*单极点/);
});

test('MP1584 按降压电路布局，引脚按端口顺序连接到正确的外围节点', () => {
    const model = `.subckt MP1584 vin en freq gnd bst sw fb comp
+ params: FSW=1Meg VREF=0.8
VOSC ramp gnd PULSE(0 1 0
+ {0.99/FSW} {0.005/FSW} {0.005/FSW} {1/FSW})
BEN enable gnd V={(V(en,gnd)>1.5)*(V(vin,gnd)>5)}
BERR gnd ctrl I={V(enable,gnd)*300u*
+ (VREF-V(fb,gnd))}
S1 vin sw pwm gnd SWMOD
.model SWMOD SW(RON=0.15 ROFF=100Meg
+ VT=0.5 VH=0)
.ends MP1584`;
    const instance = `XU1 in en freq 0 bst sw sense comp mp1584
+ FSW={FSW}`;
    const source = `.param FSW=1Meg
${model}
V1 in 0 24
R1 in en 100k
R2 freq 0 100k
${instance}
C1 bst sw 100n
D1 0 sw SS34
C12 comp ncomp 150p
R3 ncomp 0 100k
L1 sw out 15u
R6 out sense 301k
R7 sense 0 40.2k
RL out 0 10
.control
    tran 50n 30m
.endc
.end`;
    const { layout, netlist } = parseCircuit(source);
    const chip = netlist.components.find(c => c.name === 'XU1');
    assert.equal(chip.kind, 'X');
    assert.equal(chip.model, 'MP1584');
    assert.deepEqual(chip.pins, [
        { name: 'vin', net: 'in' }, { name: 'en', net: 'en' },
        { name: 'freq', net: 'freq' }, { name: 'GND', net: 'GND' },
        { name: 'bst', net: 'bst' }, { name: 'sw', net: 'sw' },
        { name: 'fb', net: 'sense' }, { name: 'comp', net: 'comp' }
    ]);
    assert.deepEqual(netlist.nets.find(net => net.name === 'sense').pins, ['R6.2', 'R7.1', 'XU1.fb']);
    assert.deepEqual(layout.components.map(c => c.name).sort(), ['C1', 'C12', 'D1', 'L1', 'R1', 'R2', 'R3', 'R6', 'R7', 'RL', 'V1', 'XU1']);
    const connections = new Map();
    for (const [x1, y1, x2, y2] of layout.wires) {
        const junctions = layout.dots.filter(([x, y]) =>
            x >= Math.min(x1, x2) && x <= Math.max(x1, x2) &&
            y >= Math.min(y1, y2) && y <= Math.max(y1, y2));
        const points = [[x1, y1], [x2, y2], ...junctions].map(point => point.join(','));
        for (const point of points) {
            if (!connections.has(point)) connections.set(point, []);
            connections.get(point).push(...points);
        }
    }
    const symbol = layout.components.find(c => c.name === 'XU1');
    const { bodyWidth, bodyHeight } = symbol;
    assert.deepEqual(symbol.pins.filter(pin => pin.x === -bodyWidth / 2).map(pin => pin.name), ['vin', 'en', 'freq']);
    assert.deepEqual(symbol.pins.filter(pin => pin.x === bodyWidth / 2).map(pin => pin.name), ['bst', 'sw', 'fb', 'comp']);
    assert.deepEqual(symbol.pins.filter(pin => pin.y === bodyHeight / 2).map(pin => pin.name), ['GND']);
    const positions = Object.fromEntries(layout.components.map(part => [part.name, part]));
    assert.ok(positions.V1.cx < symbol.cx && symbol.cx < positions.L1.cx && positions.L1.cx < positions.RL.cx);
    assert.equal(positions.L1.cy, symbol.cy + symbol.pins.find(pin => pin.name === 'sw').y);
    const pins = symbol.pins.map(pin => ({ ...pin, point: `${symbol.cx + pin.x},${symbol.cy + pin.y}` }));
    for (const pin of pins) {
        const visited = new Set([pin.point]);
        for (const point of visited) for (const next of connections.get(point) ?? []) visited.add(next);
        const label = layout.labels.find(label => label.text === pin.net);
        const target = pin.net === 'GND'
            ? `${layout.ground.x},${layout.ground.y}` : `${label.x - 10},${label.y - 22}`;
        assert.ok(visited.has(target), `${pin.name} 应连到 ${pin.net}`);
        assert.ok(pins.every(other => other.net === pin.net || !visited.has(other.point)), `${pin.name} 不应与其他网络短接`);
    }
    const svg = renderCircuit(source);
    assert.match(svg, /data-name="XU1"><g data-kind="X"/);
    assert.match(svg, />fb<\/text>/);
    assert.doesNotMatch(svg, /data-name="(?:BEN|BERR|S1)"/);
    assert.ok(parseCircuit(`${model}\n${instance}`).layout.ground);
    assert.throws(() => parseCircuit(model), /第 5 行.*行为源 BEN/);
    assert.throws(() => parseCircuit(source.replace('sense comp mp1584', 'sense mp1584')), /端口数不匹配/);

    const renamedPorts = { vin: 'p1', en: 'p2', freq: 'p3', gnd: 'p4', bst: 'p5', sw: 'p6', fb: 'p7', comp: 'p8' };
    const renamedModel = model.replace(/MP1584/g, 'U_DEMO')
        .replace(/\b(?:vin|en|freq|gnd|bst|sw|fb|comp)\b/g, name => renamedPorts[name])
        .replace('p1 p2 p3 p4 p5 p6 p7 p8', 'p8 p7 p6 p5 p4 p3 p2 p1');
    const renamed = source.replace(model, renamedModel)
        .replace(instance, 'XU1 comp sense sw bst 0 freq en in U_DEMO');
    const renamedLayout = parseCircuit(renamed).layout;
    assert.deepEqual(renamedLayout.wires, layout.wires);
    assert.deepEqual(renamedLayout.components.find(c => c.name === 'XU1').pins.map(pin => pin.name),
        ['p1', 'p2', 'p3', 'p5', 'p6', 'p7', 'p8', 'p4']);

    const withoutBootstrap = parseCircuit(source.replace('C1 bst sw 100n\n', '')).layout;
    const generic = withoutBootstrap.components.find(c => c.name === 'XU1');
    assert.ok(generic.pins.every(pin => pin.y === generic.bodyHeight / 2));
});

test('五端降压子电路按外围连线布局，无需电路型号或约定引脚名', () => {
    const source = `.subckt DEMO p3 p5 p1 p4 p2
B1 p3 p4 V={V(p1,p4)}
.ends DEMO
V7 n1 0 12
C3 n2 n3 100n
D2 0 n2 SS34
L2 n2 n6 10u
R4 n6 n5 200k
R5 n5 0 50k
C4 n6 0 22u
X7 n2 n5 n1 0 n3 DEMO`;
    const { layout } = parseCircuit(source);
    const parts = Object.fromEntries(layout.components.map(part => [part.name, part]));
    const { pins, bodyWidth, bodyHeight, cx, cy } = parts.X7;
    assert.equal(pins[0].name, 'p1');
    assert.equal(pins[0].x, -bodyWidth / 2);
    assert.deepEqual(pins.filter(pin => pin.x === bodyWidth / 2).map(pin => pin.name), ['p2', 'p3', 'p5']);
    assert.deepEqual(pins.filter(pin => pin.y === bodyHeight / 2).map(pin => pin.name), ['p4']);
    assert.ok(parts.V7.cx < cx && cx < parts.L2.cx && parts.L2.cx < parts.C4.cx);
    assert.equal(cy + pins.find(pin => pin.name === 'p3').y, parts.L2.cy);
});

test('层级驱动器与六个单二极管子电路可同时渲染，保留端口极性和测流源', () => {
    const channels = Array.from({ length: 6 }, (_, i) => `X${i + 1} ci en ldk vdd gnd HG30_CH GM={GM}`);
    const leds = Array.from({ length: 6 }, (_, i) =>
        `XLED${i + 6} nk${i + 6} vled DIODE_CELL\nVS${i + 6} nk${i + 6} ldk DC 0`);
    const source = `IC-HG30 Six Channel LED Driver
.param GM=0.35
.subckt DIODE_CELL k a
    D1 a k LEDMOD
    .model LEDMOD D(IS=2.2e-15
    + N=3)
.ends DIODE_CELL
.subckt IC_HG30 ci en ldk vdd gnd params: GM=0.35
${channels.join('\n')}
.ends IC_HG30
.subckt HG30_CH ci en ldk vdd gnd params: GM=0.35
    B1 cmd gnd V={
    + max(0,V(ci,gnd))
    + }
    B2 ldk gnd I={V(cmd,gnd)*GM}
.ends HG30_CH
V1 dac 0 DC 1
R17 dac ci 33
R19 ci 0 10k
V2 pwm 0 PULSE(0 3.3 100n 1n 1n 500n 1u)
R20 pwm en 33
R21 en 0 10k
V3 vcc 0 DC 5
L2 vcc vdd 350n
C29 vdd 0 100n
V4 vled 0 DC 6.79
D3 ldk vled D4148
XU12 ci en ldk vdd 0 IC_HG30 GM={GM}
${leds.join('\n')}
.end`;
    const { title, layout, netlist } = parseCircuit(source);
    assert.equal(title, 'IC-HG30 Six Channel LED Driver');
    assert.equal(layout.components.length, 24);
    assert.deepEqual(netlist.components.find(c => c.name === 'XLED6'), {
        name: 'XLED6', kind: 'D', value: 'DIODE_CELL', model: 'DIODE_CELL',
        pins: [{ name: 'k', net: 'nk6' }, { name: 'a', net: 'vled' }]
    });
    assert.deepEqual(netlist.nets.find(net => net.name === 'nk6').pins, ['VS6.1', 'XLED6.k']);
    assert.deepEqual(netlist.nets.find(net => net.name === 'ldk').pins,
        ['D3.1', 'VS10.2', 'VS11.2', 'VS6.2', 'VS7.2', 'VS8.2', 'VS9.2', 'XU12.ldk']);
    assert.equal(netlist.components.find(c => c.name === 'XU12').kind, 'X');
    const parts = Object.fromEntries(layout.components.map(part => [part.name, part]));
    const driver = parts.XU12;
    assert.deepEqual(driver.pins.filter(pin => pin.x === -driver.bodyWidth / 2).map(pin => pin.name), ['ci', 'en']);
    assert.equal(driver.pins.find(pin => pin.name === 'vdd').y, -driver.bodyHeight / 2);
    for (let i = 6; i <= 11; i++) {
        const led = parts[`XLED${i}`], probe = parts[`VS${i}`];
        assert.ok(led.cx > driver.cx && led.cy < probe.cy);
        assert.equal(led.angle, 90);
        assert.equal(led.cx, probe.cx);
        assert.equal(led.cy, parts.XLED6.cy);
    }
    assert.equal(parts.D3.angle, 270);
    const svg = renderCircuit(source);
    assert.equal((svg.match(/data-name="XLED\d+"><g data-kind="D"/g) ?? []).length, 6);
    assert.doesNotMatch(svg, /data-name="(?:X[1-6]|B[12])"/);

    assert.throws(() => parseCircuit(source.replace(channels[0], channels[0].replace('HG30_CH', 'UNKNOWN'))),
        /X1 引用了未定义的子电路 UNKNOWN/);
    assert.throws(() => parseCircuit(source.replace(channels[0], channels[0].replace('ldk vdd', 'ldk'))),
        /X1 的节点数.*端口数不匹配/);
    assert.throws(() => parseCircuit(source.replace(channels[0], channels[0].replace('HG30_CH', 'IC_HG30'))),
        /X1 递归调用了子电路 IC_HG30/);
    assert.equal(parseCircuit('D1 in out D4148 OFF\n.model D4148 D\nV1 in 0 5\nR1 out 0 1k').title, '');
});

test('独立 .subckt 渲染内部器件，VSS 以普通端口接到底部母线', () => {
    const source = `.subckt dut VSS Vop Von
C Von VSS 10p
L Von VSS 100n
R net0 Von 1k
R1 net0 Vop 1k
R2 Vop vss 1k
R3 Von VSS 1k
Vi net0 VSS DC 0 ac=1
.ends dut`;
    const diagram = parseCircuit(source);
    assert.deepEqual(diagram.subcircuit, { name: 'dut', ports: ['VSS', 'Vop', 'Von'] });
    assert.deepEqual(diagram.layout.components.map(component => component.name).sort(), ['C', 'L', 'R', 'R1', 'R2', 'R3', 'Vi']);
    assert.equal(diagram.layout.ground, undefined);
    const { name, x, y } = diagram.layout.referencePort;
    assert.equal(name, 'VSS');
    assert.ok(diagram.layout.wires.some(([x1, y1, x2, y2]) => x1 === x && x2 === x && y1 < y && y2 === y));
    const svg = renderCircuit(source);
    assert.match(svg, /<title>dut<\/title>/);
    for (const port of ['VSS', 'Vop', 'Von']) assert.ok(svg.includes(`>${port}</text>`));
    assert.match(svg, />C 10 pF<\/tspan>/);
    assert.ok(diagram.netlist.nets.find(net => net.name === 'VSS').pins.includes('R2.2'));
    assert.ok(!diagram.netlist.nets.some(net => net.name === 'GND'));
});

test('子电路优先使用接地节点，并报告无效的定义边界', () => {
    const source = '.subckt dut VSS out\nR1 VSS out 1k\nR2 out 0 1k\n.ends';
    const { layout } = parseCircuit(source);
    assert.ok(layout.ground);
    assert.equal(layout.referencePort, undefined);
    assert.ok(layout.labels.some(label => label.text === 'VSS'));
    assert.equal(parseCircuit('.subckt dut return out\nR1 out return 1k\n.ends').layout.referencePort.name, 'return');
    assert.throws(() => parseCircuit(source.replace('.ends', '.ends other')), /第 4 行.*应结束子电路 dut/);
    assert.throws(() => parseCircuit(source.replace('.ends', '')), /第 1 行.*缺少 .ends/);
    assert.throws(() => parseCircuit(`${source}\n${source}`), /第 5 行.*dut.*重复/);
    assert.throws(() => parseCircuit('.subckt dut a b\nX1 a b child\n.ends'), /第 2 行.*X1.*未定义.*child/);
});

test('元器件图符采用 KiCad 默认几何风格', () => {
    const svg = renderCircuit('V1 in 0 5\nR1 in a 1k\nC1 a b 1u\nL1 b c 1m\nD1 c 0 1N4148');
    assert.match(svg, /<rect x="-17.333" y="-6.933" width="34.667" height="13.867"\/>/);
    assert.match(svg, /stroke-width="4.2"/);
    assert.match(svg, /<circle cx="0" cy="0" r="17.333"\/>/);
    assert.match(svg, /M0 0v8.67h8.67L0 17.33L-8.67 8.67H0/);
    assert.match(svg, /stroke="#009600"/);
    assert.match(svg, /stroke="#840000"/);
    assert.match(svg, /fill="#FFFFC2"/);
    assert.match(svg, /fill="#006464"/);
    assert.match(svg, /fill="#F5F4EF"/);
});

test('spice.md 中的 SPICE 电路全部可以正常渲染', () => {
    const source = readFileSync(new URL('../spice.md', import.meta.url), 'utf8');
    const blocks = [...source.matchAll(/^```spice[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)].map(match => match[1]);
    assert.ok(blocks.length >= 10);
    for (const block of blocks) {
        const svg = renderCircuit(block);
        assert.match(svg, /<svg xmlns=/);
        assert.ok(svg.includes('data-kind='));
        const labels = [...svg.matchAll(/<tspan\b[^>]*>([^<]*)<\/tspan>/g)].map(match => match[1]);
        const { layout } = parseCircuit(block);
        assert.deepEqual(labels, layout.components.map(({ name, kind, value }) =>
            escapeXml(kind === 'OPAMP' ? value : `${name} ${value}`)));
        if (/设计电压增益为 10 的同相放大器|观察同相放大器的阶跃响应/.test(block)) {
            const input = layout.components.find(c => c.name === 'V1');
            assert.equal(input.cx, Math.min(...layout.components.map(c => c.cx)));
            assert.match(svg, /data-kind="OPAMP" transform="rotate\(0\) scale\(1 -1\)"/);
        }
    }
});

test('BJT 开关、分压偏置、共射旁路与射极跟随器保留全部器件', () => {
    const text = readFileSync(new URL('../spice.md', import.meta.url), 'utf8');
    const blocks = [...text.matchAll(/^```spice[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)].map(match => match[1]);
    const cases = ['观察 NPN 低侧开关', '求分压偏置 BJT', '比较带射极旁路电容', '观察射极跟随器'];
    for (const marker of cases) {
        const block = blocks.find(item => item.includes(marker));
        const { layout, netlist } = parseCircuit(block);
        assert.deepEqual(layout.components.map(component => component.name).sort(),
            netlist.components.map(component => component.name).sort(), marker);
        assert.equal(layout.components.find(component => component.name === 'Q1').kind, 'NPN');
    }
    const switchLayout = parseCircuit(blocks.find(item => item.includes('观察 NPN 低侧开关'))).layout;
    assert.equal(switchLayout.components.find(component => component.name === 'V1').cx,
        Math.min(...switchLayout.components.map(component => component.cx)));
    const bypass = parseCircuit(blocks.find(item => item.includes('比较带射极旁路电容'))).layout;
    const ce = bypass.components.find(component => component.name === 'CE');
    const bypassQ = bypass.components.find(component => component.name === 'Q1');
    const emitterX = bypassQ.cx + 17.33, emitterY = bypassQ.cy + 34.67;
    assert.equal(ce.angle, 90);
    assert.ok(bypass.wires.some(([x1, y1, x2, y2]) =>
        x1 === emitterX && y1 === emitterY && x2 === ce.cx && y2 === emitterY));
    assert.ok(bypass.wires.some(([x1, y1, x2, y2]) =>
        x1 === ce.cx && y1 === emitterY && x2 === ce.cx && y2 === ce.cy - 26));
    const follower = parseCircuit(blocks.find(item => item.includes('观察射极跟随器'))).layout;
    const followerQ = follower.components.find(component => component.name === 'Q1');
    assert.ok(follower.wires.some(([x1, y1, x2, y2]) =>
        x1 === followerQ.cx + 17.33 && x2 === x1 && y1 < followerQ.cy && y2 === followerQ.cy - 34.67));
});

test('RLC 和专用布局保留原有标注与符号', () => {
    const rlc = renderCircuit('V1 in 0 AC 1\nL1 in n1 10m\nC1 n1 out 100n\nR1 out 0 100');
    assert.match(rlc, />V1 AC 1 V<\/tspan>/);
    assert.match(rlc, />L1 10 mH<\/tspan>/);
    assert.match(rlc, />C1 100 nF<\/tspan>/);
    assert.match(rlc, />R1 100 Ω<\/tspan>/);
    const bridge = parseCircuit(`V1 acp acn SIN(0 12 50)
Rref acn 0 100Meg
D1 acp out DRECT
D2 acn out DRECT
D3 0 acp DRECT
D4 0 acn DRECT
C1 out 0 470u
R1 out 0 1k`);
    assert.equal(bridge.layout.components.filter(c => c.kind === 'D').length, 4);
    assert.ok(bridge.layout.components.filter(c => c.kind === 'D').every(c => c.angle % 90 !== 0));
    const transistor = `VCC vcc 0 12
V1 in 0 SIN(0 10m 1k)
CIN in b 10u
R1 vcc b 47k
R2 b 0 10k
RC vcc c 3.3k
RE e 0 1k
Q1 c b e QN
COUT c out 10u
RL out 0 10k`;
    const bjt = parseCircuit(transistor);
    assert.equal(bjt.layout.components.find(c => c.name === 'Q1').kind, 'NPN');
    assert.equal(bjt.layout.labels.filter(label => label.text === 'vcc').length, 1);
    const mos = parseCircuit(transistor.replaceAll('vcc', 'vdd').replace('Q1 c b e QN', 'M1 c b e e MN'));
    assert.equal(mos.layout.components.find(c => c.name === 'M1').kind, 'NMOS');
    assert.equal(mos.layout.labels.filter(label => label.text === 'vdd').length, 1);
    const controlledSource = `V1 in 0 AC 1
RIN in inv 10k
RF out inv 100k
E1 raw 0 0 inv 100k
RP raw pole 1k
CP pole 0 15.915u
E2 out 0 pole 0 1
RL out 0 10k`;
    const controlled = parseCircuit(controlledSource);
    const filter = '# RC low pass filter\nV1 in 0 AC 1\nR1 in out 1k\nC1 out 0 100n';
    assert.equal(parseCircuit(filter).comments[0], 'RC low pass filter');
    assert.equal(parseCircuit(filter).layout.captions[0].text, 'RC low pass filter');
    assert.match(renderCircuit(filter), />RC low pass filter<\/text>/);
    assert.deepEqual(controlled.layout.components.filter(c => c.kind === 'OPAMP').map(c => c.name), ['OPAMP']);
    assert.deepEqual(buildNetlist(controlledSource).components.map(c => c.name), ['V1', 'RIN', 'RF', 'E1', 'RP', 'CP', 'E2', 'RL']);
});

test('两节点超节点的浮置电压源水平跨接，节点标签位于支路上方', () => {
    const source = `I1 0 v1 DC 4
R1 v1 0 2
V1 v1 v2 DC 5
R2 v2 0 3`;
    const { layout } = parseCircuit(source);
    const points = Object.fromEntries(layout.components.map(point => [point.name, point]));
    const v2 = layout.labels.find(label => label.text === 'v2');
    assert.equal(points.V1.angle, 0);
    assert.equal(points.R2.angle, 90);
    assert.ok(points.R1.cx < points.V1.cx && points.V1.cx < points.R2.cx);
    assert.equal(v2.x - 10, points.R2.cx);
    assert.ok(v2.y < points.V1.cy && points.V1.cy < points.R2.cy);
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 > points.V1.cx && x2 === points.R2.cx && y1 === points.V1.cy && y2 === y1));
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === points.R2.cx && x2 === x1 && y1 === points.V1.cy && y2 < points.R2.cy));
    const reversed = parseCircuit(source.replace('V1 v1 v2', 'V1 v2 v1'));
    assert.equal(reversed.layout.components.find(point => point.name === 'V1').angle, 180);
});

test('非串并联二端网络回退到通用布局，无接地支路的节点不落地', () => {
    const source = `V1 n1 0 DC 30
R1 n1 n2 5
R2 n2 0 4
R3 n2 n3 1
R4 n1 n3 3
R5 n3 n4 2
V2 n4 0 DC 15
.control
    op
    let i3 = @r4[i]
    print i3
.endc
.end`;
    const { layout } = parseCircuit(source);
    const points = Object.fromEntries(layout.components.map(point => [point.name, point]));
    assert.deepEqual(Object.keys(points).sort(), ['R1', 'R2', 'R3', 'R4', 'R5', 'V1', 'V2']);
    assert.equal(points.R3.cy, points.R5.cy);
    assert.ok(points.R4.cy < points.R3.cy);
    const junctionX = layout.labels.find(label => label.text === 'n3').x - 10;
    assert.ok(layout.dots.some(([x, y]) => x === junctionX && y === points.R3.cy));
    assert.ok(layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === junctionX && x2 === junctionX && y1 === points.R3.cy && y2 === points.R4.cy));
    assert.ok(!layout.wires.some(([x1, y1, x2, y2]) =>
        x1 === junctionX && x2 === junctionX && Math.max(y1, y2) > points.R3.cy));
    assert.equal(points.V1.angle, 90);
    assert.equal(points.V2.angle, 90);
});

test('单层二端网络按节点对分组，组内支路按网表顺序排列', () => {
    const source = `* 3.2 For the circuit in Fig. 3.51, obtain v1 and v2.

* Resistors
R1  V1  0   10
R2  V1  0   5
R3  V2  0   4
R4  V1  V2  2

* Independent Current Sources
* 6 A source: arrow points from V1 to V2
I1  V1  V2  DC 6

* 3 A source: arrow points upward from ground (0) to V2
I2  0   V2  DC 3

.OP
.END`;
    const { layout, comments } = parseCircuit(source);
    assert.deepEqual(comments, ['3.2 For the circuit in Fig. 3.51, obtain v1 and v2.']);
    assert.deepEqual(layout.captions.map(c => c.text), ['3.2 For the circuit in Fig. 3.51, obtain v1 and v2.']);
    const comp = name => layout.components.find(c => c.name === name);
    const columns = ['R1', 'R2', 'R3', 'I2'].map(name => comp(name));
    assert.ok(columns.every(c => c.angle % 180 === 90));
    assert.ok(columns[0].cx < columns[1].cx && columns[1].cx < columns[2].cx && columns[2].cx < columns[3].cx);
    assert.equal(new Set(columns.map(c => c.cy)).size, 1);
    assert.equal(comp('R4').angle, 0);
    assert.equal(comp('I1').angle, 0);
    assert.ok(comp('I1').cy < comp('R4').cy && comp('R4').cy < comp('R1').cy);
    assert.equal(comp('R4').cx, comp('I1').cx);
    assert.ok(comp('R2').cx < comp('R4').cx && comp('R4').cx < comp('R3').cx);
    for (const name of ['R2', 'R3']) {
        const x = comp(name).cx;
        assert.ok(layout.dots.some(([dotX, dotY]) => dotX === x && dotY === comp('R4').cy));
        assert.ok(layout.wires.some(([x1, y1, x2, y2]) => x1 === x && x2 === x &&
            y1 === comp('R4').cy && y2 === comp('I1').cy));
    }
    assert.equal(comp('I2').angle, 270);
    assert.deepEqual(layout.labels.map(l => l.text), ['V1', 'V2']);
    assert.ok(layout.ground);
    const statements = source.split('\n').filter(line => /^[RI]/.test(line));
    const reversed = `* ${comments[0]}\n\n${statements.reverse().join('\n')}\n.end`;
    const reversedLayout = parseCircuit(reversed).layout;
    const reversedComp = name => reversedLayout.components.find(c => c.name === name);
    assert.deepEqual([...reversedLayout.components]
        .filter(c => c.angle % 180 === 90)
        .sort((a, b) => a.cx - b.cx)
        .map(c => c.name), ['I2', 'R3', 'R2', 'R1']);
    assert.ok(reversedComp('R4').cy < reversedComp('I1').cy);
    assert.equal(reversedComp('I1').angle, 180);
    assert.match(renderCircuit(source), />R4 2 Ω<\/tspan>/);
    assert.match(renderCircuit(source), />I1 6 A<\/tspan>/);
    assert.match(renderCircuit(source), />3\.2 For the circuit in Fig\. 3\.51, obtain v1 and v2\.<\/text>/);
    assert.doesNotMatch(renderCircuit(source), />Resistors<\/text>/);
});

test('二端布局优先将输入源放在左侧、输出负载放在右侧', () => {
    const cases = [
        // 行列布局：先写输出，仍按输入、输出排布。
        ['Cload out 0 100n\nR1 in out 1k\nV1 in 0 5', ['V1', 'R1', 'Cload']],
        // 无专用节点名时，唯一接地电压源也优先放左侧。
        ['R2 z 0 2k\nR1 a z 1k\nV1 a 0 5', ['V1', 'R1', 'R2']],
        // 共用一对节点的支路，有明确的源和负载时也按角色排列。
        ['Rload a 0 1k\nR1 a 0 2k\nV1 a 0 5', ['V1', 'R1', 'Rload']],
        // 多层串并联布局：电源支路不受元件声明顺序影响。
        ['Rload out 0 1k\nC1 mid out 100n\nR1 a mid 1k\nV1 a 0 5', ['V1', 'R1', 'C1', 'Rload']]
    ];
    for (const [source, expected] of cases) {
        const { layout } = parseCircuit(source);
        assert.deepEqual([...layout.components].sort((a, b) => a.cx - b.cx).map(c => c.name), expected);
    }
});

test('共用同一对节点时，未明确的支路保持网表顺序', () => {
    const { layout } = parseCircuit(`I1   0   vo  DC 8
R1   vo  0   10
R2   vo  0   20
R3   vo  0   30
I2   vo  0   DC 20
R4   vo  0   60
.end`);
    const branches = [...layout.components].sort((a, b) => a.cx - b.cx);
    assert.deepEqual(branches.map(c => c.name), ['I1', 'R1', 'R2', 'R3', 'I2', 'R4']);
    assert.equal(branches[0].angle, 270);
    assert.equal(branches[4].angle, 90);
    assert.equal(new Set(branches.map(c => c.cy)).size, 1);
});

test('相离并联支路共用轨道，隐藏节点名时仍标记直连分叉', () => {
    const { layout } = parseCircuit(`R1 _a 0 1
R2 _b 0 1
R3 _c 0 1
R4 _d 0 1
R5 _a _b 1
R6 _a _b 2
R7 _b _c 1
R8 _c _d 1
R9 _c _d 2
R10 _a _d 3`);
    const comp = name => layout.components.find(point => point.name === name);
    assert.equal(comp('R6').cy, comp('R9').cy);
    assert.ok(comp('R10').cy < comp('R6').cy);
    assert.equal(comp('R7').cy, comp('R5').cy);
    assert.ok(layout.dots.some(([x, y]) => x === comp('R2').cx && y === comp('R7').cy));
    assert.deepEqual(layout.labels, []);
});
