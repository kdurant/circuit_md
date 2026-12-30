import test from 'node:test';
import assert from 'node:assert/strict';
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
    assert.deepEqual(diagram.layout.components.map(c => c.value), ['5 V', '1 kΩ', '1 kΩ', '100 nF', '1 mH', '1N4148']);
    const svg = renderCircuit(ladder);
    assert.equal(svg.match(/data-kind="R"/g).length, 2);
    assert.match(svg, /100 nF/);
    assert.match(svg, /1 mH/);
    assert.match(svg, /1N4148/);
});

test('SPICE 语法错误和不支持的结构给出带行号的提示', () => {
    assert.throws(() => renderCircuit('R1 a b 1k'), /第 1 行.*接地节点/);
    assert.throws(() => renderCircuit('V1 in 0 5\nQ1 c b e 2N3904'), /第 2 行.*暂不支持.*Q1/);
    assert.throws(() => renderCircuit('V1 in 0 5\n.subckt foo a b\n.ends'), /第 2 行.*暂不支持.*subckt/);
    assert.throws(() => renderCircuit('.op\n.end'), /SPICE 网表中没有可绘制的元件/);
});
