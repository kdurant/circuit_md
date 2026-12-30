import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import installCircuit, { buildNetlist, parseCircuit, renderCircuit } from '../src/index.js';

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
    assert.throws(() => renderCircuit('V1 in 0 5\n.subckt foo a b\n.ends'), /第 2 行.*暂不支持.*subckt/);
    assert.throws(() => renderCircuit('.op\n.end'), /SPICE 网表中没有可绘制的元件/);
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

test('verify.md 中的 SPICE 电路全部可以正常渲染', () => {
    const source = readFileSync(new URL('../verify.md', import.meta.url), 'utf8');
    const blocks = [...source.matchAll(/```spice\n([\s\S]*?)```/g)].map(match => match[1]);
    assert.ok(blocks.length >= 10);
    for (const block of blocks) {
        const svg = renderCircuit(block);
        assert.match(svg, /<svg xmlns=/);
        assert.ok(svg.includes('data-kind='));
    }
    const bridge = parseCircuit(blocks[6]);
    assert.equal(bridge.layout.components.filter(c => c.kind === 'D').length, 4);
    const bjt = parseCircuit(blocks[7]);
    assert.equal(bjt.layout.components.find(c => c.name === 'Q1').kind, 'NPN');
    const mos = parseCircuit(blocks[8]);
    assert.equal(mos.layout.components.find(c => c.name === 'M1').kind, 'NMOS');
    const controlled = parseCircuit(blocks[9]);
    assert.equal(parseCircuit(blocks[5]).comments[0], 'RC low pass filter');
    assert.equal(parseCircuit(blocks[5]).layout.captions[0].text, 'RC low pass filter');
    assert.match(renderCircuit(blocks[5]), />RC low pass filter<\/text>/);
    assert.deepEqual(controlled.layout.components.filter(c => c.kind === 'OPAMP').map(c => c.name), ['OPAMP']);
    assert.deepEqual(buildNetlist(blocks[9]).components.map(c => c.name), ['V1', 'RIN', 'RF', 'E1', 'RP', 'CP', 'E2', 'RL']);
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

test('共用同一对节点的电流源与电阻从左到右保留网表顺序', () => {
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
