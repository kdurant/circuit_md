import { fail, pinMaps } from './model.js';

function parseComponent(name, fields, line) {
    const [kind, value, extra] = fields.split(',').map(field => field.trim());
    if (name === 'GND') fail(line, 'GND 是接地符号，不能用作位号');
    if (!kind || value === undefined || extra !== undefined) fail(line, '声明格式为 label[元件, 值]，例如 R1[R, 100kΩ]');
    if (!Object.hasOwn(pinMaps, kind)) fail(line, `不支持的元件类型 ${kind}`);
    if (!value) fail(line, `${name} 的值不能为空`);
    return { name, kind, value, line };
}

// 只保留源码结构和行号，引用解析由网络表阶段完成。
export function parseSource(source) {
    const components = [];
    const statements = [];
    const names = new Set();
    let layout;
    for (const [index, raw] of source.split(/\r?\n/).entries()) {
        const text = raw.trim();
        if (!text || text.startsWith('#')) continue;
        const line = index + 1;
        if (/^layout\s+\w+$/i.test(text)) {
            if (layout || statements.length || components.length) fail(line, '布局指令只能在开头声明一次');
            layout = text.split(/\s+/)[1];
            if (!['auto', 'manual'].includes(layout)) fail(line, '布局模式请使用 layout auto 或 layout manual');
            continue;
        }
        const declaration = /^([A-Za-z_]\w*)\s*\[([^\[\]]*)\]$/.exec(text);
        if (declaration) {
            const [, name, fields] = declaration;
            if (statements.length) {
                const firstUse = statements.find(s => (s.terminals ?? s.pins).some(id => id.split('.')[0] === name));
                if (firstUse) fail(firstUse.line, `${name} 未声明，声明在第 ${line} 行`);
                fail(line, '请将所有元件声明放在连线之前');
            }
            if (names.has(name)) fail(line, `位号 ${name} 重复声明`);
            components.push(parseComponent(name, fields, line));
            names.add(name);
            continue;
        }
        if (/[\[\]]/.test(text)) fail(line, '元件必须单独声明，例如 R1[R, 100kΩ]，连线中只写位号');
        const net = /^net\s+([A-Za-z_][\w.+-]*)\s*=\s*(.*)$/.exec(text);
        if (net) {
            const pins = net[2].split(',').map(pin => pin.trim());
            if (pins.includes('')) fail(line, '网络成员不能为空');
            statements.push({ type: 'net', name: net[1], pins, line });
            continue;
        }
        const tokens = text.split(/(--|\|)/);
        const directions = tokens.filter((_, i) => i % 2);
        const terminals = tokens.filter((_, i) => !(i % 2)).map(t => t.trim());
        if (!directions.length) fail(line, '请使用 --、| 或 net 网络名 = 位号.引脚');
        statements.push({ type: 'chain', terminals, directions, line });
    }
    return { components, statements, layout };
}
