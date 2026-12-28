import { fail, isTwoPin, pinMaps } from './model.js';
import { parseSource } from './parser.js';

// 每条导线只合并两端的电气节点，不跨过元件内部。
function groupNets(links, pinIds, namedNets) {
    const parents = new Map();
    function findRoot(id) {
        if (!parents.has(id)) parents.set(id, id);
        while (parents.get(id) !== id) {
            parents.set(id, parents.get(parents.get(id)));
            id = parents.get(id);
        }
        return id;
    }
    for (const { a, b } of links) parents.set(findRoot(a), findRoot(b));

    const groups = new Map();
    for (const id of parents.keys()) {
        const root = findRoot(id);
        if (!groups.has(root)) groups.set(root, { pins: [], labels: [] });
        const group = groups.get(root);
        if (pinIds.has(id)) group.pins.push(id);
        else group.labels.push(id);
    }
    const nets = [];
    const pinNets = new Map();
    let serial = 0;
    for (const { pins, labels } of groups.values()) {
        const explicit = labels.filter(label => namedNets.has(label) || label === 'GND');
        if (explicit.length > 1) {
            const line = Math.max(...explicit.map(label => namedNets.get(label) ?? 0));
            fail(line, `网络冲突：${explicit.join('、')} 被直接连接`);
        }
        const name = explicit[0] ?? labels[0] ?? `N$${++serial}`;
        nets.push({ name, aliases: labels.filter(label => label !== name), pins: pins.sort() });
        for (const pin of pins) pinNets.set(pin, name);
    }
    return { nets, pinNets };
}

export function compileCircuit(source, options = {}) {
    const ast = parseSource(source);
    const parts = new Map(ast.components.map(part => [part.name, part]));
    const pinIds = new Set();
    const namedNets = new Map();
    const links = [];
    const reserved = new Set();
    const inlineParts = new Set();
    let useLabels = false;
    let explicitPins = false;

    // 先预留全部显式引脚和串联元件，避免前面的简写抢占后文指定的引脚。
    for (const statement of ast.statements) {
        const tokens = statement.terminals ?? statement.pins;
        for (const [i, token] of tokens.entries()) {
            if (token.includes('.')) reserved.add(token);
            if (statement.type !== 'chain' || i === 0 || i === tokens.length - 1) continue;
            if (!isTwoPin(parts.get(token)?.kind)) continue;
            if (inlineParts.has(token)) fail(statement.line, `${token} 已连接，请用不同位号`);
            inlineParts.add(token);
            reserved.add(`${token}.1`);
            reserved.add(`${token}.2`);
        }
    }

    function inferEndpoint(terminal, first, neighbor, line) {
        if (!terminal.inline) return terminal;
        const { id } = terminal;
        const voltageSource = ['V', 'BAT', 'VAC'].includes(parts.get(id).kind);
        const positive = voltageSource ? neighbor !== 'GND' : !first;
        const pin = (positive ? ['1', '2'] : ['2', '1']).find(n => !reserved.has(`${id}.${n}`));
        if (!pin) fail(line, `${id} 的两个引脚均已连接，分支请显式指定 ${id}.1 或 ${id}.2`);
        reserved.add(`${id}.${pin}`);
        explicitPins = true;
        return { id: `${id}.${pin}`, port: pin === '1' ? 'left' : 'right' };
    }

    function resolve(token, line, requirePin = false) {
        if (!/^[A-Za-z_][\w.+-]*$/.test(token)) fail(line, `无法识别「${token}」`);
        const [name, ...suffix] = token.split('.');
        const part = parts.get(name);
        if (!part) {
            if (requirePin || /^[A-Z]+\d+$/.test(name) || (suffix.length && /^[12]$/.test(suffix[0]))) {
                fail(line, `元件 ${name} 未声明，请先声明再连接`);
            }
            return { id: token };
        }
        const pins = pinMaps[part.kind];
        if (!requirePin && !suffix.length && isTwoPin(part.kind)) {
            return { id: name, inline: true };
        }
        const pin = suffix.join('.');
        if (!Object.hasOwn(pins, pin)) fail(line, `${name} 需要指定引脚：${Object.keys(pins).join('、')}`);
        if (isTwoPin(part.kind)) explicitPins = true;
        return { id: token, port: pins[pin] };
    }

    for (const statement of ast.statements) {
        const { line } = statement;
        if (statement.type === 'net') {
            const { name, pins } = statement;
            if (parts.has(name.split('.')[0])) fail(line, `网络 ${name} 与元件名称冲突`);
            namedNets.set(name, line);
            useLabels = true;
            for (const pin of pins) links.push({ a: name, b: resolve(pin, line, true).id, line });
            continue;
        }
        const { directions, terminals } = statement;
        const chain = terminals.map(token => resolve(token, line));
        chain[0] = inferEndpoint(chain[0], true, terminals[1], line);
        chain[chain.length - 1] = inferEndpoint(chain.at(-1), false, terminals.at(-2), line);
        const first = chain[0], last = chain.at(-1);
        const autoVertical = (first.port === 'down' || last.port === 'up') && directions.every(d => d === '--');
        for (const [i, direction] of directions.entries()) {
            const start = chain[i], end = chain[i + 1];
            if (start.port && i > 0) fail(line, '引脚只能放在支路两端');
            if (start.id === 'GND') fail(line, 'GND 只能放在行末');
            const a = start.inline ? `${start.id}.2` : start.id;
            const b = end.inline ? `${end.id}.1` : end.id;
            links.push({ a, b, vertical: autoVertical || direction === '|', line });
        }
    }

    for (const { name, kind } of parts.values()) {
        for (const pin of Object.keys(pinMaps[kind])) pinIds.add(`${name}.${pin}`);
    }
    if (!links.length && !parts.size) throw new SyntaxError('电路为空');
    const { nets, pinNets } = groupNets(links, pinIds, namedNets);
    const warnings = [];
    const components = ast.components.map(({ name, kind, value, line }) => {
        const pins = Object.keys(pinMaps[kind]).map(pin => {
            const id = `${name}.${pin}`;
            return { name: pin, net: pinNets.get(id) ?? null };
        });
        const missing = pins.filter(pin => pin.net === null).map(pin => `${name}.${pin.name}`);
        if (missing.length) {
            const message = missing.length === pins.length
                ? `元件 ${name} 尚未连接，已跳过绘制`
                : `引脚 ${missing.join('、')} 尚未连接`;
            warnings.push({ line, message });
        }
        return { name, kind, value, pins };
    });
    for (const warning of warnings) options.onWarning?.(warning);
    return { netlist: { components, nets }, warnings, links, useLabels, explicitPins, parts, layout: ast.layout };
}

export function buildNetlist(source, options) {
    return compileCircuit(source, options).netlist;
}
