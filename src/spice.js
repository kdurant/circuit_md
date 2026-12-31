import { getDeviceFlowPriority, getNodeFlowPriority, layoutAdvanced, layoutLayeredNetwork, layoutTwoPinFallback } from './advanced.js';

function fail(line, message) {
    throw new SyntaxError(`第 ${line} 行：${message}`);
}

const supported = new Set(['R', 'C', 'L', 'V', 'I', 'D', 'Q', 'M', 'E', 'F', 'S']);

const units = { R: 'Ω', C: 'F', L: 'H', V: 'V', I: 'A' };
const prefixes = { t: 'T', g: 'G', meg: 'M', k: 'k', m: 'm', u: 'µ', n: 'n', p: 'p', f: 'f' };
const ignoredDirectives = /^\.(?:title|end|op|dc|ac|tran|noise|tf|pz|sens|four|meas|measure|model|param|options|option|temp|print|plot|probe|save|nodeset|ic|width|global|func|step|control)\b/i;

export function isSpiceSource(source) {
    const lines = source.split(/\r?\n/).map(line => line.trim())
        .filter(line => line && !line.startsWith('*') && !line.startsWith('#'));
    if (!lines.length) return false;
    if (lines.some(line => /^\.[A-Za-z]/.test(line))) return true;
    if (lines.some(line => /^[A-Za-z_]\w*\s*\[/.test(line) || /^(?:layout|net)\s/i.test(line))) return false;
    return lines.some(line => {
        if (/[\[\]]/.test(line) || /(--|\||~)/.test(line)) return false;
        const tokens = line.split(/\s+/);
        return tokens.length >= 3 && /^[A-Za-z][A-Za-z0-9_]*$/.test(tokens[0]);
    });
}

function normalizeNode(token) {
    return /^(?:0|gnd)$/i.test(token) ? 'GND' : token;
}

function splitSpiceTokens(text) {
    const tokens = [];
    let current = '', depth = 0;
    for (const char of text) {
        if (char === '(') depth++;
        if (char === ')') depth--;
        if (/\s/.test(char) && depth === 0) {
            if (current) tokens.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    if (current) tokens.push(current);
    return tokens;
}

function formatValue(raw, kind) {
    const unit = units[kind];
    if (!unit) return raw;
    const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpf])?(.*)$/i.exec(raw);
    if (!match) return raw;
    const [, number, prefix, rest] = match;
    // 前缀后若还有单位，统一换成本库的显示单位；纯尾部单位按该元件类型补全。
    const scale = prefix ? prefixes[prefix.toLowerCase()] : '';
    if (rest && !/^[a-zA-ZµΩ]*$/.test(rest)) return raw;
    return `${number} ${scale}${unit}`.replace(/\s+/g, ' ').trim();
}

function formatSourceValue(tokens, kind) {
    const acIndex = tokens.findIndex(token => /^ac(?:=|$)/i.test(token));
    const acToken = tokens[acIndex];
    const amplitude = acToken?.includes('=') ? acToken.slice(3) : tokens[acIndex + 1];
    const acLabel = acIndex >= 0 && amplitude ? `AC ${formatValue(amplitude, kind)}` : '';
    const waveform = tokens.find(token => /^[A-Za-z]+\(/.test(token));
    if (waveform) {
        const name = waveform.slice(0, waveform.indexOf('(')).toUpperCase();
        return acLabel ? `${name} · ${acLabel}` : name;
    }
    if (acIndex === 0) return acLabel || tokens[0];
    const raw = /^dc$/i.test(tokens[0]) && tokens[1] !== undefined ? tokens[1] : tokens[0];
    const value = formatValue(raw, kind);
    return acLabel ? `DC ${value} · ${acLabel}` : value;
}

function preprocess(source) {
    const result = [];
    for (const [index, raw] of source.split(/\r?\n/).entries()) {
        const line = index + 1;
        const trimmed = raw.trim();
        if (trimmed.startsWith('*') || trimmed.startsWith('#')) {
            const comment = trimmed.replace(/^[*#]+\s*/, '').trim();
            if (comment) result.push({ comment, line });
            continue;
        }
        const text = raw.replace(/;.*$/, '').trim();
        if (!text) continue;
        if (text.startsWith('+')) {
            const previous = [...result].reverse().find(item => !item.comment);
            if (!previous) fail(line, 'SPICE 续行前没有内容');
            previous.text += ` ${text.slice(1).trim()}`;
            continue;
        }
        result.push({ text, line });
    }
    return result;
}

function leadingCaption(source) {
    const comments = [];
    let started = false;
    for (const raw of source.split(/\r?\n/)) {
        const text = raw.trim();
        if (!text) {
            if (started) break;
            continue;
        }
        if (text.startsWith('*') || text.startsWith('#')) {
            const comment = text.replace(/^[*#]+\s*/, '').trim();
            if (comment) {
                comments.push(comment);
                started = true;
            }
            continue;
        }
        break;
    }
    return comments;
}

function getTitleStatement(statements) {
    const [first, next] = statements.filter(entry => entry.text);
    if (first?.line !== 1 || !/^\.(?:param|model|subckt)\b/i.test(next?.text ?? '')) return;
    const fields = first.text.split(/\s+/);
    // 首行像 V/I 位号但后面是纯文字，且下一条是定义指令时，将其作为标题。
    if (/^[VI][\w.-]*$/i.test(fields[0]) && fields.length >= 5 &&
        fields.slice(1).every(field => /^[A-Za-z]+$/.test(field)) &&
        fields.slice(3).every(field => !/^(?:DC|AC|PULSE|SIN|EXP|PWL|SFFM|AM|TRNOISE|TRRANDOM)$/i.test(field))) return first;
}

function createScope() {
    const components = [];
    const nodeOrder = [];
    const nodeSet = new Set();
    const names = new Set();
    const portNames = new Map();
    const modelTypes = new Map();
    const normalizePin = token => portNames.get(token.toUpperCase()) ?? normalizeNode(token);

    const addNode = node => {
        if (!nodeSet.has(node)) {
            nodeSet.add(node);
            nodeOrder.push(node);
        }
    };
    return { components, nodeOrder, nodeSet, names, portNames, modelTypes, normalizePin, addNode };
}

function getPositionalTokens(tokens) {
    const start = tokens.findIndex((token, index) =>
        /^params?:/i.test(token) || token.includes('=') || tokens[index + 1]?.startsWith('='));
    return start === -1 ? tokens : tokens.slice(0, start);
}

function findOpampPorts(subcircuit) {
    const { ports, scope: { components } } = subcircuit;
    if (ports.length !== 3 || ports.includes('GND')) return;
    const inputStage = components.find(c =>
        c.type === 'E' && c.n2 === 'GND' && c.n3 !== c.n4 && ports.includes(c.n3) && ports.includes(c.n4));
    if (!inputStage) return;
    const outputPort = ports.find(port => port !== inputStage.n3 && port !== inputStage.n4);
    const opampPorts = [inputStage.n3, inputStage.n4, outputPort];
    if (components.length === 1 && inputStage.n1 === outputPort) return opampPorts;

    const outputStage = components.find(c => c !== inputStage && c.type === 'E' && c.n2 === 'GND' && c.n4 === 'GND');
    if (!outputStage) return;
    const directOutput = outputStage.n1 === outputPort;
    if (components.length !== (directOutput ? 4 : 5)) return;
    const internalNodes = [inputStage.n1, outputStage.n3];
    if (!directOutput) internalNodes.push(outputStage.n1);
    if (new Set(internalNodes).size !== internalNodes.length ||
        internalNodes.some(node => node === 'GND' || ports.includes(node))) return;
    const hasBranch = (type, a, b) => components.some(c =>
        c.type === type && ((c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a)));
    if (hasBranch('R', inputStage.n1, outputStage.n3) &&
        hasBranch('C', outputStage.n3, 'GND') &&
        (directOutput || hasBranch('R', outputStage.n1, outputPort))) return opampPorts;
}

function resolveSubcircuitInstances(components, subcircuits) {
    const instances = components.filter(component => component.type === 'X');
    if (!instances.length && subcircuits.size) {
        fail(subcircuits.values().next().value.line, '暂不支持未实例化的顶层器件与子电路定义混合');
    }
    const definitions = new Map();

    function getDefinition(instance) {
        const key = instance.model.toUpperCase();
        const definition = subcircuits.get(key);
        if (!definition) fail(instance.line, `${instance.name} 引用了未定义的子电路 ${instance.model}`);
        if (instance.nodes.length !== definition.ports.length) {
            fail(instance.line, `${instance.name} 的节点数与 .subckt ${definition.name} 的端口数不匹配`);
        }
        if (definitions.has(key)) {
            const resolved = definitions.get(key);
            if (!resolved) fail(instance.line, `${instance.name} 递归调用了子电路 ${definition.name}`);
            return resolved;
        }
        definitions.set(key, null);
        const { scope, ports, behavioralSource } = definition;
        const children = scope.components.filter(component => component.type === 'X');
        for (const child of children) getDefinition(child);
        const [diode] = scope.components;
        const diodePorts = !behavioralSource && scope.components.length === 1 && diode.kind === 'D' &&
            ports.length === 2 && diode.n1 !== diode.n2 && ports.includes(diode.n1) && ports.includes(diode.n2)
            ? [diode.n1, diode.n2] : undefined;
        const opampPorts = behavioralSource || children.length ? undefined : findOpampPorts(definition);
        const resolved = { name: definition.name, ports, diodePorts, opampPorts, hierarchical: children.length > 0, behavioralSource };
        definitions.set(key, resolved);
        return resolved;
    }

    let multiPinInstance;
    for (const instance of instances) {
        const { name, ports, diodePorts, opampPorts, hierarchical, behavioralSource } = getDefinition(instance);
        const nodeForPort = port => instance.nodes[ports.indexOf(port)];
        instance.model = name;
        instance.value = name;
        instance.pinNames = ports;
        if (diodePorts) {
            instance.kind = 'D';
            [instance.n1, instance.n2] = diodePorts.map(nodeForPort);
            continue;
        }
        if (!opampPorts && !behavioralSource && !hierarchical) {
            fail(instance.line, `${instance.name} 不符合三端理想运放或单极点运放模型`);
        }
        if (multiPinInstance) fail(instance.line, '自动布局当前仅支持一个多端子电路实例');
        multiPinInstance = instance;
        instance.kind = opampPorts ? 'OPAMP' : 'X';
        if (opampPorts) instance.opampNodes = opampPorts.map(nodeForPort);
    }
}

function parseNetlist(source) {
    const statements = preprocess(source);
    const main = createScope();
    const subcircuits = new Map();
    const comments = leadingCaption(source);
    const titleStatement = getTitleStatement(statements);
    let title = titleStatement?.text ?? '';
    let subcircuit;
    let inControl = false;
    for (const entry of statements) {
        if (entry.comment || entry === titleStatement) continue;
        const { text, line } = entry;
        if (inControl) {
            if (/^\.endc\b/i.test(text)) inControl = false;
            continue;
        }
        if (/^\.control\b/i.test(text)) {
            inControl = true;
            continue;
        }
        if (/^\.endc\b/i.test(text)) continue;
        if (text.startsWith('.')) {
            const command = text.split(/\s+/)[0].toLowerCase();
            if (command === '.end') break;
            if (command === '.subckt') {
                if (subcircuit) fail(line, '不支持在 .subckt 内声明另一个 .subckt，请将定义并列书写');
                const [, name, ...ports] = splitSpiceTokens(text);
                if (!name) fail(line, '.subckt 缺少子电路名称');
                const key = name.toUpperCase();
                if (subcircuits.has(key)) fail(line, `.subckt 名称 ${name} 重复`);
                const scope = createScope();
                const { portNames } = scope;
                for (const port of getPositionalTokens(ports)) {
                    const node = normalizeNode(port);
                    const key = node.toUpperCase();
                    if (portNames.has(key)) fail(line, `.subckt 端口 ${port} 重复`);
                    portNames.set(key, node);
                }
                subcircuit = { name, ports: [...portNames.values()], line, scope };
                subcircuits.set(key, subcircuit);
                continue;
            }
            if (command === '.ends') {
                if (!subcircuit) fail(line, '.ends 没有对应的 .subckt');
                const [, name, ...extra] = splitSpiceTokens(text);
                if (extra.length || (name && name.toUpperCase() !== subcircuit.name.toUpperCase())) {
                    fail(line, `.ends 应结束子电路 ${subcircuit.name}`);
                }
                subcircuit = undefined;
                continue;
            }
            if (command === '.title') {
                title = text.slice(6).trim();
                continue;
            }
            if (command === '.model') {
                const model = /^\.model\s+(\S+)\s+([A-Za-z]+)/i.exec(text);
                const scope = subcircuit?.scope ?? main;
                if (model) scope.modelTypes.set(model[1].toUpperCase(), model[2].toUpperCase());
                continue;
            }
            if (command === '.include' || command === '.lib') {
                fail(line, `暂不支持 SPICE 指令 ${text.split(/\s+/)[0]}`);
            }
            if (!ignoredDirectives.test(command)) fail(line, `无法识别的 SPICE 指令 ${text.split(/\s+/)[0]}`);
            continue;
        }
        const { components, names, normalizePin, addNode } = subcircuit?.scope ?? main;
        const tokens = splitSpiceTokens(text);
        const name = tokens[0];
        const type = name[0].toUpperCase();
        const behavioral = type === 'B' && subcircuit;
        if (!supported.has(type) && !behavioral && type !== 'X') fail(line, `暂不支持的 SPICE 元件 ${name}`);
        if (tokens.length < 4) fail(line, `${name} 的 SPICE 语句不完整，应为 ${type} 位号 节点1 节点2 参数`);
        if (names.has(name.toLowerCase())) fail(line, `SPICE 位号 ${name} 重复`);
        names.add(name.toLowerCase());
        if (behavioral) {
            if (!/^[VI]\s*=\s*\S/i.test(tokens.slice(3).join(' '))) {
                fail(line, `${name} 的行为源需要 V= 或 I= 表达式`);
            }
            // 芯片图符由端口定义决定，内部表达式只交给 SPICE 仿真器。
            subcircuit.behavioralSource ??= { name, line };
            continue;
        }
        if (type === 'X') {
            const positional = getPositionalTokens(tokens.slice(1));
            if (positional.length < 3) fail(line, `${name} 的 X 实例缺少节点或子电路名称`);
            const nodes = positional.slice(0, -1).map(normalizePin);
            nodes.forEach(addNode);
            components.push({ name, type, model: positional.at(-1), nodes, n1: nodes[0], n2: nodes[1], line, order: components.length });
            continue;
        }
        if (type === 'Q') {
            if (tokens.length < 5) fail(line, `${name} 的 BJT 语句应为 Q 位号 集电极 基极 发射极 模型`);
            const nodes = tokens.slice(1, 4).map(normalizePin);
            const model = tokens[4];
            nodes.forEach(addNode);
            components.push({ name, kind: 'NPN', type: 'Q', model, nodes, pinNames: ['C', 'B', 'E'], n1: nodes[0], n2: nodes[1], n3: nodes[2], value: model, line, order: components.length });
            continue;
        }
        if (type === 'M') {
            if (tokens.length < 6) fail(line, `${name} 的 MOS 语句应为 M 位号 漏极 栅极 源极 体端 模型`);
            const nodes = tokens.slice(1, 5).map(normalizePin);
            if (nodes[3] !== nodes[2]) fail(line, `暂不支持 ${name} 的体端与源端分开连接`);
            const model = tokens[5];
            [nodes[0], nodes[1], nodes[2]].forEach(addNode);
            components.push({ name, kind: 'NMOS', type: 'M', model, nodes: nodes.slice(0, 3), pinNames: ['D', 'G', 'S'], n1: nodes[0], n2: nodes[1], n3: nodes[2], value: model, line, order: components.length });
            continue;
        }
        if (type === 'E' || type === 'S') {
            const switchDevice = type === 'S';
            if (tokens.length < 6) fail(line, switchDevice
                ? `${name} 的压控开关语句应为：位号 触点1 触点2 控制正 控制负 模型`
                : `${name} 的压控电压源语句应为 E 位号 输出正 输出负 控制正 控制负 增益`);
            const nodes = tokens.slice(1, 5).map(normalizePin);
            nodes.forEach(addNode);
            const pinNames = switchDevice ? ['1', '2', 'C+', 'C-'] : ['N+', 'N-', 'C+', 'C-'];
            components.push({ name, kind: type, type, nodes, pinNames, n1: nodes[0], n2: nodes[1], n3: nodes[2], n4: nodes[3], value: tokens[5], line, order: components.length });
            continue;
        }
        const n1 = normalizePin(tokens[1]);
        const n2 = normalizePin(tokens[2]);
        let controlSource;
        let value;
        if (type === 'F') {
            if (tokens.length !== 5) fail(line, `${name} 的流控电流源语句应为：位号 输出正 输出负 控制电压源 增益`);
            controlSource = tokens[3];
            value = tokens[4];
        } else if (type === 'D') {
            value = tokens[3];
        } else if (type === 'V' || type === 'I') {
            value = formatSourceValue(tokens.slice(3), type);
        } else {
            value = formatValue(tokens[3], type);
        }
        addNode(n1);
        addNode(n2);
        const component = { name, kind: type, type, n1, n2, nodes: [n1, n2], pinNames: ['1', '2'], value, line, order: components.length };
        if (controlSource) component.controlSource = controlSource;
        components.push(component);
    }

    if (subcircuit) fail(subcircuit.line, `.subckt ${subcircuit.name} 缺少 .ends`);
    const firstDefinition = subcircuits.values().next().value;
    if (!main.components.length && subcircuits.size > 1) {
        fail(firstDefinition.line, '有多个 .subckt 定义，请用顶层 X 实例指定要绘制的电路');
    }
    const standalone = main.components.length ? undefined : firstDefinition;
    if (standalone?.behavioralSource) {
        const { name, line } = standalone.behavioralSource;
        fail(line, `暂不支持单独绘制行为源 ${name}，请通过顶层 X 实例预览子电路`);
    }
    const { components, nodeOrder, nodeSet, modelTypes } = standalone?.scope ?? main;
    if (!components.length) fail(statements.at(-1)?.line ?? 1, 'SPICE 网表中没有可绘制的元件');
    if (!standalone || components.some(component => component.type === 'X')) {
        resolveSubcircuitInstances(components, subcircuits);
    }
    const modelType = name => modelTypes.get(name.toUpperCase()) ?? main.modelTypes.get(name.toUpperCase());
    const voltageSources = new Map(components.filter(component => component.type === 'V')
        .map(component => [component.name.toUpperCase(), component.name]));
    for (const component of components) {
        if (component.type === 'Q') component.kind = modelType(component.model) === 'PNP' ? 'PNP' : 'NPN';
        if (component.type === 'M') component.kind = modelType(component.model) === 'PMOS' ? 'PMOS' : 'NMOS';
        if (component.type === 'S' && modelType(component.value) !== 'SW') {
            fail(component.line, `${component.name} 需要已声明的 .model ${component.value} SW 模型`);
        }
        if (component.type === 'F') {
            const source = voltageSources.get(component.controlSource.toUpperCase());
            if (!source) fail(component.line, `${component.name} 的控制支路 ${component.controlSource} 必须引用已定义的独立电压源`);
            component.controlSource = source;
            component.value = `${component.value} × I(${source})`;
        }
    }
    return { title, comments, components, nodeOrder, nodeSet, subcircuit: standalone };
}

function buildNetlist({ components, nodeOrder }) {
    const pinsByNode = new Map(nodeOrder.map(node => [node, []]));
    for (const component of components) {
        component.nodes.forEach((node, index) => {
            pinsByNode.get(node).push(`${component.name}.${component.pinNames[index]}`);
        });
    }
    return {
        components: components.map(({ name, kind, value, nodes, pinNames, controlSource, model, type }) => ({
            name, kind, value,
            pins: nodes.map((node, index) => ({ name: pinNames[index], net: node })),
            ...(controlSource ? { controlSource } : {}),
            ...(type === 'X' ? { model } : {})
        })),
        nets: nodeOrder.map(node => ({ name: node, aliases: [], pins: pinsByNode.get(node).sort() }))
    };
}

function chooseTerminals(parsed) {
    const { components, nodeOrder, nodeSet, subcircuit } = parsed;
    const connectedPorts = subcircuit?.ports.filter(port => nodeSet.has(port)) ?? [];
    const bottom = nodeSet.has('GND') ? 'GND' : connectedPorts.find(port => /^vss$/i.test(port)) ?? connectedPorts[0];
    if (!bottom) {
        if (subcircuit) fail(subcircuit.line, '子电路需要至少一个已连接的端口或接地节点作为布局参考');
        fail(components[0].line, 'SPICE 网表缺少接地节点 0 或 GND');
    }
    const incident = new Map(nodeOrder.map(node => [node, 0]));
    for (const component of components) {
        incident.set(component.n1, incident.get(component.n1) + 1);
        incident.set(component.n2, incident.get(component.n2) + 1);
    }
    const sourceVotes = new Map();
    for (const component of components) {
        if (component.kind !== 'V' || !/^V$/i.test(component.kind)) continue;
        const positive = component.n1;
        if (positive !== bottom) sourceVotes.set(positive, (sourceVotes.get(positive) ?? 0) + 1);
    }
    let top;
    if (sourceVotes.size) {
        top = [...sourceVotes.entries()].sort((a, b) => b[1] - a[1])[0][0];
    } else {
        top = connectedPorts.find(port => port !== bottom) ?? nodeOrder.filter(node => node !== bottom)
            .sort((a, b) => incident.get(b) - incident.get(a))[0];
    }
    if (!top) fail(components[0].line, '无法确定 SPICE 电路的顶部节点');
    // 检查主电路是否全部连通。
    const adjacency = new Map(nodeOrder.map(node => [node, []]));
    for (const component of components) {
        const nodes = component.nodes ?? [component.n1, component.n2];
        for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
                if (nodes[i] === nodes[j]) continue;
                adjacency.get(nodes[i]).push(nodes[j]);
                adjacency.get(nodes[j]).push(nodes[i]);
            }
        }
    }
    const seen = new Set([top]);
    for (const node of seen) for (const next of adjacency.get(node)) seen.add(next);
    if (seen.size !== nodeSet.size) {
        const missing = nodeOrder.find(node => !seen.has(node));
        fail(components.find(component => component.n1 === missing || component.n2 === missing)?.line ?? 1,
            'SPICE 网表包含未连接到主电路的独立子图');
    }
    return { top, bottom };
}

function buildTree(parsed, edgeIds, top, bottom) {
    const { components } = parsed;
    const edges = edgeIds.map(id => components[id]);
    const isDirect = edge => (edge.n1 === top && edge.n2 === bottom) || (edge.n2 === top && edge.n1 === bottom);
    if (edges.length === 1 && isDirect(edges[0])) {
        return { type: 'leaf', edge: edges[0], top, bottom };
    }

    const direct = edges.filter(isDirect);
    const internalNodes = new Set();
    for (const edge of edges) {
        if (edge.n1 !== top && edge.n1 !== bottom) internalNodes.add(edge.n1);
        if (edge.n2 !== top && edge.n2 !== bottom) internalNodes.add(edge.n2);
    }
    const internalAdj = new Map([...internalNodes].map(node => [node, []]));
    for (const edge of edges) {
        if (internalNodes.has(edge.n1) && internalNodes.has(edge.n2)) {
            internalAdj.get(edge.n1).push(edge.n2);
            internalAdj.get(edge.n2).push(edge.n1);
        }
    }
    const visited = new Set();
    const branches = [];
    for (const edge of direct) branches.push([edge.order]);
    for (const start of internalNodes) {
        if (visited.has(start)) continue;
        const componentNodes = new Set([start]);
        for (const node of componentNodes) {
            for (const next of internalAdj.get(node)) componentNodes.add(next);
        }
        for (const node of componentNodes) visited.add(node);
        const branch = edges.filter(edge => componentNodes.has(edge.n1) || componentNodes.has(edge.n2)).map(edge => edge.order);
        branches.push(branch);
    }
    if (branches.length > 1) {
        const ordered = branches.map(branch => {
            const devices = branch.map(id => components[id]);
            const priority = devices.some(device => getDeviceFlowPriority(device, bottom) < 0) ? -1
                : Number(devices.some(device => getDeviceFlowPriority(device, bottom) > 0 ||
                    [device.n1, device.n2].some(node => node !== top && node !== bottom && getNodeFlowPriority(node) > 0)));
            return { branch, priority, first: Math.min(...branch) };
        });
        ordered.sort((a, b) => a.priority - b.priority || a.first - b.first);
        return {
            type: 'parallel', top, bottom,
            children: ordered.map(({ branch }) => buildTree(parsed, branch, top, bottom))
        };
    }

    const adjacency = new Map();
    for (const edge of edges) {
        for (const [a, b] of [[edge.n1, edge.n2], [edge.n2, edge.n1]]) {
            if (!adjacency.has(a)) adjacency.set(a, []);
            adjacency.get(a).push({ to: b, edge });
        }
    }
    function reachable(start, banned) {
        if (start === banned) return new Set();
        const seen = new Set([start]);
        for (const node of seen) {
            for (const next of adjacency.get(node) ?? []) {
                if (next.to === banned || next.edge.n1 === banned || next.edge.n2 === banned) continue;
                seen.add(next.to);
            }
        }
        return seen;
    }
    const candidates = [...internalNodes].sort((a, b) => {
        const orderA = Math.min(...edges.filter(e => e.n1 === a || e.n2 === a).map(e => e.order));
        const orderB = Math.min(...edges.filter(e => e.n1 === b || e.n2 === b).map(e => e.order));
        return orderA - orderB;
    });
    for (const node of candidates) {
        const fromTop = reachable(top, node);
        if (fromTop.has(bottom)) continue;
        const fromBottom = reachable(bottom, node);
        const topEdges = [], bottomEdges = [];
        let valid = true;
        for (const edge of edges) {
            if (edge.n1 === node || edge.n2 === node) {
                const other = edge.n1 === node ? edge.n2 : edge.n1;
                if (fromTop.has(other)) topEdges.push(edge.order);
                else if (fromBottom.has(other)) bottomEdges.push(edge.order);
                else valid = false;
            } else if (fromTop.has(edge.n1) && fromTop.has(edge.n2)) {
                topEdges.push(edge.order);
            } else if (fromBottom.has(edge.n1) && fromBottom.has(edge.n2)) {
                bottomEdges.push(edge.order);
            } else {
                valid = false;
            }
        }
        if (!valid || !topEdges.length || !bottomEdges.length) continue;
        return {
            type: 'series', top, bottom, node,
            topChild: buildTree(parsed, topEdges, top, node),
            bottomChild: buildTree(parsed, bottomEdges, node, bottom)
        };
    }
    fail(edges[0].line, 'SPICE 自动布局暂不支持非串并联网络');
}

function textWidth(text) {
    return Array.from(String(text)).reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 10 : 15), 0);
}

function shiftBlock(block, dx, dy) {
    if (!dx && !dy) return block;
    return {
        ...block,
        components: block.components.map(point => ({ ...point, cx: point.cx + dx, cy: point.cy + dy })),
        wires: block.wires.map(([x1, y1, x2, y2]) => [x1 + dx, y1 + dy, x2 + dx, y2 + dy]),
        dots: block.dots.map(([x, y]) => [x + dx, y + dy]),
        internal: block.internal.map(node => ({ ...node, x: node.x + dx, y: node.y + dy })),
        topSpan: [block.topSpan[0] + dx, block.topSpan[1] + dx],
        bottomSpan: [block.bottomSpan[0] + dx, block.bottomSpan[1] + dx],
        anchorX: block.anchorX + dx
    };
}

function layoutTree(tree) {
    if (tree.type === 'leaf') {
        const edge = tree.edge;
        const labelWidth = textWidth(`${edge.name} ${edge.value}`);
        const width = Math.max(136, 2 * (24 + labelWidth + 8));
        const anchor = width / 2;
        const pin1Top = edge.n1 === tree.top;
        return {
            type: 'leaf',
            width, height: 96, anchorX: anchor,
            topSpan: [anchor, anchor], bottomSpan: [anchor, anchor],
            components: [{
                name: edge.name, kind: edge.kind, value: edge.value,
                angle: pin1Top ? 90 : 270, cx: anchor, cy: 48
            }],
            wires: [[anchor, 0, anchor, 22], [anchor, 74, anchor, 96]],
            dots: [], internal: []
        };
    }
    if (tree.type === 'series') {
        const upper = layoutTree(tree.topChild);
        const lower = layoutTree(tree.bottomChild);
        const width = Math.max(upper.width, lower.width);
        const height = upper.height + lower.height;
        const top = shiftBlock(upper, (width - upper.width) / 2, 0);
        const bottom = shiftBlock(lower, (width - lower.width) / 2, upper.height);
        const dots = [...top.dots, ...bottom.dots];
        if (tree.topChild.type === 'parallel' || tree.bottomChild.type === 'parallel') {
            dots.push([width / 2, upper.height]);
        }
        return {
            type: 'series',
            width, height, anchorX: width / 2,
            topSpan: top.topSpan, bottomSpan: bottom.bottomSpan,
            components: [...top.components, ...bottom.components],
            wires: [...top.wires, ...bottom.wires],
            dots,
            internal: [...top.internal, ...bottom.internal, { name: tree.node, x: width / 2, y: upper.height }]
        };
    }

    const gap = 44;
    const children = tree.children.map(layoutTree);
    const height = Math.max(...children.map(child => child.height));
    const placed = [];
    let cursor = 0;
    for (const child of children) {
        const dx = cursor;
        const dy = (height - child.height) / 2;
        const block = shiftBlock(child, dx, dy);
        placed.push({ child: block, dx, dy, anchorX: dx + child.width / 2 });
        cursor += child.width + gap;
    }
    const width = cursor - gap;
    const anchorX = width / 2;
    const anchors = placed.map(item => item.anchorX);
    let left = Math.min(anchorX, ...anchors);
    const right = Math.max(anchorX, ...anchors);
    left = Math.min(left, ...anchors);
    const wires = [];
    const dots = [];
    const components = [];
    const internal = [];
    for (const { child, dx, dy, anchorX: ax } of placed) {
        components.push(...child.components);
        wires.push(...child.wires);
        dots.push(...child.dots);
        internal.push(...child.internal);
        if (dy > 0) wires.push([ax, 0, ax, dy]);
        if (dy + child.height < height) wires.push([ax, dy + child.height, ax, height]);
    }
    wires.push([left, 0, right, 0], [left, height, right, height]);
    for (const ax of anchors.slice(1, -1)) {
        dots.push([ax, 0], [ax, height]);
    }
    return {
        type: 'parallel',
        width, height, anchorX,
        topSpan: [left, right], bottomSpan: [left, right],
        components, wires, dots, internal
    };
}

function visibleNode(name) {
    if (!name || name === 'GND') return false;
    if (/^\/?Net-[-_(]/.test(name) || /^\/?Net-_/.test(name)) return false;
    if (name.startsWith('_')) return false;
    return true;
}

function assignLevels(parsed, bottom) {
    const { components, nodeOrder } = parsed;
    const adjacency = new Map(nodeOrder.map(node => [node, []]));
    for (const comp of components) {
        adjacency.get(comp.n1).push(comp.n2);
        adjacency.get(comp.n2).push(comp.n1);
    }
    const levels = new Map([[bottom, 0]]);
    const queue = [bottom];
    for (const node of queue) {
        for (const next of adjacency.get(node)) {
            if (!levels.has(next)) {
                levels.set(next, levels.get(node) + 1);
                queue.push(next);
            }
        }
    }
    // 两节点超节点保留同层布局，让跨接的电压源水平布置。
    const supernode = nodeOrder.length === 3
        && nodeOrder.every(node => node === bottom || levels.get(node) === 1)
        && components.some(comp => comp.kind === 'V' && comp.n1 !== bottom && comp.n2 !== bottom && comp.n1 !== comp.n2);
    if (supernode) return { levels, supernode };

    // 电压源正端比负端高一层，避免把串联电源支路压成同层水平连接。
    for (let pass = 0; pass < nodeOrder.length; pass++) {
        let changed = false;
        for (const comp of components) {
            if (comp.kind !== 'V' || comp.n1 === bottom) continue;
            const minimum = comp.n2 === bottom ? 1 : (levels.get(comp.n2) ?? 0) + 1;
            if ((levels.get(comp.n1) ?? 0) < minimum) {
                levels.set(comp.n1, minimum);
                changed = true;
            }
        }
        if (!changed) break;
    }
    return { levels, supernode };
}

export function parseSpice(source, options = {}) {
    const parsed = parseNetlist(source);
    const { top, bottom } = chooseTerminals(parsed);
    const allTwoPin = parsed.components.every(component => ['R', 'C', 'L', 'V', 'I', 'D', 'F'].includes(component.kind));
    let block;
    if (allTwoPin) {
        const { levels, supernode } = assignLevels(parsed, bottom);
        const nonGroundLevels = new Set(parsed.nodeOrder.filter(node => node !== bottom).map(node => levels.get(node)));
        if (nonGroundLevels.size === 1 && nonGroundLevels.has(1)) {
            block = layoutLayeredNetwork(parsed, bottom, { nodeLabelsAbove: supernode });
        } else {
            try {
                const tree = buildTree(parsed, parsed.components.map(component => component.order), top, bottom);
                block = layoutTree(tree);
            } catch (error) {
                if (!(error instanceof SyntaxError) || !/非串并联/.test(error.message)) throw error;
                block = layoutTwoPinFallback(parsed, bottom);
            }
        }
    } else {
        block = layoutAdvanced(parsed, top, bottom);
    }
    const comments = parsed.comments ?? [];
    const ports = parsed.subcircuit?.ports ?? [];
    const ground = bottom === 'GND';
    const captionWidth = Math.max(0, ...comments.map(line => textWidth(line) * 1.08));
    const portPadding = ground ? 28 : Math.max(28, Math.ceil(textWidth(bottom) / 2) + 8);
    const width = Math.max(block.width + 2 * portPadding, Math.ceil(captionWidth) + 56);
    const leftPad = Math.round((width - block.width) / 2);
    const topPad = 34 + (comments.length ? comments.length * 24 + 6 : 0);
    const height = block.height + topPad + 42;
    const layout = {
        width, height,
        components: block.components.map(point => ({ ...point, cx: point.cx + leftPad, cy: point.cy + topPad })),
        wires: block.wires.map(([x1, y1, x2, y2]) => [x1 + leftPad, y1 + topPad, x2 + leftPad, y2 + topPad]),
        dots: block.dots.map(([x, y]) => [x + leftPad, y + topPad]),
        labels: [],
        captions: comments.map((text, index) => ({ text, x: width / 2, y: 24 + index * 24, anchor: 'middle' }))
    };
    const dedupeDots = list => [...new Map(list.map(([x, y]) => [`${x.toFixed(2)},${y.toFixed(2)}`, [x, y]])).values()];
    if ((visibleNode(top) || ports.includes(top)) && !block.hideTopLabel) {
        const topPosition = block.topNode ?? { x: block.topSpan[0], y: 0 };
        layout.labels.push({ text: top, x: topPosition.x + leftPad, y: topPosition.y + topPad - 12, anchor: 'start' });
    }
    for (const node of block.internal) {
        if (node.forceLabel || visibleNode(node.name) || ports.includes(node.name)) {
            layout.labels.push({ text: node.name, x: node.x + leftPad + 10, y: node.y + topPad + (node.labelOffsetY ?? -8), anchor: 'start' });
            if (node.dot !== false) layout.dots.push([node.x + leftPad, node.y + topPad]);
        }
    }
    const gx = block.anchorX + leftPad, gy = block.height + topPad;
    if (ground) {
        layout.ground = { x: gx, y: gy };
    } else {
        layout.referencePort = { name: bottom, x: gx, y: gy + 12 };
        layout.wires.push([gx, gy, gx, gy + 12]);
        layout.labels.push({ text: bottom, x: gx, y: gy + 33, anchor: 'middle' });
    }
    if (block.bottomSpan[0] < block.anchorX || block.bottomSpan[1] > block.anchorX) layout.dots.push([gx, gy]);
    layout.dots = dedupeDots(layout.dots);
    const diagram = {
        mode: 'spice',
        title: parsed.title || parsed.subcircuit?.name || '',
        comments,
        layout,
        points: [], wires: [],
        size: { width, height },
        netlist: buildNetlist(parsed),
        warnings: []
    };
    if (parsed.subcircuit) diagram.subcircuit = { name: parsed.subcircuit.name, ports };
    for (const warning of diagram.warnings) options.onWarning?.(warning);
    return diagram;
}
