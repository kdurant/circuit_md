import test from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import installCircuit, { parseCircuit, renderCircuit } from '../src/index.js';

test('支路复用节点，多个接地符号各自定位', () => {
    const source = 'R1[R, 1k]\nL1[L, 10 mH]\nC1[C, 1µF]\nC2[C, 2µF]\nIN--R1--A--L1--OUT\nA|C1|GND\nOUT|C2|GND';
    const { points } = parseCircuit(source);
    assert.equal(points.find(p => p.name === 'A').ports.size, 3);
    assert.equal(points.filter(p => p.name === 'GND').length, 2);
    assert.match(renderCircuit(source), /10 mH<\/tspan>/);
});

test('闭合回路可从任意支路开始描述', () => {
    const source = 'V1[V, 5V]\nR1[R, 330Ω]\nD1[D, 1N4148]\nN--B--K\nP|V1|N\nP--R1--A\nA|D1|K';
    assert.match(renderCircuit(source), /rotate\(90\)/);
    assert.throws(() => renderCircuit(source.replace('N--B--K', 'N--K')), /位置冲突/);
});

test('拒绝错误语法、重复位号、重叠连线', () => {
    for (const source of ['[', 'A--B[', 'A--Q1[NPN, 2N3904]--B', 'R1[R, 1k]\nA--R1||B', 'A--A',
        'A--B\nA--C', 'A--B|C\nA|D--E']) {
        assert.throws(() => renderCircuit(source), SyntaxError, source);
    }
});

test('转弯无需命名节点，沿入线方向放置元件，拐角不显示圆点或网络名', () => {
    const source = 'layout manual\nR1[R, 1kΩ]\nC1[C, 100nF]\nVIN -- R1 | C1 | GND';
    const diagram = parseCircuit(source);
    assert.deepEqual(diagram.points.map(p => [p.x, p.y]), [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]);
    assert.deepEqual(diagram.netlist.nets.find(net => net.pins.length === 2).pins, ['C1.1', 'R1.2']);
    assert.deepEqual(parseCircuit(source, { layout: 'auto' }).netlist, diagram.netlist);
    const svg = renderCircuit(source);
    assert.equal(svg.match(/<circle/g).length, 1);
    assert.doesNotMatch(svg, /N\$/);
});

test('支持连续转弯，末尾命名节点仍可跨行分支', () => {
    const source = 'R1[R, 1k]\nR2[R, 2k]\nC1[C, 100nF]\nVIN--R1|R2--C1|OUT\nOUT--LOAD\nOUT|TEST';
    const { points } = parseCircuit(source);
    assert.deepEqual(points.filter(p => p.kind).map(p => [p.name, p.vertical]), [
        ['R1', false], ['R2', true], ['C1', false]
    ]);
    assert.equal(points.find(p => p.name === 'OUT').ports.size, 3);
});

test('Markdown 保留普通代码块，转义参数和错误文本，错误后仍能渲染', () => {
    const md = new MarkdownIt().use(installCircuit);
    const html = md.render('```js\nx < 3\n```\n```circuit\nA--<svg/onload=alert(1)>\n```\n```circuit\nR1[R, <script>&]\nA--R1--B\n```');
    assert.match(html, /language-js">x &lt; 3/);
    assert.match(html, /circuit-error/);
    assert.match(html, /<svg xmlns=/);
    assert.match(html, /&lt;script&gt;&amp;<\/tspan>/);
    assert.doesNotMatch(html, /<script>|<svg\/onload/);
});

test('声明顺序、位号和引用必须一致', () => {
    for (const [source, reason] of [
        ['A--R1--B\nR1[R, 1k]', /第 1 行.*未声明/],
        ['A--B\nC1[C, 1µF]', /第 2 行.*连线之前/],
        ['R1[R, 1k]\nR1[R, 2k]', /重复声明/],
        ['A--R1[R, 1k]--B', /单独声明/],
        ['R1[R, 1k]\nA--R1--R1--B', /已连接/],
        ['U1[U, 芯片]', /不支持/],
        ['R1[1k]', /声明格式/],
        ['Q1[NPN:2N3904]', /声明格式/],
        ['R1[, 1k]', /声明格式/],
        ['R1[R, 1k, 2k]', /声明格式/],
        ['GND[R, 1k]', /接地符号/],
        ['R1[R, ]', /不能为空/]
    ]) assert.throws(() => parseCircuit(source), reason);
});

test('扩展双端元件支持串联及带分隔符的参数', () => {
    const names = ['CP1', 'LED1', 'PD1', 'ZD1', 'SD1', 'SW1', 'VAC1', 'I1', 'BAT1', 'F1', 'XTAL1'];
    const svg = renderCircuit(names.map(name => `${name}[${name.slice(0, -1)}, a | b -- c]`).join('\n') + `\nA--${names.join('--')}--B`);
    assert.equal(svg.match(/a \| b -- c/g).length, names.length * 2);
    assert.doesNotMatch(svg, /undefined|NaN/);
});

test('元件类型由声明决定，标签可自定义', () => {
    const source = 'X1[ ZD , 5.5V ]\nstatus_led[LED,红色]\nA--X1--status_led--B';
    const parts = parseCircuit(source).points.filter(p => p.kind);
    assert.deepEqual(parts.map(p => [p.name, p.kind, p.value]), [
        ['X1', 'ZD', '5.5V'], ['status_led', 'LED', '红色']
    ]);
});

test('各三端器件共用一个图符，按引脚方向连接', () => {
    for (const [declaration, kind, pins] of [
        ['Q1[NPN, 2N3904]', 'NPN', 'CBE'], ['Q1[PNP, 2N3906]', 'PNP', 'EBC'],
        ['M1[NMOS, 2N7000]', 'NMOS', 'DGS'], ['M1[PMOS, AO3401]', 'PMOS', 'SGD'],
        ['RV1[RV, 10k]', 'RV', 'AWB']
    ]) {
        const name = declaration.split('[')[0];
        const source = `${declaration}\nR1[R, 1k]\nVCC--R1--${name}.${pins[0]}\nIN--${name}.${pins[1]}\n${name}.${pins[2]}|GND`;
        const part = parseCircuit(source).points.find(p => p.name === name);
        assert.deepEqual(['up', 'left', 'down'].map(port => part.ports.get(port).name), ['R1', 'IN', 'GND']);
        assert.equal(renderCircuit(source).split(`data-kind="${kind}"`).length, 2);
    }
});

test('错误引脚和方向仍报错，漏接引脚仅警告', () => {
    assert.throws(() => parseCircuit('IN--Q1.B'), /未声明/);
    assert.throws(() => parseCircuit('Q1[NPN, 2N3904]\nIN--Q1.G'), /第 2 行.*引脚/);
    assert.throws(() => parseCircuit('Q1[NPN, 2N3904]\nQ1.C|GND'), /方向/);
    assert.match(parseCircuit('Q1[NPN, 2N3904]\nIN--Q1.B\nVCC|Q1.C').warnings[0].message, /Q1.E 尚未连接/);
    assert.throws(() => parseCircuit('Q1[NPN, 2N3904]\nIN--Q1.B\nA--Q1.B'), /重复接线/);
});

test('运放同相与反相输入分开布线，可从输出开始描述反馈回路', () => {
    const source = 'U1[OPAMP, LM358]\nU1.OUT -- OUT\nVIN -- U1.IN+\nFB -- U1.IN-\nFB | A -- B -- C\nOUT | D | C';
    const svg = renderCircuit(source);
    assert.match(svg, /data-kind="OPAMP"/);
    assert.throws(() => renderCircuit(source.replace('IN-', 'IN+')), /重复接线/);
    assert.throws(() => renderCircuit(source.replace('IN-', 'IN')), /指定引脚/);
});

test('四种受控源区分控制端、输出端，并检测漏接和错向', () => {
    const shapes = new Set();
    for (const kind of ['VCVS', 'VCCS', 'CCVS', 'CCCS']) {
        const source = `X1[${kind}, 2]\nA -- X1.CP\nB -- X1.CN\nOUT | X1.P\nX1.N | GND`;
        const part = parseCircuit(source).points.find(p => p.kind === kind);
        assert.deepEqual(['leftTop', 'leftBottom', 'up', 'down'].map(port => part.ports.get(port).name), ['A', 'B', 'OUT', 'GND']);
        const svg = renderCircuit(source);
        shapes.add(svg.match(/data-kind="[^"]+" transform="rotate\(0\)">(.*?)<\/g>/)[1]);
        assert.match(parseCircuit(source.replace('B -- X1.CN\n', '')).warnings[0].message, /X1.CN 尚未连接/);
        assert.throws(() => renderCircuit(source.replace('A --', 'A |')), /方向/);
    }
    assert.equal(shapes.size, 4);
});

test('Markdown 在图旁提示未连接元件，正常支路仍绘制', () => {
    const md = new MarkdownIt().use(installCircuit);
    const html = md.render('```circuit\nR1[R, 1k]\nC1[C, 100nF]\nVIN -- R1 -- OUT\n```');
    assert.match(html, /circuit-warning.*第 2 行.*C1 尚未连接/);
    assert.match(html, /data-kind="R"/);
    assert.doesNotMatch(html, /circuit-error|data-kind="C"/);
    const empty = md.render('```circuit\nlayout auto\nR1[R, 1k]\n```');
    assert.match(empty, /circuit-warning/);
    assert.doesNotMatch(empty, /<svg|circuit-error/);
});
