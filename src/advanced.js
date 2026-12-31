// 非串并联网络与多端器件的教材式布局。坐标单位为像素，统一输出与主布局相同的数据结构。
function fail(line, message) {
    throw new SyntaxError(`第 ${line} 行：${message}`);
}

const twoPinKinds = new Set(['R', 'C', 'L', 'D', 'V', 'I', 'F']);
const transistorKinds = new Set(['NPN', 'PNP', 'NMOS', 'PMOS']);

function textWidth(text) {
    return Array.from(String(text)).reduce((sum, char) => sum + (char.charCodeAt(0) < 128 ? 10 : 15), 0);
}

function halfLength(kind) {
    return kind === 'V' || kind === 'I' ? 34.67 : 26;
}

function labelGap(kind) {
    return kind === 'V' || kind === 'I' || kind === 'F' ? 23
        : kind === 'C' ? 19 : kind === 'L' ? 12 : kind === 'D' ? 15 : transistorKinds.has(kind) ? 32 : kind === 'E' ? 24 : 15;
}

function rotate(x, y, degrees) {
    const rad = degrees * Math.PI / 180;
    return [x * Math.cos(rad) - y * Math.sin(rad), x * Math.sin(rad) + y * Math.cos(rad)];
}

function createCanvas() {
    const components = [], wires = [], dots = [], internal = [];
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const touch = (x, y) => {
        bounds.minX = Math.min(bounds.minX, x);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.maxY = Math.max(bounds.maxY, y);
    };
    function add(name, kind, value, x, y, angle = 90, options = {}) {
        const point = { name, kind, value, angle, cx: x, cy: y, ...options };
        if (options.horizontalLabel || (Math.abs(angle % 180) === 0 && twoPinKinds.has(kind))) {
            point.labelX = 0;
            point.labelY = -20;
            point.labelAnchor = 'middle';
        } else if (options.labelX === undefined) {
            point.labelX = labelGap(kind);
            point.labelY = -4;
            point.labelAnchor = 'start';
        }
        if (point.hidden) return point;
        components.push(point);
        if (kind === 'OPAMP') {
            touch(x - 58, y - 44); touch(x + 60, y + 44);
        } else if (kind === 'X') {
            touch(x - point.bodyWidth / 2, y - point.bodyHeight / 2);
            touch(x + point.bodyWidth / 2, y + point.bodyHeight / 2);
        } else if (transistorKinds.has(kind)) {
            touch(x - 42, y - 42); touch(x + 44, y + 42);
        } else if (kind === 'E') {
            touch(x - 58, y - 40); touch(x + 42, y + 40);
        } else if (point.horizontalLabel || (Math.abs(angle % 180) === 0)) {
            const half = halfLength(kind);
            touch(x - half - 8, y - 42); touch(x + half + 8, y + 24);
        } else {
            touch(x - 24, y - 40); touch(x + 24, y + 40);
        }
        const labelWidth = textWidth(kind === 'OPAMP' ? value : `${name} ${value}`);
        const labelX = x + point.labelX;
        const labelY = y + point.labelY;
        const labelLeft = labelX - (point.labelAnchor === 'middle' ? labelWidth / 2
            : point.labelAnchor === 'end' ? labelWidth : 0);
        touch(labelLeft, labelY - 16);
        touch(labelLeft + labelWidth, labelY + 4);
        return point;
    }
    function segment(x1, y1, x2, y2) {
        wires.push([x1, y1, x2, y2]);
        touch(x1, y1); touch(x2, y2);
    }
    function path(points, closed = false) {
        for (let i = 1; i < points.length; i++) segment(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
        if (closed && points.length > 2) segment(points.at(-1)[0], points.at(-1)[1], points[0][0], points[0][1]);
    }
    function dot(x, y) { dots.push([x, y]); }
    function node(name, x, y, options = {}) {
        internal.push({ name, x, y, ...options });
        if (options.labelOffsetY !== undefined && (options.forceLabel || visibleName(name))) {
            touch(x + 10 + textWidth(name), y + options.labelOffsetY);
        }
    }
    function pin(point, name) {
        const angle = point.angle ?? 0;
        let local;
        if (point.kind === 'E') {
            const offsets = { 'N+': [0, -34.67], 'N-': [0, 34.67], 'C+': [-34.67, -34.67], 'C-': [-34.67, 34.67] };
            local = offsets[name];
        } else if (point.kind === 'S') {
            local = { '1': [-34.67, 0], '2': [34.67, 0], 'C+': [-17.33, 42], 'C-': [17.33, 42] }[name];
        } else if (point.kind === 'OPAMP') {
            local = { 'IN-': [-52, -17.33], 'IN+': [-52, 17.33], OUT: [52, 0] }[name];
        } else if (transistorKinds.has(point.kind)) {
            const offsets = point.kind === 'NPN' || point.kind === 'PNP'
                ? { B: [-34.67, 0], C: [17.33, -34.67], E: [17.33, 34.67] }
                : { G: [-34.67, 0], D: [17.33, -34.67], S: [17.33, 34.67] };
            local = offsets[name];
        } else {
            const half = halfLength(point.kind);
            local = name === '1' || name === 1 ? [-half, 0] : [half, 0];
        }
        const [dx, dy] = rotate(local[0], point.flipY ? -local[1] : local[1], angle);
        return { x: point.cx + dx, y: point.cy + dy };
    }
    function connect(part, firstNet, x1, y1, x2, y2) {
        const horizontal = y1 === y2;
        const firstPin = part.n1 === firstNet ? 1 : 2;
        const angle = (horizontal ? 0 : 90) + (firstPin === 1 ? 0 : 180);
        const point = add(part.name, part.kind, part.value, (x1 + x2) / 2, (y1 + y2) / 2, angle);
        const start = pin(point, firstPin);
        const end = pin(point, 3 - firstPin);
        segment(x1, y1, horizontal ? start.x : x1, horizontal ? y1 : start.y);
        segment(horizontal ? end.x : x2, horizontal ? y2 : end.y, x2, y2);
    }
    function finish({ ground, top, bottomSpan, topSpan }) {
        touch(ground.x, ground.y); touch(top.x, top.y);
        const dx = 8 - bounds.minX;
        const dy = 8 - bounds.minY;
        const width = bounds.maxX - bounds.minX + 16;
        const height = ground.y + dy;
        const shift = ([x, y]) => [x + dx, y + dy];
        const groundPos = { x: ground.x + dx, y: ground.y + dy };
        let span = bottomSpan
            ? [Math.min(...bottomSpan.map(x => x + dx)), Math.max(...bottomSpan.map(x => x + dx))]
            : [groundPos.x, groundPos.x];
        if (span[0] > span[1]) span = [span[1], span[0]];
        if (span[0] > groundPos.x) span[0] = groundPos.x;
        if (span[1] < groundPos.x) span[1] = groundPos.x;
        return {
            width, height,
            anchorX: groundPos.x,
            topSpan: topSpan ? [topSpan[0] + dx, topSpan[1] + dx] : [top.x + dx, top.x + dx],
            bottomSpan: span,
            topNode: { x: top.x + dx, y: top.y + dy },
            components: components.map(point => ({ ...point, cx: point.cx + dx, cy: point.cy + dy })),
            wires: wires.map(([x1, y1, x2, y2]) => [x1 + dx, y1 + dy, x2 + dx, y2 + dy]),
            dots: dots.map(shift),
            internal: internal.map(item => ({ ...item, x: item.x + dx, y: item.y + dy }))
        };
    }
    return { add, pin, connect, segment, path, dot, node, finish };
}

function byNodes(components, predicate) {
    const list = components.filter(predicate);
    return list;
}

function requireComponent(line, component, description) {
    if (!component) fail(line, `无法识别电路结构：缺少${description}`);
    return component;
}

export function getNodeFlowPriority(node) {
    const name = node.replace(/^\/+/, '');
    if (/^(?:v?in(?:put)?|src|source)(?:$|[\d_+.-])/i.test(name)) return -1;
    if (/^(?:v?out(?:put)?|vo|load)(?:$|[\d_+.-])/i.test(name)) return 1;
    return 0;
}

export function getDeviceFlowPriority(component, bottom) {
    if (component.kind === 'V' || (component.kind === 'I' && component.n1 === bottom)) return -1;
    return /^[RCL](?:load|l)(?:$|[\d_])/i.test(component.name) ? 1 : 0;
}

function matchBuck(instance, components, gnd) {
    const ports = new Map(instance.nodes.map((net, index) => [net, { net, name: instance.pinNames[index] }]));
    if (!ports.has(gnd) || ports.size !== instance.nodes.length) return;
    const branches = new Map();
    for (const part of components) {
        for (const node of part.nodes) {
            if (!branches.has(node)) branches.set(node, []);
            branches.get(node).push(part);
        }
    }
    const partsAt = node => branches.get(node) ?? [];
    const other = (part, node) => part.n1 === node ? part.n2 : part.n1;
    const across = (kind, a, b) => partsAt(a).find(part => part.kind === kind && other(part, a) === b);
    const shunts = node => partsAt(node).filter(part => other(part, node) === gnd);

    // 续流二极管、自举电容和向外串联的电感共同确定开关节点。
    const switches = [];
    for (const diode of partsAt(gnd)) {
        const sw = diode.n2;
        if (diode.kind !== 'D' || diode.n1 !== gnd || sw === gnd || !ports.has(sw)) continue;
        const bootstraps = partsAt(sw).filter(part => part.kind === 'C' &&
            other(part, sw) !== gnd && other(part, sw) !== sw && ports.has(other(part, sw)));
        const inductors = partsAt(sw).filter(part => part.kind === 'L' && !ports.has(other(part, sw)));
        if (bootstraps.length !== 1 || inductors.length !== 1) continue;
        const [bootstrap] = bootstraps, [inductor] = inductors;
        switches.push({ diode, sw, bootstrap, inductor, bst: other(bootstrap, sw), afterInductor: other(inductor, sw) });
    }
    if (switches.length !== 1) return;
    const [{ diode, sw, bootstrap, inductor, bst, afterInductor }] = switches;
    const remaining = new Set([...ports.keys()].filter(net => ![gnd, sw, bst].includes(net)));

    // 输出在电感之后，可隔一个串联电阻；输出经分压电阻回到芯片。
    const outputCandidates = [{ output: afterInductor }];
    for (const part of partsAt(afterInductor)) {
        const node = other(part, afterInductor);
        if (part.kind === 'R' && node !== afterInductor && !ports.has(node)) {
            outputCandidates.push({ output: node, seriesLoss: part });
        }
    }
    const feedbacks = [];
    for (const candidate of outputCandidates) {
        for (const feedbackHigh of partsAt(candidate.output)) {
            const fb = other(feedbackHigh, candidate.output);
            if (feedbackHigh.kind !== 'R' || !remaining.has(fb)) continue;
            const feedbackLow = across('R', fb, gnd);
            if (feedbackLow) feedbacks.push({ ...candidate, fb, feedbackHigh, feedbackLow });
        }
    }
    if (feedbacks.length !== 1) return;
    const [{ output, seriesLoss, fb, feedbackHigh, feedbackLow }] = feedbacks;
    remaining.delete(fb);

    // 优先选直接供电的输入；存在多个候选时，用对地滤波电容进一步区分。
    const powered = [...remaining].filter(net => across('V', net, gnd));
    const inputCandidates = powered.length === 1 ? powered
        : (powered.length ? powered : [...remaining]).filter(net => across('C', net, gnd));
    if (inputCandidates.length !== 1) return;
    const [vin] = inputCandidates;
    remaining.delete(vin);
    const inputParts = shunts(vin).sort((a, b) => getDeviceFlowPriority(a, gnd) - getDeviceFlowPriority(b, gnd));
    const outputParts = shunts(output);

    // 剩下的引脚按外围支路分为使能、对地设定电阻和串联 RC 补偿，可省略。
    let enable, setting, compensation;
    for (const net of remaining) {
        const pullUp = across('R', net, vin);
        const pullDown = across('R', net, gnd);
        const directDrive = across('V', net, gnd);
        const outside = partsAt(net).filter(part => !ports.has(other(part, net)));
        const driver = outside.find(part => part.kind === 'R' && across('V', other(part, net), gnd));
        const rc = outside.find(part => {
            const node = other(part, net);
            return node !== output && node !== afterInductor &&
                (part.kind === 'C' && across('R', node, gnd) || part.kind === 'R' && across('C', node, gnd));
        });
        if (pullUp || directDrive || driver || !partsAt(net).length) {
            if (enable) return;
            const driveNet = driver ? other(driver, net) : net;
            enable = { net, pullUp, pullDown, driver, driveNet, source: across('V', driveNet, gnd) };
        } else if (rc) {
            if (compensation) return;
            const node = other(rc, net);
            compensation = { net, node, first: rc, second: across(rc.kind === 'C' ? 'R' : 'C', node, gnd),
                parallel: across('C', net, gnd) };
        } else if (pullDown) {
            if (setting) return;
            setting = { net, resistor: pullDown };
        } else {
            return;
        }
    }
    const drawn = [...inputParts, ...outputParts, bootstrap, diode, inductor, seriesLoss, feedbackHigh, feedbackLow,
        setting?.resistor, compensation?.first, compensation?.second, compensation?.parallel,
        enable?.pullUp, enable?.pullDown, enable?.driver, enable?.source].filter(Boolean);
    if (!inputParts.length || drawn.length !== components.length || new Set(drawn).size !== components.length) return;
    return { ports, gnd, vin, sw, bst, fb, output, afterInductor, inputParts, outputParts, bootstrap, diode, inductor,
        seriesLoss, feedbackHigh, feedbackLow, enable, setting, compensation };
}

function layoutBuck(instance, circuit) {
    const { ports, gnd, vin, sw, bst, fb, output, afterInductor, inputParts, outputParts, bootstrap, diode, inductor,
        seriesLoss, feedbackHigh, feedbackLow, enable, setting, compensation } = circuit;
    const en = enable?.net, freq = setting?.net, comp = compensation?.net;

    const canvas = createCanvas();
    const { connect } = canvas;
    const powerY = 112, enableY = 202, frequencyY = 268, bootstrapY = 28, feedbackY = 204, compensationY = 274;
    const groundY = 500;
    const groundColumns = new Set();

    function drop(part, net, x, y) {
        connect(part, net, x, y, x, groundY);
        groundColumns.add(x);
    }

    function drawShunts(parts, net, startX) {
        let x = startX;
        return parts.map(part => {
            const column = x;
            drop(part, net, column, powerY);
            x += Math.max(112, textWidth(`${part.name} ${part.value}`) + 52);
            return column;
        });
    }

    function mark(net, x, y, junction = false) {
        canvas.node(net, x, y, { dot: false, forceLabel: true, labelOffsetY: 22 });
        if (junction) canvas.dot(x, y);
    }

    const inputColumns = drawShunts(inputParts, vin, 0);
    const lastInput = inputParts.at(-1);
    const inputClearance = Math.max(112, textWidth(`${lastInput.name} ${lastInput.value}`) + 52);
    const enableLead = enable?.driver ? 221 : enable?.source ? 112 : 0;
    const enableInset = 216;
    const left = inputColumns.at(-1) + inputClearance + (enable ? enableInset : setting ? 58 : 0) + enableLead;
    const right = left + 174;
    const chipTop = 0, chipBottom = 316;
    const cx = (left + right) / 2, cy = (chipTop + chipBottom) / 2;
    const pins = [
        [vin, left, powerY], [en, left, enableY], [freq, left, frequencyY],
        [bst, right, bootstrapY], [sw, right, powerY], [fb, right, feedbackY], [comp, right, compensationY],
        [gnd, cx, chipBottom]
    ].filter(([net]) => net !== undefined).map(([net, x, y]) => ({ ...ports.get(net), x: x - cx, y: y - cy }));
    canvas.add(instance.name, instance.kind, instance.value, cx, cy, 0, {
        bodyWidth: right - left, bodyHeight: chipBottom - chipTop, pins,
        labelX: 0, labelY: chipTop - cy - 12, labelAnchor: 'middle'
    });

    const enX = left - enableInset, freqX = left - 58;
    const inputTaps = [...inputColumns, ...(enable?.pullUp ? [enX] : []), left];
    canvas.path(inputTaps.map(x => [x, powerY]));
    for (const x of inputTaps.slice(1, -1)) canvas.dot(x, powerY);
    mark(vin, 0, powerY);
    if (enable) {
        if (enable.pullUp) connect(enable.pullUp, vin, enX, powerY, enX, enableY);
        if (enable.pullDown) drop(enable.pullDown, en, enX, enableY);
        if (enable.driver) {
            const sourceX = enX - enableLead;
            drop(enable.source, enable.driveNet, sourceX, enableY);
            connect(enable.driver, enable.driveNet, sourceX, enableY, enX, enableY);
            mark(enable.driveNet, sourceX, enableY);
        } else if (enable.source) {
            const sourceX = enX - enableLead;
            drop(enable.source, en, sourceX, enableY);
            canvas.segment(sourceX, enableY, enX, enableY);
        }
        const enableBranches = [enable.pullUp, enable.pullDown, enable.source].filter(Boolean).length;
        const enableTap = enableBranches ? enX : left - 20;
        canvas.segment(enableTap, enableY, left, enableY);
        mark(en, enableTap, enableY, enableBranches > 1);
    }
    if (setting) {
        canvas.segment(freqX, frequencyY, left, frequencyY);
        drop(setting.resistor, freq, freqX, frequencyY);
        mark(freq, freqX, frequencyY);
    }

    const bstX = right + 94, swX = right + 234;
    canvas.segment(right, bootstrapY, bstX, bootstrapY);
    connect(bootstrap, bst, bstX, bootstrapY, bstX, powerY);
    canvas.path([[right, powerY], [bstX, powerY], [swX, powerY]]);
    canvas.dot(bstX, powerY);
    drop(diode, sw, swX, powerY);
    mark(bst, bstX, bootstrapY);
    mark(sw, swX, powerY, true);
    const inductorEnd = swX + Math.max(170, textWidth(`${inductor.name} ${inductor.value}`) + 40);
    connect(inductor, sw, swX, powerY, inductorEnd, powerY);
    const outputStart = seriesLoss ? inductorEnd + Math.max(160, textWidth(`${seriesLoss.name} ${seriesLoss.value}`) + 40) : inductorEnd;
    if (seriesLoss) {
        mark(afterInductor, inductorEnd, powerY);
        connect(seriesLoss, afterInductor, inductorEnd, powerY, outputStart, powerY);
    }
    const feedbackX = outputStart + 106;
    canvas.segment(outputStart, powerY, feedbackX, powerY);
    connect(feedbackHigh, output, feedbackX, powerY, feedbackX, feedbackY);
    canvas.segment(right, feedbackY, feedbackX, feedbackY);
    drop(feedbackLow, fb, feedbackX, feedbackY);
    mark(fb, feedbackX, feedbackY, true);
    const outputTaps = [feedbackX, ...drawShunts(outputParts, output, feedbackX + 129)];
    canvas.path(outputTaps.map(x => [x, powerY]));
    for (const x of outputTaps.slice(0, -1)) canvas.dot(x, powerY);
    mark(output, outputTaps.at(-1), powerY);

    if (compensation) {
        const compX = right + 92, compMiddleY = 386;
        canvas.segment(right, compensationY, compX, compensationY);
        connect(compensation.first, comp, compX, compensationY, compX, compMiddleY);
        drop(compensation.second, compensation.node, compX, compMiddleY);
        mark(comp, compX, compensationY, Boolean(compensation.parallel));
        mark(compensation.node, compX, compMiddleY);
        if (compensation.parallel) {
            const extraX = compX + 215;
            canvas.segment(compX, compensationY, extraX, compensationY);
            drop(compensation.parallel, comp, extraX, compensationY);
        }
    }
    canvas.segment(cx, chipBottom, cx, groundY);
    groundColumns.add(cx);
    const span = [...groundColumns].sort((a, b) => a - b);
    canvas.path(span.map(x => [x, groundY]));
    for (const x of span.slice(1, -1)) canvas.dot(x, groundY);
    const block = canvas.finish({
        ground: { x: cx, y: groundY }, top: { x: 0, y: powerY }, bottomSpan: [span[0], span.at(-1)]
    });
    block.hideTopLabel = true;
    return block;
}

function matchParallelDiodeBank(instance, components, gnd) {
    const ports = new Map(instance.nodes.map((net, index) => [net, { net, name: instance.pinNames[index] }]));
    if (!ports.has(gnd) || ports.size !== instance.nodes.length) return;
    const byNet = new Map();
    for (const part of components) {
        for (const net of part.nodes) {
            if (!byNet.has(net)) byNet.set(net, []);
            byNet.get(net).push(part);
        }
    }
    const at = net => byNet.get(net) ?? [];
    const other = (part, net) => part.n1 === net ? part.n2 : part.n1;
    const groups = new Map();
    for (const diode of components.filter(part => part.kind === 'D')) {
        const { n1: rail, n2: cathode } = diode;
        if (rail === gnd || cathode === gnd || rail === cathode || ports.has(rail)) continue;
        const probes = at(cathode).filter(part => part !== diode);
        const probe = !ports.has(cathode) && probes.length === 1 && probes[0].kind === 'V' &&
            /^[+-]?0+(?:\.0+)? (?:[TGMkmµnpf])?V$/.test(probes[0].value) ? probes[0] : undefined;
        const sink = probe ? other(probe, cathode) : cathode;
        if (!ports.has(sink) || sink === gnd) continue;
        if (!groups.has(rail)) groups.set(rail, new Map());
        const sinks = groups.get(rail);
        if (!sinks.has(sink)) sinks.set(sink, { rail, sink, arms: [] });
        sinks.get(sink).arms.push({ diode, probe });
    }
    const banks = [...groups.values()].flatMap(sinks => [...sinks.values()]).filter(bank => bank.arms.length >= 2);
    if (banks.length !== 1) return;
    const [{ rail, sink, arms }] = banks;

    // 沿独立支路反向寻找电源，保留串联阻抗和端点的对地支路。
    function traceSource(net) {
        const shunts = at(net).filter(part => ['C', 'R'].includes(part.kind) && other(part, net) === gnd);
        const visited = new Set();
        const series = [];
        let node = net;
        while (!visited.has(node)) {
            visited.add(node);
            const paths = at(node).filter(part => {
                const next = other(part, node);
                return part.kind === 'V' ? next === gnd
                    : ['R', 'L'].includes(part.kind) && next !== gnd && part !== series.at(-1);
            });
            if (paths.length !== 1) return;
            const [part] = paths;
            if (part.kind === 'V') return { net, sourceNet: node, source: part, series: series.reverse(), shunts };
            series.push(part);
            node = other(part, node);
        }
    }
    const railPower = traceSource(rail);
    const paths = [...ports.keys()].filter(net => net !== sink && net !== gnd).map(traceSource);
    if (!railPower || paths.some(path => !path)) return;
    const controls = paths.filter(path => path.shunts.some(part => part.kind === 'R') &&
        path.series.every(part => part.kind === 'R'));
    const supplies = paths.filter(path => !controls.includes(path));
    if (supplies.length !== 1 || controls.some(path => path.shunts.length !== 1)) return;
    const [driverPower] = supplies;
    const protection = components.find(part => part.kind === 'D' && part.n1 === sink && part.n2 === rail);
    const used = [protection, ...arms.flatMap(({ diode, probe }) => [diode, probe]),
        ...[railPower, ...paths].flatMap(path => [path.source, ...path.series, ...path.shunts])].filter(Boolean);
    if (used.length !== components.length || new Set(used).size !== components.length) return;
    return { ports, gnd, rail, sink, arms, railPower, driverPower, controls, protection };
}

function layoutParallelDiodeBank(instance, bank) {
    const { ports, gnd, rail, sink, arms, railPower, driverPower, controls, protection } = bank;
    const canvas = createCanvas();
    const { connect } = canvas;
    const powerY = 45, returnY = 166, top = 236, controlY = 306;
    const sinkY = Math.max(476, controlY + controls.length * 88);
    const chipBottom = sinkY + 58, groundY = chipBottom + 115;
    const grounds = [];
    const spacing = part => Math.max(112, textWidth(`${part.name} ${part.value}`) + 44);
    const mark = (net, x, y) => canvas.node(net, x, y, { dot: false, forceLabel: true, labelOffsetY: 22 });

    function drawSeries(path, start, y) {
        let x = start, net = path.sourceNet;
        for (const part of path.series) {
            const end = x + spacing(part);
            mark(net, x, y);
            connect(part, net, x, y, end, y);
            net = part.n1 === net ? part.n2 : part.n1;
            x = end;
        }
        return x;
    }

    function drawSupply(path, startX) {
        connect(path.source, path.sourceNet, startX, powerY, startX, returnY);
        canvas.segment(startX, returnY, startX, groundY);
        grounds.push(startX);
        const seriesEnd = drawSeries(path, startX, powerY);
        const taps = [seriesEnd], returns = [startX];
        let x = seriesEnd + 96;
        for (const part of path.shunts) {
            connect(part, path.net, x, powerY, x, returnY);
            taps.push(x);
            returns.push(x);
            x += spacing(part);
        }
        canvas.path([...taps, x].map(column => [column, powerY]));
        canvas.path(returns.map(column => [column, returnY]));
        for (const column of taps.slice(1)) canvas.dot(column, powerY);
        for (const column of returns.slice(0, -1)) canvas.dot(column, returnY);
        mark(path.net, seriesEnd, powerY);
        return x;
    }

    let controlX = 104;
    const entries = controls.map((path, i) => {
        const y = controlY + i * 88;
        connect(path.source, path.sourceNet, controlX, y, controlX, groundY);
        grounds.push(controlX);
        const seriesEnd = drawSeries(path, controlX, y);
        const pullX = seriesEnd + 76;
        canvas.segment(seriesEnd, y, pullX, y);
        connect(path.shunts[0], path.net, pullX, y, pullX, groundY);
        grounds.push(pullX);
        canvas.dot(pullX, y);
        mark(path.net, pullX, y);
        controlX = pullX + spacing(path.shunts[0]);
        return { net: path.net, x: pullX, y };
    });
    const supplyX = drawSupply(driverPower, 0);
    const left = Math.max(controlX, supplyX - 90), right = left + 180;
    const cx = (left + right) / 2, cy = (top + chipBottom) / 2;
    for (const entry of entries) canvas.segment(entry.x, entry.y, left, entry.y);
    if (supplyX < cx) canvas.segment(supplyX, powerY, cx, powerY);
    canvas.segment(cx, powerY, cx, top);
    canvas.segment(cx, chipBottom, cx, groundY);
    grounds.push(cx);
    const pins = [
        ...entries.map(({ net, y }) => [net, left, y]),
        [driverPower.net, cx, top], [sink, right, sinkY], [gnd, cx, chipBottom]
    ].map(([net, x, y]) => ({ ...ports.get(net), x: x - cx, y: y - cy }));
    canvas.add(instance.name, instance.kind, instance.value, cx, cy, 0, {
        bodyWidth: right - left, bodyHeight: chipBottom - top, pins,
        labelX: 0, labelY: top - cy + 45, labelAnchor: 'middle'
    });

    const bankX = drawSupply(railPower, right + 138);
    const diodeY = top + 32, probeY = (diodeY + sinkY) / 2;
    const columns = [];
    canvas.segment(bankX, powerY, bankX, diodeY);
    let x = right + 268;
    for (const { diode, probe } of arms) {
        connect(diode, rail, x, diodeY, x, probe ? probeY : sinkY);
        if (probe) {
            connect(probe, diode.n2, x, probeY, x, sinkY);
            mark(diode.n2, x, probeY);
        }
        columns.push(x);
        x += Math.max(spacing(diode), probe ? spacing(probe) : 0);
    }
    if (protection) {
        connect(protection, rail, x, diodeY, x, sinkY);
        columns.push(x);
    }
    const feedColumns = [...new Set([...columns, bankX])].sort((a, b) => a - b);
    canvas.path(feedColumns.map(column => [column, diodeY]));
    const feedJunctions = new Set(feedColumns.slice(1, -1));
    if (columns.includes(bankX)) feedJunctions.add(bankX);
    for (const column of feedJunctions) canvas.dot(column, diodeY);
    canvas.path([right, ...columns].map(column => [column, sinkY]));
    for (const column of columns.slice(0, -1)) canvas.dot(column, sinkY);
    mark(sink, right, sinkY);
    grounds.sort((a, b) => a - b);
    canvas.path(grounds.map(column => [column, groundY]));
    for (const column of grounds.slice(1, -1)) canvas.dot(column, groundY);
    const block = canvas.finish({
        ground: { x: cx, y: groundY }, top: { x: 0, y: powerY }, bottomSpan: [grounds[0], grounds.at(-1)]
    });
    block.hideTopLabel = true;
    return block;
}

function drawSubcircuit(canvas, instance, taps, lastTrackY) {
    const groups = new Map();
    for (const [index, name] of instance.pinNames.entries()) {
        const net = instance.nodes[index];
        if (!groups.has(net)) groups.set(net, { net, tap: taps.get(net), pins: [] });
        groups.get(net).pins.push({ name, net });
    }
    const ordered = [...groups.values()].sort((a, b) => (a.tap?.x ?? Infinity) - (b.tap?.x ?? Infinity));
    const wired = ordered.filter(group => group.tap);
    const bodyHeight = 44;
    let bodyWidth = 0;
    for (const { pins, net, tap } of ordered) {
        for (const pin of pins) {
            const width = Math.max(42, textWidth(pin.name) + 16, tap ? 0 : textWidth(net) + 24);
            pin.x = bodyWidth + width / 2;
            pin.y = bodyHeight / 2;
            bodyWidth += width;
        }
    }
    const firstX = wired[0]?.tap.x ?? 0, lastX = wired.at(-1)?.tap.x ?? bodyWidth;
    const cx = Math.round((firstX + lastX) / 2);
    const bottomY = lastTrackY - 48 - Math.max(0, wired.length - 1) * 18 - 32;
    const pins = ordered.flatMap(group => group.pins);
    // 引脚出线与外围节点干线错开半格，经过其他走线时不会重合成短路。
    for (const pin of pins) pin.x = Math.round(pin.x - bodyWidth / 2) + 0.5;
    canvas.add(instance.name, instance.kind, instance.value, cx, bottomY - bodyHeight / 2, 0, {
        bodyWidth, bodyHeight, pins, labelX: 0, labelY: -bodyHeight / 2 - 12, labelAnchor: 'middle'
    });

    function drawPinGroup(group, y) {
        const pinXs = group.pins.map(pin => cx + pin.x);
        for (const x of pinXs) canvas.segment(x, bottomY, x, y);
        const { tap } = group;
        const xs = tap ? [...pinXs, tap.x].sort((a, b) => a - b) : pinXs;
        if (xs.length > 1) canvas.segment(xs[0], y, xs.at(-1), y);
        for (const x of xs.slice(1, -1)) canvas.dot(x, y);
        if (tap) {
            canvas.segment(tap.x, y, tap.x, tap.y);
            if (tap.junction) canvas.dot(tap.x, tap.y);
        } else {
            canvas.node(group.net, xs[0] - 10, y, { dot: false, forceLabel: true, labelOffsetY: 16 });
        }
    }
    // 引脚按目标列排列；左转从左到右布线，右转从右到左布线。
    const turnsLeft = ({ tap, pins }) => tap.x < cx + pins[0].x;
    const routes = [...wired.filter(turnsLeft), ...wired.filter(group => !turnsLeft(group)).reverse()];
    routes.forEach((group, index) => drawPinGroup(group, bottomY + 32 + index * 18));
    for (const group of ordered.filter(group => !group.tap)) drawPinGroup(group, bottomY + 12);
}

export function layoutLayeredNetwork(parsed, bottom, { nodeLabelsAbove = false, instance } = {}) {
    const { components, nodeOrder } = parsed;
    const pinNets = new Set(instance?.nodes);
    const sources = components.filter(c => c.kind === 'V' || c.kind === 'I');
    const drivenNodes = new Set(sources.filter(c =>
        (c.kind === 'V' || (sources.length === 1 && c.n1 === bottom)) &&
        (c.n1 === bottom) !== (c.n2 === bottom)).map(c => c.n1 === bottom ? c.n2 : c.n1));
    const nodePriority = node => getNodeFlowPriority(node) || (drivenNodes.size === 1 && drivenNodes.has(node) ? -1 : 0);
    const nodes = nodeOrder.filter(node => node !== bottom).sort((a, b) => nodePriority(a) - nodePriority(b));
    const nodeIndex = new Map(nodes.map((node, index) => [node, index]));
    const groundBranches = nodes.map(() => []);
    const pairs = new Map();
    const labelWidth = comp => textWidth(`${comp.name} ${comp.value}`);
    for (const comp of components) {
        if (comp.n1 === comp.n2) fail(comp.line, `暂不支持 ${comp.name} 的两个引脚接到同一节点`);
        if (comp.n1 === bottom || comp.n2 === bottom) {
            const node = comp.n1 === bottom ? comp.n2 : comp.n1;
            groundBranches[nodeIndex.get(node)].push(comp);
            continue;
        }
        const [left, right] = [nodeIndex.get(comp.n1), nodeIndex.get(comp.n2)].sort((a, b) => a - b);
        const key = `${left}:${right}`;
        if (!pairs.has(key)) pairs.set(key, { left, right, branches: [] });
        pairs.get(key).branches.push(comp);
    }
    const groups = [...pairs.values()];
    const gapWidths = nodes.map(() => 0);
    for (const { left, branches } of groups) {
        for (const comp of branches) {
            gapWidths[left] = Math.max(gapWidths[left], 2 * halfLength(comp.kind) + 32, labelWidth(comp) + 32);
        }
    }

    const columnLabelSpace = comp => labelGap(comp.kind) + labelWidth(comp);
    let nextX = 0;
    const columnsByNode = groundBranches.map((branches, index) => {
        const branchPriority = component => {
            // 多节点电路中，未标明用途的电流源可能是负载或控制支路，保持原列顺序。
            if (component.kind === 'I' && nodes.length > 1 && nodePriority(nodes[index]) >= 0) return 0;
            return getDeviceFlowPriority(component, bottom);
        };
        branches.sort((a, b) => branchPriority(a) - branchPriority(b));
        // 无对地支路的节点也占一列，只作为水平支路的接点。
        const slots = branches.length ? branches : [null];
        return slots.map((comp, column) => {
            const x = nextX;
            const layoutGap = column === slots.length - 1 ? gapWidths[index] : 0;
            const nodeLabelSpace = column === 0 && (pinNets.has(nodes[index]) || visibleName(nodes[index]))
                ? textWidth(nodes[index]) + 28 : 0;
            const width = Math.max(comp ? columnLabelSpace(comp) + 32 : 32, layoutGap, nodeLabelSpace);
            nextX += instance ? Math.ceil(width) : width;
            return { comp, x };
        });
    });
    const canvas = createCanvas();
    const nodeRowY = 0, groundY = 128;
    const trackSpans = [];
    const trunks = new Map();
    const directPorts = new Map();
    const taps = new Map();
    for (const { left, right, branches } of groups) {
        const xLeft = columnsByNode[left].at(-1).x;
        const xRight = columnsByNode[right][0].x;
        // 跨组支路的符号也放在第一个空档，避开途中节点的竖向干线。
        const centerX = (xLeft + columnsByNode[left + 1][0].x) / 2;
        let track = right === left + 1 ? -1 : 0;
        for (const comp of branches) {
            let y = nodeRowY;
            if (track === -1) {
                for (const x of [xLeft, xRight]) directPorts.set(x, (directPorts.get(x) ?? 0) + 1);
            } else {
                while (trackSpans[track]?.some(([start, end]) => xLeft <= end && start <= xRight)) track++;
                (trackSpans[track] ??= []).push([xLeft, xRight]);
                y -= (track + 1) * 54;
                for (const x of [xLeft, xRight]) {
                    if (!trunks.has(x)) trunks.set(x, []);
                    trunks.get(x).push(y);
                }
            }
            const pin1Left = comp.n1 === nodes[left];
            const point = canvas.add(comp.name, comp.kind, comp.value, centerX, y, pin1Left ? 0 : 180);
            canvas.segment(xLeft, y, canvas.pin(point, pin1Left ? 1 : 2).x, y);
            canvas.segment(canvas.pin(point, pin1Left ? 2 : 1).x, y, xRight, y);
            track++;
        }
    }

    const groundColumns = columnsByNode.flat().filter(({ comp }) => comp);
    const minColumn = groundColumns[0]?.x ?? 0, maxColumn = groundColumns.at(-1)?.x ?? 0;
    const centerY = (nodeRowY + groundY) / 2;
    for (const [index, columns] of columnsByNode.entries()) {
        const node = nodes[index];
        const min = columns[0].x, max = columns.at(-1).x;
        if (max > min) canvas.segment(min, nodeRowY, max, nodeRowY);
        let labelY = nodeRowY;
        for (const { comp, x } of columns) {
            if (comp) {
                const pin1Top = comp.n1 !== bottom;
                const point = canvas.add(comp.name, comp.kind, comp.value, x, centerY, pin1Top ? 90 : 270);
                canvas.segment(x, nodeRowY, x, canvas.pin(point, pin1Top ? 1 : 2).y);
                canvas.segment(x, canvas.pin(point, pin1Top ? 2 : 1).y, x, groundY);
                if (x > minColumn && x < maxColumn) canvas.dot(x, groundY);
            }
            let degree = Number(Boolean(comp)) + Number(x > min) + Number(x < max) + (directPorts.get(x) ?? 0);
            const rows = trunks.get(x);
            if (x === min && pinNets.has(node)) {
                taps.set(node, { x, y: rows ? Math.min(...rows) : nodeRowY,
                    junction: rows ? rows.length > 1 || degree > 0 : degree > 1 });
            }
            if (rows) {
                const highest = Math.min(...rows);
                const lowest = degree ? nodeRowY : Math.max(...rows);
                if (lowest !== highest) canvas.segment(x, lowest, x, highest);
                for (const y of rows) if (y !== highest && y !== lowest) canvas.dot(x, y);
                if (x === min) labelY = lowest;
                degree++;
            }
            if (degree > 2) canvas.dot(x, nodeRowY);
        }
        canvas.node(node, min, labelY, {
            dot: false, labelOffsetY: nodeLabelsAbove ? -10 : 22,
            ...(pinNets.has(node) ? { forceLabel: true } : {})
        });
    }

    if (minColumn !== maxColumn) canvas.segment(minColumn, groundY, maxColumn, groundY);
    const ground = { x: (minColumn + maxColumn) / 2, y: groundY };
    let bottomSpan = [minColumn, maxColumn];
    if (instance) {
        if (pinNets.has(bottom)) {
            const returnX = -50;
            if (groundColumns.length) {
                canvas.segment(returnX, groundY, minColumn, groundY);
                if (minColumn !== maxColumn) canvas.dot(minColumn, groundY);
                bottomSpan = [returnX, maxColumn];
            } else {
                ground.x = returnX;
                ground.y = nodeRowY + 42;
                bottomSpan = [returnX, returnX];
            }
            taps.set(bottom, { x: returnX, y: ground.y });
        }
        drawSubcircuit(canvas, instance, taps, nodeRowY - trackSpans.length * 54);
    }
    const block = canvas.finish({
        ground,
        top: { x: minColumn, y: nodeRowY },
        bottomSpan
    });
    block.hideTopLabel = true;
    return block;
}

function layoutBridge(parsed, bottom) {
    const { components } = parsed;
    const diodes = components.filter(c => c.kind === 'D');
    const source = components.find(c => c.kind === 'V');
    if (!source || diodes.length !== 4) return null;
    const acp = source.n1, acn = source.n2;
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    // 根据二极管方向识别桥式整流的四个节点。
    const outputNode = diodes.find(d => d.n1 === acp && d.n2 !== bottom && d.n2 !== acn)?.n2
        ?? diodes.find(d => d.n1 === acn && d.n2 !== bottom && d.n2 !== acp)?.n2;
    const d1 = diodes.find(d => d.n1 === acp && d.n2 === outputNode);
    const d2 = diodes.find(d => d.n1 === acn && d.n2 === outputNode);
    const d3 = diodes.find(d => d.n1 === bottom && d.n2 === acp);
    const d4 = diodes.find(d => d.n1 === bottom && d.n2 === acn);
    if (!d1 || !d2 || !d3 || !d4 || new Set([d1, d2, d3, d4]).size !== 4) return null;
    const remaining = components.filter(c => c !== source && !diodes.includes(c));
    const rref = remaining.find(c => isBetween(c, acn, bottom));
    const loads = remaining.filter(c => isBetween(c, outputNode, bottom));
    if (remaining.some(c => c.kind === 'F' || (c !== rref && !loads.includes(c)))) return null;

    const canvas = createCanvas();
    // 菱形桥：左 acp、右 acn、上 out、下 GND。
    const center = { x: 300, y: 180 }, radius = 90;
    const nodes = {
        acp: { x: center.x - radius, y: center.y },
        acn: { x: center.x + radius, y: center.y },
        output: { x: center.x, y: center.y - radius },
        bottom: { x: center.x, y: center.y + radius }
    };
    const diodePoint = (comp, anodePos, cathodePos, labelX, labelY, align) => {
        const mx = (anodePos.x + cathodePos.x) / 2, my = (anodePos.y + cathodePos.y) / 2;
        const dx = cathodePos.x - anodePos.x, dy = cathodePos.y - anodePos.y;
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const point = canvas.add(comp.name, 'D', comp.value, mx, my, angle,
            { labelX, labelY, labelAnchor: align });
        const p1 = canvas.pin(point, '1'), p2 = canvas.pin(point, '2');
        canvas.segment(anodePos.x, anodePos.y, p1.x, p1.y);
        canvas.segment(p2.x, p2.y, cathodePos.x, cathodePos.y);
    };
    diodePoint(d1, nodes.acp, nodes.output, -16, -16, 'end');
    diodePoint(d2, nodes.acn, nodes.output, 16, -16, 'start');
    diodePoint(d3, nodes.bottom, nodes.acp, -16, 20, 'end');
    diodePoint(d4, nodes.bottom, nodes.acn, 0, 20, 'start');

    // AC 电源走外侧回路：acp -> 左 -> V1 -> 下方 -> 右侧 -> acn。
    const v = canvas.add(source.name, 'V', source.value, 60, (nodes.acp.y + 450) / 2, 90);
    const vp1 = canvas.pin(v, '1'), vp2 = canvas.pin(v, '2');
    canvas.path([[nodes.acp.x, nodes.acp.y], [vp1.x, nodes.acp.y], [vp1.x, vp1.y]]);
    canvas.path([[vp2.x, vp2.y], [vp2.x, 450], [520, 450], [520, nodes.acn.y], [nodes.acn.x, nodes.acn.y]]);
    canvas.dot(nodes.acn.x, nodes.acn.y);

    // Rref 在下方两侧角点之间并联，避开桥体。
    if (rref) {
        const yBranch = 395;
        const rrefOuter = nodes.acn.x + 42;
        const r = canvas.add(rref.name, rref.kind, rref.value, (nodes.bottom.x + rrefOuter) / 2, yBranch, 0);
        const rp1 = canvas.pin(r, '1'), rp2 = canvas.pin(r, '2');
        canvas.path([[nodes.bottom.x, nodes.bottom.y], [nodes.bottom.x, yBranch], [rp1.x, yBranch]]);
        canvas.path([[rp2.x, yBranch], [rrefOuter, yBranch], [rrefOuter, nodes.acn.y], [nodes.acn.x, nodes.acn.y]]);
        canvas.dot(nodes.bottom.x, nodes.bottom.y);
    }

    // 负载在右侧并联，接 out 与地。
    const topBusY = nodes.output.y;
    const rightX = Math.max(600, ...loads.map((_, i) => 610 + i * 120));
    canvas.path([[nodes.output.x, nodes.output.y], [rightX, topBusY]]);
    const groundBusY = 510;
    const loadCenters = [];
    for (const [i, comp] of loads.entries()) {
        const x = 610 + i * 120;
        const point = canvas.add(comp.name, comp.kind, comp.value, x, (topBusY + groundBusY) / 2, 90);
        const p1 = canvas.pin(point, '1'), p2 = canvas.pin(point, '2');
        canvas.path([[x, topBusY], [x, p1.y]]);
        canvas.path([[x, p2.y], [x, groundBusY]]);
        loadCenters.push(x);
        if (x < rightX) canvas.dot(x, topBusY);
    }
    canvas.path([[center.x, groundBusY], [rightX, groundBusY]]);
    canvas.path([[nodes.bottom.x, nodes.bottom.y], [nodes.bottom.x, groundBusY]]);
    for (const x of loadCenters) if (x < rightX) canvas.dot(x, groundBusY);
    canvas.dot(center.x, groundBusY);
    // 负载地线接到桥的 GND 顶点，交叉处无圆点表示不相连。
    canvas.dot(nodes.bottom.x, groundBusY);
    if (visibleName(outputNode)) canvas.node(outputNode, nodes.output.x, nodes.output.y);
    const block = canvas.finish({ ground: { x: nodes.bottom.x, y: groundBusY }, top: nodes.acp, bottomSpan: [center.x, rightX], topSpan: [nodes.acp.x, nodes.acp.x] });
    block.hideTopLabel = true;
    return block;
}

function visibleName(name) {
    return !!name && name !== 'GND' && !/^\/?Net-[-_(]/.test(name) && !/^\/?Net-_/.test(name) && !name.startsWith('_');
}

function layoutBjtSwitch(parsed, bottom, active, inputSource, topResistor, supplySource, supplyNode, inputNode, ctrlNode, topNode, bottomNode) {
    const { components } = parsed;
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const others = components.filter(c => c !== active);
    const baseResistor = requireComponent(active.line, others.find(c => c.kind === 'R' && isBetween(c, inputNode, ctrlNode)), '基极串联电阻');
    const emitterResistor = others.find(c => c.kind === 'R' && isBetween(c, bottomNode, bottom));
    const used = new Set([active, inputSource, topResistor, supplySource, baseResistor, emitterResistor]);
    const extra = components.find(c => !used.has(c));
    if (extra) fail(extra.line, `三极管开关布局暂不支持额外支路 ${extra.name}`);

    const canvas = createCanvas();
    const groundY = 530, railY = 50, baseY = 300, collectorY = 225;
    const inputX = 70, supplyX = 620, qx = 360, qy = baseY;
    const q = canvas.add(active.name, active.kind, active.value, qx, qy, 0,
        { labelX: 32, labelY: -2, labelAnchor: 'start' });
    const qCtrl = canvas.pin(q, 'B'), qTop = canvas.pin(q, 'C'), qBottom = canvas.pin(q, 'E');
    const input = canvas.add(inputSource.name, 'V', inputSource.value, inputX, (baseY + groundY) / 2, sourceAngle(inputSource, inputNode));
    const inputTop = canvas.pin(input, inputSource.n1 === inputNode ? 1 : 2);
    const inputBottom = canvas.pin(input, inputSource.n1 === inputNode ? 2 : 1);
    canvas.segment(inputX, baseY, inputX, inputTop.y);
    canvas.segment(inputX, inputBottom.y, inputX, groundY);
    const basePoint = canvas.add(baseResistor.name, 'R', baseResistor.value, (inputX + qCtrl.x) / 2, baseY, 0);
    canvas.segment(inputX, baseY, canvas.pin(basePoint, 1).x, baseY);
    canvas.segment(canvas.pin(basePoint, 2).x, baseY, qCtrl.x, qCtrl.y);
    const supply = canvas.add(supplySource.name, 'V', supplySource.value, supplyX, (railY + groundY) / 2, sourceAngle(supplySource, supplyNode));
    const supplyTop = canvas.pin(supply, supplySource.n1 === supplyNode ? 1 : 2);
    const supplyBottom = canvas.pin(supply, supplySource.n1 === supplyNode ? 2 : 1);
    canvas.segment(supplyX, railY, supplyX, supplyTop.y);
    canvas.segment(supplyX, supplyBottom.y, supplyX, groundY);
    const loadPoint = canvas.add(topResistor.name, 'R', topResistor.value, qTop.x, (railY + collectorY) / 2, 90);
    const load1 = canvas.pin(loadPoint, 1), load2 = canvas.pin(loadPoint, 2);
    canvas.segment(supplyX, railY, qTop.x, railY);
    canvas.segment(qTop.x, railY, load1.x, load1.y);
    canvas.segment(load2.x, load2.y, qTop.x, qTop.y);
    if (emitterResistor) {
        const re = canvas.add(emitterResistor.name, 'R', emitterResistor.value, qBottom.x, (qBottom.y + groundY) / 2, 90);
        canvas.segment(qBottom.x, qBottom.y, qBottom.x, canvas.pin(re, 1).y);
        canvas.segment(qBottom.x, canvas.pin(re, 2).y, qBottom.x, groundY);
    } else {
        canvas.segment(qBottom.x, qBottom.y, qBottom.x, groundY);
    }
    canvas.segment(inputX, groundY, supplyX, groundY);
    canvas.dot(qBottom.x, groundY);
    const groundX = 300;
    canvas.dot(groundX, groundY);
    canvas.node(inputNode, inputX, baseY, { labelOffsetY: -12, dot: false });
    if (visibleName(supplyNode)) canvas.node(supplyNode, supplyTop.x, railY, { labelOffsetY: -12, dot: false });
    if (visibleName(topNode)) canvas.node(topNode, qTop.x, collectorY, { labelOffsetY: -10, dot: false });
    if (visibleName(ctrlNode)) canvas.node(ctrlNode, qCtrl.x - 12, baseY, { labelOffsetY: -10, dot: false });
    if (visibleName(bottomNode) && bottomNode !== bottom) canvas.node(bottomNode, qBottom.x, qBottom.y, { labelOffsetY: 22, dot: false });
    const block = canvas.finish({
        ground: { x: groundX, y: groundY }, top: { x: inputX, y: baseY }, bottomSpan: [inputX, supplyX]
    });
    block.hideTopLabel = true;
    return block;
}

function layoutBjtBias(parsed, bottom, active, topResistor, supplySource, supplyNode, ctrlNode, topNode, bottomNode) {
    const { components } = parsed;
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const others = components.filter(c => c !== active);
    const biasTop = others.find(c => c.kind === 'R' && c !== topResistor && isBetween(c, supplyNode, ctrlNode));
    const biasBottom = others.find(c => c.kind === 'R' && isBetween(c, ctrlNode, bottom));
    const emitterResistor = others.find(c => c.kind === 'R' && isBetween(c, bottomNode, bottom));
    if (!biasTop || !biasBottom || !emitterResistor) {
        fail(active.line, `${active.name} 的偏置电路需要上、下偏置电阻和发射极电阻`);
    }
    const used = new Set([active, topResistor, supplySource, biasTop, biasBottom, emitterResistor]);
    const extra = components.find(c => !used.has(c));
    if (extra) fail(extra.line, `三极管偏置布局暂不支持额外支路 ${extra.name}`);

    const canvas = createCanvas();
    const groundY = 530, railY = 50, baseY = 300, collectorY = 225;
    const supplyX = 70, biasX = 270, qx = 400, qy = baseY;
    const q = canvas.add(active.name, active.kind, active.value, qx, qy, 0,
        { labelX: 32, labelY: -2, labelAnchor: 'start' });
    const qCtrl = canvas.pin(q, 'B'), qTop = canvas.pin(q, 'C'), qBottom = canvas.pin(q, 'E');
    const supply = canvas.add(supplySource.name, 'V', supplySource.value, supplyX, (railY + groundY) / 2, sourceAngle(supplySource, supplyNode));
    const supplyTop = canvas.pin(supply, supplySource.n1 === supplyNode ? 1 : 2);
    const supplyBottom = canvas.pin(supply, supplySource.n1 === supplyNode ? 2 : 1);
    canvas.segment(supplyX, railY, supplyX, supplyTop.y);
    canvas.segment(supplyX, supplyBottom.y, supplyX, groundY);
    const topBias = canvas.add(biasTop.name, 'R', biasTop.value, biasX, (railY + baseY) / 2, 90);
    const bottomBias = canvas.add(biasBottom.name, 'R', biasBottom.value, biasX, (baseY + groundY) / 2, 90);
    canvas.segment(biasX, railY, biasX, canvas.pin(topBias, 1).y);
    canvas.segment(biasX, canvas.pin(topBias, 2).y, biasX, baseY);
    canvas.segment(biasX, baseY, biasX, canvas.pin(bottomBias, 1).y);
    canvas.segment(biasX, canvas.pin(bottomBias, 2).y, biasX, groundY);
    canvas.segment(biasX, baseY, qCtrl.x, qCtrl.y);
    canvas.dot(biasX, railY); canvas.dot(biasX, baseY);
    const collector = canvas.add(topResistor.name, 'R', topResistor.value, qTop.x, (railY + collectorY) / 2, 90);
    canvas.segment(supplyX, railY, qTop.x, railY);
    canvas.segment(qTop.x, railY, qTop.x, canvas.pin(collector, 1).y);
    canvas.segment(qTop.x, canvas.pin(collector, 2).y, qTop.x, qTop.y);
    const re = canvas.add(emitterResistor.name, 'R', emitterResistor.value, qBottom.x, (qBottom.y + groundY) / 2, 90);
    canvas.segment(qBottom.x, qBottom.y, qBottom.x, canvas.pin(re, 1).y);
    canvas.segment(qBottom.x, canvas.pin(re, 2).y, qBottom.x, groundY);
    canvas.segment(supplyBottom.x, groundY, qBottom.x, groundY);
    canvas.dot(biasX, groundY);
    const groundX = 340;
    canvas.dot(groundX, groundY);
    if (visibleName(supplyNode)) canvas.node(supplyNode, supplyTop.x, railY, { labelOffsetY: -12, dot: false });
    if (visibleName(ctrlNode)) canvas.node(ctrlNode, biasX, baseY, { labelOffsetY: -10, dot: false });
    if (visibleName(topNode)) canvas.node(topNode, qTop.x, collectorY, { labelOffsetY: -10, dot: false });
    if (visibleName(bottomNode)) canvas.node(bottomNode, qBottom.x, qBottom.y, { labelOffsetY: 22, dot: false });
    const block = canvas.finish({
        ground: { x: groundX, y: groundY }, top: { x: supplyX, y: railY }, bottomSpan: [supplyX, qBottom.x]
    });
    block.hideTopLabel = true;
    return block;
}

function layoutBjtFollower(parsed, bottom, active, supplySource, inputSource, inputNode, ctrlNode, topNode, bottomNode) {
    const { components } = parsed;
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const others = components.filter(c => c !== active);
    const couplingInput = others.find(c => c.kind === 'C' && (c.n1 === ctrlNode || c.n2 === ctrlNode) && !(c.n1 === topNode || c.n2 === topNode));
    const outputCap = others.find(c => c.kind === 'C' && (c.n1 === bottomNode || c.n2 === bottomNode));
    if (!couplingInput || !outputCap) {
        fail(active.line, `${active.name} 的射极跟随器需要输入和输出耦合电容`);
    }
    const outputNode = outputCap.n1 === bottomNode ? outputCap.n2 : outputCap.n1;
    const biasTop = others.find(c => c.kind === 'R' && isBetween(c, topNode, ctrlNode));
    const biasBottom = others.find(c => c.kind === 'R' && isBetween(c, ctrlNode, bottom));
    const emitterResistor = others.find(c => c.kind === 'R' && isBetween(c, bottomNode, bottom));
    const load = others.find(c => c.kind === 'R' && isBetween(c, outputNode, bottom));
    if (!biasTop || !biasBottom || !emitterResistor || !load) {
        fail(active.line, `${active.name} 的射极跟随器需要完整偏置、发射极电阻和负载支路`);
    }
    const used = new Set([active, supplySource, inputSource, couplingInput, outputCap, biasTop, biasBottom, emitterResistor, load]);
    const extra = components.find(c => !used.has(c));
    if (extra) fail(extra.line, `射极跟随器布局暂不支持额外支路 ${extra.name}`);

    const canvas = createCanvas();
    const groundY = 530, railY = 50, baseY = 300;
    const supplyX = 70, inputX = 185, biasX = 330, qx = 440, qy = baseY, outX = 630;
    const q = canvas.add(active.name, active.kind, active.value, qx, qy, 0,
        { labelX: 32, labelY: -2, labelAnchor: 'start' });
    const qCtrl = canvas.pin(q, 'B'), qTop = canvas.pin(q, 'C'), qBottom = canvas.pin(q, 'E');
    const supply = canvas.add(supplySource.name, 'V', supplySource.value, supplyX, (railY + groundY) / 2, sourceAngle(supplySource, topNode));
    const supplyTop = canvas.pin(supply, supplySource.n1 === topNode ? 1 : 2);
    const supplyBottom = canvas.pin(supply, supplySource.n1 === topNode ? 2 : 1);
    canvas.segment(supplyX, railY, supplyX, supplyTop.y);
    canvas.segment(supplyX, supplyBottom.y, supplyX, groundY);
    const input = canvas.add(inputSource.name, 'V', inputSource.value, inputX, (baseY + groundY) / 2, sourceAngle(inputSource, inputNode));
    const inputTop = canvas.pin(input, inputSource.n1 === inputNode ? 1 : 2);
    const inputBottom = canvas.pin(input, inputSource.n1 === inputNode ? 2 : 1);
    canvas.segment(inputX, baseY, inputX, inputTop.y);
    canvas.segment(inputX, inputBottom.y, inputX, groundY);
    canvas.dot(inputX, baseY);
    const topBias = canvas.add(biasTop.name, 'R', biasTop.value, biasX, (railY + baseY) / 2, 90);
    const bottomBias = canvas.add(biasBottom.name, 'R', biasBottom.value, biasX, (baseY + groundY) / 2, 90);
    canvas.segment(biasX, railY, biasX, canvas.pin(topBias, 1).y);
    canvas.segment(biasX, canvas.pin(topBias, 2).y, biasX, baseY);
    canvas.segment(biasX, baseY, biasX, canvas.pin(bottomBias, 1).y);
    canvas.segment(biasX, canvas.pin(bottomBias, 2).y, biasX, groundY);
    canvas.dot(biasX, railY); canvas.dot(biasX, baseY);
    const cin = canvas.add(couplingInput.name, couplingInput.kind, couplingInput.value, (inputX + biasX) / 2, baseY, 0);
    canvas.segment(inputX, baseY, canvas.pin(cin, 1).x, baseY);
    canvas.segment(canvas.pin(cin, 2).x, baseY, qCtrl.x, qCtrl.y);
    // 集电极直接接电源。
    canvas.segment(supplyX, railY, qTop.x, railY);
    canvas.segment(qTop.x, railY, qTop.x, qTop.y);
    // 发射极输出：RE 与输出耦合支路都从发射极节点引出。
    const re = canvas.add(emitterResistor.name, 'R', emitterResistor.value, qBottom.x, (qBottom.y + groundY) / 2, 90);
    canvas.segment(qBottom.x, qBottom.y, qBottom.x, canvas.pin(re, 1).y);
    canvas.segment(qBottom.x, canvas.pin(re, 2).y, qBottom.x, groundY);
    const emitterY = qBottom.y;
    const cout = canvas.add(outputCap.name, outputCap.kind, outputCap.value, (qBottom.x + outX) / 2, emitterY, 0);
    canvas.segment(qBottom.x, emitterY, canvas.pin(cout, 1).x, emitterY);
    canvas.segment(canvas.pin(cout, 2).x, emitterY, outX, emitterY);
    canvas.dot(qBottom.x, emitterY);
    const outputLoad = canvas.add(load.name, 'R', load.value, outX, (emitterY + groundY) / 2, 90);
    canvas.segment(outX, emitterY, outX, canvas.pin(outputLoad, 1).y);
    canvas.segment(outX, canvas.pin(outputLoad, 2).y, outX, groundY);
    canvas.dot(outX, emitterY);
    canvas.segment(supplyX, groundY, outX, groundY);
    for (const x of [inputX, biasX, qBottom.x]) if (x > supplyX && x < outX) canvas.dot(x, groundY);
    const groundX = 365;
    canvas.dot(groundX, groundY);
    if (visibleName(topNode)) canvas.node(topNode, supplyTop.x, railY, { labelOffsetY: -12, dot: false });
    if (visibleName(inputNode)) canvas.node(inputNode, inputX, baseY, { labelOffsetY: -12, dot: false });
    canvas.node(outputNode, outX, emitterY);
    const block = canvas.finish({
        ground: { x: groundX, y: groundY }, top: { x: inputX, y: baseY }, bottomSpan: [supplyX, outX]
    });
    block.hideTopLabel = true;
    return block;
}

function layoutTransistor(parsed, bottom) {
    const { components } = parsed;
    const active = requireComponent(components[0].line, components.find(c => transistorKinds.has(c.kind)), '三极管或 MOS 器件');
    const isBJT = active.type === 'Q';
    const ctrlNode = active.nodes[1], topNode = active.nodes[0], bottomNode = active.nodes[2];
    const others = components.filter(c => c !== active);
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const sources = others.filter(c => c.kind === 'V');
    const hasNode = (c, node) => c.n1 === node || c.n2 === node;
    const collectorResistor = others.find(c => c.kind === 'R' && hasNode(c, topNode) && !isBetween(c, topNode, ctrlNode));
    if (isBJT && !collectorResistor) {
        const supplySource = sources.find(c => isBetween(c, topNode, bottom));
        if (supplySource) {
            const inputSource = sources.find(c => c !== supplySource && hasNode(c, bottom));
            const inputNode = inputSource ? (inputSource.n1 === bottom ? inputSource.n2 : inputSource.n1) : null;
            if (inputSource) return layoutBjtFollower(parsed, bottom, active, supplySource, inputSource, inputNode, ctrlNode, topNode, bottomNode);
        }
    }
    const topResistor = requireComponent(active.line, collectorResistor, '集电极或漏极负载电阻');
    const supplyNode = topResistor.n1 === topNode ? topResistor.n2 : topResistor.n1;
    const supplySource = requireComponent(active.line, sources.find(c => hasNode(c, supplyNode) && hasNode(c, bottom)), '主电源');
    const inputSource = sources.find(c => c !== supplySource && hasNode(c, bottom));
    const inputNode = inputSource ? (inputSource.n1 === bottom ? inputSource.n2 : inputSource.n1) : null;
    const couplingInput = others.find(c => c.kind === 'C' && hasNode(c, ctrlNode) && !hasNode(c, topNode));
    const outputCap = others.find(c => c.kind === 'C' && hasNode(c, topNode));
    if (isBJT && !couplingInput && !outputCap) {
        if (inputSource) return layoutBjtSwitch(parsed, bottom, active, inputSource, topResistor, supplySource, supplyNode, inputNode, ctrlNode, topNode, bottomNode);
        return layoutBjtBias(parsed, bottom, active, topResistor, supplySource, supplyNode, ctrlNode, topNode, bottomNode);
    }
    requireComponent(active.line, inputSource, '输入信号源');
    requireComponent(active.line, couplingInput, '输入耦合电容');
    const inputCapNode = couplingInput.n1 === ctrlNode ? couplingInput.n2 : couplingInput.n1;
    const biasTop = others.find(c => c !== topResistor && isBetween(c, supplyNode, ctrlNode));
    const biasBottom = others.find(c => c.kind === 'R' && isBetween(c, ctrlNode, bottom) && c !== topResistor);
    const emitterResistor = others.find(c => c.kind === 'R' && isBetween(c, bottomNode, bottom));
    const outputNode = outputCap ? (outputCap.n1 === topNode ? outputCap.n2 : outputCap.n1) : null;
    const load = outputNode && others.find(c => c.kind === 'R' && isBetween(c, outputNode, bottom));
    if (!biasTop || !biasBottom || !emitterResistor || !outputCap || !load) {
        fail(active.line, `${active.name} 所在放大电路的自动布局需要完整的偏置、输入/输出耦合与负载支路`);
    }
    const bypassCap = isBJT ? others.find(c => c.kind === 'C' && isBetween(c, bottomNode, bottom)) : undefined;
    const extra = others.find(c => ![topResistor, supplySource, inputSource, couplingInput, biasTop, biasBottom, emitterResistor, outputCap, load, bypassCap].includes(c));
    if (extra) fail(extra.line, `晶体管放大电路布局暂不支持额外支路 ${extra.name}`);
    const canvas = createCanvas();
    const groundY = 530;
    const railY = 50;
    const baseY = 300;
    const qx = 440, qy = baseY;
    const q = canvas.add(active.name, active.kind, active.value, qx, qy, 0,
        { labelX: 32, labelY: -2, labelAnchor: 'start' });
    const qCtrl = canvas.pin(q, isBJT ? 'B' : 'G');
    const qTop = canvas.pin(q, isBJT ? 'C' : 'D');
    const qBottom = canvas.pin(q, isBJT ? 'E' : 'S');

    // 电源与输入源。
    const supplyX = 70, inputX = 185;
    const supply = canvas.add(supplySource.name, 'V', supplySource.value, supplyX, (railY + groundY) / 2, sourceAngle(supplySource, supplyNode));
    const supplyPin1 = canvas.pin(supply, '1'), supplyPin2 = canvas.pin(supply, '2');
    const supplyTop = supplySource.n1 === supplyNode ? supplyPin1 : supplyPin2;
    const supplyBottom = supplySource.n1 === supplyNode ? supplyPin2 : supplyPin1;
    canvas.path([[supplyTop.x, railY], [supplyTop.x, supplyTop.y]]);
    canvas.path([[supplyBottom.x, supplyBottom.y], [supplyBottom.x, groundY]]);
    const input = canvas.add(inputSource.name, 'V', inputSource.value, inputX, (baseY + groundY) / 2, sourceAngle(inputSource, inputNode));
    const inputPin1 = canvas.pin(input, '1'), inputPin2 = canvas.pin(input, '2');
    const inputTop = inputSource.n1 === inputNode ? inputPin1 : inputPin2;
    const inputBottom = inputSource.n1 === inputNode ? inputPin2 : inputPin1;
    canvas.path([[inputTop.x, baseY], [inputTop.x, inputTop.y]]);
    canvas.path([[inputBottom.x, inputBottom.y], [inputBottom.x, groundY]]);
    canvas.dot(inputTop.x, baseY);

    // 基极/栅极分压支路与耦合电容。
    const biasX = 330;
    const rbTop = canvas.add(biasTop.name, biasTop.kind, biasTop.value, biasX, (railY + baseY) / 2, 90);
    const rbBot = canvas.add(biasBottom.name, biasBottom.kind, biasBottom.value, biasX, (baseY + groundY) / 2, 90);
    const rbTop1 = canvas.pin(rbTop, '1'), rbTop2 = canvas.pin(rbTop, '2');
    const rbBot1 = canvas.pin(rbBot, '1'), rbBot2 = canvas.pin(rbBot, '2');
    canvas.path([[biasX, railY], [biasX, rbTop1.y]]);
    canvas.path([[biasX, rbTop2.y], [biasX, baseY]]);
    canvas.path([[biasX, baseY], [biasX, rbBot1.y]]);
    canvas.path([[biasX, rbBot2.y], [biasX, groundY]]);
    canvas.dot(biasX, railY); canvas.dot(biasX, baseY);

    const cinX = (inputTop.x + biasX) / 2;
    const cin = canvas.add(couplingInput.name, couplingInput.kind, couplingInput.value, cinX, baseY, 0);
    const cin1 = canvas.pin(cin, '1'), cin2 = canvas.pin(cin, '2');
    canvas.segment(inputTop.x, baseY, cin1.x, cin1.y);
    canvas.segment(cin2.x, cin2.y, biasX, baseY);
    canvas.segment(biasX, baseY, qCtrl.x, qCtrl.y);
    canvas.dot(biasX, baseY);

    // 集电极/漏极电阻。
    const collectorY = 225;
    const rbLoad = canvas.add(topResistor.name, topResistor.kind, topResistor.value, qTop.x, (railY + collectorY) / 2, 90);
    const rl1 = canvas.pin(rbLoad, '1'), rl2 = canvas.pin(rbLoad, '2');
    canvas.segment(supplyTop.x, railY, rbLoad.cx, railY);
    canvas.path([[rbLoad.cx, railY], [rl1.x, rl1.y]]);
    canvas.path([[rl2.x, rl2.y], [qTop.x, qTop.y]]);
    canvas.dot(qTop.x, collectorY);

    // 发射极/源极电阻。
    const re = canvas.add(emitterResistor.name, emitterResistor.kind, emitterResistor.value, qBottom.x, (qBottom.y + groundY) / 2, 90);
    const re1 = canvas.pin(re, '1'), re2 = canvas.pin(re, '2');
    canvas.path([[qBottom.x, qBottom.y], [qBottom.x, re1.y]]);
    canvas.path([[re2.x, re2.y], [re2.x, groundY]]);
    if (bypassCap) {
        const ceX = qBottom.x + 118;
        const ce = canvas.add(bypassCap.name, bypassCap.kind, bypassCap.value, ceX, (qBottom.y + groundY) / 2, 90);
        canvas.segment(qBottom.x, qBottom.y, ceX, qBottom.y);
        canvas.dot(qBottom.x, qBottom.y);
        canvas.segment(ceX, qBottom.y, ceX, canvas.pin(ce, '1').y);
        canvas.segment(ceX, canvas.pin(ce, '2').y, ceX, groundY);
    }

    // 输出耦合与负载。
    const outX = bypassCap ? 700 : 630;
    const cout = canvas.add(outputCap.name, outputCap.kind, outputCap.value, (qTop.x + outX) / 2, collectorY, 0);
    const cout1 = canvas.pin(cout, '1'), cout2 = canvas.pin(cout, '2');
    canvas.segment(qTop.x, collectorY, cout1.x, cout1.y);
    canvas.segment(cout2.x, cout2.y, outX, collectorY);
    const rout = canvas.add(load.name, load.kind, load.value, outX, (collectorY + groundY) / 2, 90);
    const rout1 = canvas.pin(rout, '1'), rout2 = canvas.pin(rout, '2');
    canvas.path([[outX, collectorY], [outX, rout1.y]]);
    canvas.path([[rout2.x, rout2.y], [rout2.x, groundY]]);
    canvas.dot(outX, collectorY);
    canvas.node('out', outX, collectorY);

    // 地母线。
    canvas.segment(supplyBottom.x, groundY, outX, groundY);
    for (const x of [inputBottom.x, biasX, re2.x, bypassCap ? qBottom.x + 118 : re2.x]) {
        if (x > supplyBottom.x && x < outX) canvas.dot(x, groundY);
    }
    const groundX = 365;
    canvas.dot(groundX, groundY);
    canvas.node(supplyNode, supplyTop.x, railY, { labelOffsetY: -12, dot: false });
    if (visibleName(inputNode)) canvas.node(inputNode, inputTop.x, baseY);
    const block = canvas.finish({ ground: { x: groundX, y: groundY }, top: { x: supplyTop.x, y: railY }, bottomSpan: [supplyBottom.x, outX], topSpan: [supplyTop.x, supplyTop.x] });
    block.hideTopLabel = true;
    return block;
}

function sourceAngle(source, positiveNode) {
    return source.n1 === positiveNode ? 90 : 270;
}

function isOpampMacro(parsed, e1, e2, bottom) {
    const resistor = parsed.components.filter(c => c.kind === 'R');
    const capacitors = parsed.components.filter(c => c.kind === 'C');
    const pole = e2.nodes[2];
    return e1.nodes[1] === bottom && e1.nodes[2] === bottom
        && e2.nodes[1] === bottom && e2.nodes[3] === bottom
        && resistor.some(c => (c.n1 === e1.nodes[0] && c.n2 === pole) || (c.n2 === e1.nodes[0] && c.n1 === pole))
        && capacitors.some(c => (c.n1 === pole && c.n2 === bottom) || (c.n2 === pole && c.n1 === bottom));
}

function layoutVoltageFollower(components, opamp, source, sourceNode, bottom) {
    const [inputNode, , outputNode] = opamp.opampNodes;
    if ((source.n1 !== bottom && source.n2 !== bottom) || sourceNode === bottom ||
        inputNode === bottom || outputNode === bottom || [inputNode, sourceNode].includes(outputNode)) {
        fail(opamp.line, '电压跟随器需要接地的输入电源和独立的输入、输出节点');
    }
    const isResistorBetween = (c, a, b) => c.kind === 'R'
        && ((c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a));
    const inputResistor = inputNode === sourceNode ? undefined
        : requireComponent(opamp.line, components.find(c => isResistorBetween(c, sourceNode, inputNode)), '跟随器输入串联电阻');
    const load = components.find(c => isResistorBetween(c, outputNode, bottom));
    const remaining = components.filter(c => ![opamp, source, inputResistor, load].includes(c));
    let reference;
    for (const upper of remaining) {
        if (upper.kind !== 'R' || (upper.n1 !== sourceNode && upper.n2 !== sourceNode)) continue;
        const node = upper.n1 === sourceNode ? upper.n2 : upper.n1;
        if ([bottom, sourceNode, inputNode, outputNode].includes(node)) continue;
        const lower = remaining.find(c => isResistorBetween(c, node, bottom));
        if (lower) {
            reference = { upper, lower, node };
            break;
        }
    }
    const extra = remaining.find(c => c !== reference?.upper && c !== reference?.lower);
    if (extra) fail(extra.line, `电压跟随器布局暂不支持额外支路 ${extra.name}`);

    const canvas = createCanvas();
    const groundY = 460, feedbackY = 90;
    const sourceX = 70, outputX = 790, referenceX = 420;
    const op = canvas.add(opamp.name, 'OPAMP', `${opamp.name} ${opamp.model}`, 590, 205, 0,
        { labelX: 0, labelY: -44, labelAnchor: 'middle' });
    const plusPin = canvas.pin(op, 'IN+'), minusPin = canvas.pin(op, 'IN-'), outPin = canvas.pin(op, 'OUT');
    const inputY = plusPin.y;
    const sourcePoint = canvas.add(source.name, 'V', source.value, sourceX,
        (inputY + groundY) / 2, sourceAngle(source, sourceNode),
        reference ? { labelX: -23, labelY: -4, labelAnchor: 'end' } : {});
    const sourceTop = canvas.pin(sourcePoint, source.n1 === sourceNode ? 1 : 2);
    const sourceBottom = canvas.pin(sourcePoint, source.n1 === sourceNode ? 2 : 1);
    canvas.segment(sourceX, inputY, sourceX, sourceTop.y);
    canvas.segment(sourceX, sourceBottom.y, sourceX, groundY);

    function drawResistor(resistor, x1, y1, x2, y2) {
        const point = canvas.add(resistor.name, 'R', resistor.value, (x1 + x2) / 2, (y1 + y2) / 2, x1 === x2 ? 90 : 0);
        const first = canvas.pin(point, 1), second = canvas.pin(point, 2);
        canvas.segment(x1, y1, first.x, first.y);
        canvas.segment(second.x, second.y, x2, y2);
    }

    if (inputResistor) {
        drawResistor(inputResistor, sourceX, inputY, plusPin.x, inputY);
        canvas.node(inputNode, plusPin.x - 54, inputY, { labelOffsetY: 22, dot: false });
    } else {
        canvas.segment(sourceX, inputY, plusPin.x, inputY);
    }
    canvas.node(sourceNode, sourceX, inputY, { labelOffsetY: -12, dot: false });
    if (reference) {
        // 从输入电阻前分出对照支路，沿主信号线下方走线。
        const tapX = 172, referenceY = inputY + 110;
        canvas.segment(tapX, inputY, tapX, referenceY);
        canvas.dot(tapX, inputY);
        drawResistor(reference.upper, tapX, referenceY, referenceX, referenceY);
        drawResistor(reference.lower, referenceX, referenceY, referenceX, groundY);
        canvas.node(reference.node, referenceX, referenceY, { labelOffsetY: -12, dot: false });
        if (load) canvas.dot(referenceX, groundY);
    }

    // 反馈线从输出沿上方回到反相端，不穿过输入线。
    const feedbackX = minusPin.x - 30;
    canvas.path([[minusPin.x, minusPin.y], [feedbackX, minusPin.y], [feedbackX, feedbackY],
        [outputX, feedbackY], [outputX, outPin.y], [outPin.x, outPin.y]]);
    if (load) drawResistor(load, outputX, outPin.y, outputX, groundY);
    canvas.node(outputNode, outputX, outPin.y, { dot: Boolean(load) });

    const groundEnd = load ? outputX : reference ? referenceX : sourceX;
    if (sourceX !== groundEnd) canvas.segment(sourceX, groundY, groundEnd, groundY);
    const block = canvas.finish({
        ground: { x: sourceX, y: groundY }, top: { x: sourceX, y: inputY },
        bottomSpan: [sourceX, groundEnd]
    });
    block.hideTopLabel = true;
    return block;
}

function findSeriesInput(components, source, start, end) {
    const path = [];
    const visited = new Set();
    let node = start;
    let previous = source;
    while (node !== end) {
        if (visited.has(node)) return [];
        visited.add(node);
        // 中间节点必须只接前后两个器件，不能把分叉误画成串联。
        const next = components.filter(c => c !== previous && c.nodes.includes(node));
        if (next.length !== 1 || !['R', 'C'].includes(next[0].kind)) return [];
        const component = next[0];
        node = component.n1 === node ? component.n2 : component.n1;
        path.push({ component, node });
        previous = component;
    }
    return path;
}

function layoutOpampAmplifier(parsed, opamp, bottom) {
    const { components } = parsed;
    const [plusNode, invNode, outNode] = opamp.opampNodes;
    const isInstance = opamp.type === 'X';
    const resistors = components.filter(c => c.kind === 'R');
    const voltageSources = components.filter(c => c.kind === 'V');
    const v = requireComponent(opamp.line, voltageSources[0], '输入电源');
    const inputNode = v.n1 === bottom ? v.n2 : v.n1;
    if (isInstance && invNode === outNode) return layoutVoltageFollower(components, opamp, v, inputNode, bottom);
    const nonInverting = isInstance && plusNode === inputNode;
    const differential = isInstance && plusNode !== bottom && !nonInverting;
    if (isInstance && ((v.n1 !== bottom && v.n2 !== bottom) ||
        new Set([bottom, inputNode, invNode, outNode]).size !== 4)) {
        fail(opamp.line, '运放实例需要接地的输入电源和独立的反相输入、输出节点');
    }
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const allowRc = isInstance && !nonInverting && !differential;
    const sources = isInstance && !nonInverting ? voltageSources : [v];
    const inputSources = sources.map(source => ({ source, node: source.n1 === bottom ? source.n2 : source.n1 }));
    const inputs = inputSources.map(input => {
        const resistor = resistors.find(c => isBetween(c, invNode, nonInverting ? bottom : input.node));
        return { ...input, path: allowRc ? findSeriesInput(components, input.source, input.node, invNode)
            : resistor ? [{ component: resistor, node: invNode }] : [] };
    }).filter(input => !differential || input.path.length);
    const plusInput = differential ? inputSources.map(input => ({
        ...input, resistor: resistors.find(c => isBetween(c, plusNode, input.node))
    })).find(input => input.resistor) : undefined;
    const divider = differential ? resistors.find(c => isBetween(c, plusNode, bottom)) : undefined;
    const rf = resistors.find(c => isBetween(c, invNode, outNode));
    const feedback = allowRc ? components.filter(c => ['R', 'C'].includes(c.kind) && isBetween(c, invNode, outNode))
        : rf ? [rf] : [];
    const rl = resistors.find(c => isBetween(c, outNode, bottom));
    if (differential && (inputs.length !== 1 || !plusInput || !divider || new Set([plusNode, invNode, outNode]).size !== 3)) {
        fail(opamp.line, '差分运放需要两路独立输入电阻与同相端对地分压电阻');
    }
    if (!inputs[0].path.length || !feedback.length || (!isInstance && !rl)) fail(opamp.line,
        nonInverting ? '非反相运放电路缺少分压电阻或反馈电阻'
            : isInstance ? '反相运放电路缺少 R/C 输入支路或反馈支路' : '反相运放电路缺少输入电阻、反馈电阻或负载电阻');
    if (isInstance) {
        const used = new Set([opamp, ...feedback, rl, divider, plusInput?.source, plusInput?.resistor]);
        const knownNodes = new Set([bottom, invNode, outNode]);
        if (differential) knownNodes.add(plusNode);
        if (plusInput) {
            const { source, node } = plusInput;
            if (knownNodes.has(node) || (source.n1 !== bottom && source.n2 !== bottom)) {
                fail(source.line, `${source.name} 必须是独立接地的同相输入电源`);
            }
            knownNodes.add(node);
        }
        for (const { source, node, path } of inputs) {
            if ((source.n1 !== bottom && source.n2 !== bottom) || knownNodes.has(node) || !path.length) {
                fail(source.line, `${source.name} 必须接地，并经独立的输入电阻或电容连接运放输入端`);
            }
            knownNodes.add(node);
            used.add(source);
            for (const { component } of path) used.add(component);
        }
        const extra = components.find(c => !used.has(c));
        if (extra) fail(extra.line, `运放布局暂不支持额外支路 ${extra.name}`);
    }

    const canvas = createCanvas();
    const leftX = 70, inputSpacing = 92;
    let nextX = leftX;
    const inputColumns = inputs.map(({ source }) => {
        const x = nextX;
        nextX += Math.max(120, textWidth(`${source.name} ${source.value}`) + 52);
        return x;
    });
    const differentialSourceX = leftX + Math.max(180, textWidth(`${inputs[0].source.name} ${inputs[0].source.value}`) + 52);
    const inputWidth = Math.max(215, ...inputs.map(({ path }) =>
        path.length * Math.max(84, ...path.map(({ component }) => textWidth(`${component.name} ${component.value}`) + 32))));
    const extraWidth = differential ? differentialSourceX - leftX : inputColumns.at(-1) - inputColumns[0] + inputWidth - 215;
    const groundY = 500 + (inputs.length - 1) * inputSpacing;
    const opX = 400 + extraWidth, opY = 205;
    const op = canvas.add(opamp.name, 'OPAMP', isInstance ? `${opamp.name} ${opamp.model}` : 'OPAMP', opX, opY, 0,
        { labelX: 0, labelY: -44, labelAnchor: 'middle', ...(nonInverting ? { flipY: true } : {}) });
    const invPin = canvas.pin(op, 'IN-'), plusPin = canvas.pin(op, 'IN+'), outPin = canvas.pin(op, 'OUT');
    const rowY = invPin.y;
    const invX = 285 + extraWidth;
    const vx = inputColumns[0];
    const inputY = nonInverting ? plusPin.y : rowY;
    const inNode = { x: vx, y: inputY };
    function drawInputSource({ source, node }, x, y) {
        const point = canvas.add(source.name, 'V', source.value, x, (y + groundY) / 2, sourceAngle(source, node));
        const sourceTop = canvas.pin(point, source.n1 === node ? 1 : 2);
        const sourceBottom = canvas.pin(point, source.n1 === node ? 2 : 1);
        canvas.segment(x, y, x, sourceTop.y);
        canvas.segment(x, sourceBottom.y, x, groundY);
    }
    for (const [index, input] of inputs.entries()) {
        const { node, path } = input;
        const x = inputColumns[index], y = inputY + index * inputSpacing;
        drawInputSource(input, x, y);
        if (nonInverting) continue;

        const step = (invX - x) / path.length;
        for (const [position, entry] of path.entries()) {
            const startX = x + position * step, last = position === path.length - 1;
            const endX = last ? (index === 0 ? invPin.x : invX) : startX + step;
            const { name, kind, value } = entry.component;
            const point = canvas.add(name, kind, value, startX + step / 2, y, 0);
            canvas.segment(startX, y, canvas.pin(point, 1).x, y);
            canvas.segment(canvas.pin(point, 2).x, y, endX, y);
            if (!last) canvas.node(entry.node, endX, y, { labelOffsetY: 22, dot: false });
        }
        if (differential) canvas.node(node, x, y, { labelOffsetY: -12, dot: false });
        if (index > 0) {
            canvas.dot(x, groundY);
            canvas.node(node, x, y, { labelOffsetY: -10, dot: false });
            if (index < inputs.length - 1) canvas.dot(invX, y);
        }
    }
    let groundX = plusPin.x;
    if (plusInput) {
        const plusY = plusPin.y;
        const dividerX = plusPin.x - 56;
        drawInputSource(plusInput, differentialSourceX, plusY);
        const inputResistor = canvas.add(plusInput.resistor.name, 'R', plusInput.resistor.value,
            (differentialSourceX + dividerX) / 2, plusY, 0);
        canvas.segment(differentialSourceX, plusY, canvas.pin(inputResistor, 1).x, plusY);
        canvas.segment(canvas.pin(inputResistor, 2).x, plusY, plusPin.x, plusY);
        const dividerPoint = canvas.add(divider.name, 'R', divider.value, dividerX, (plusY + groundY) / 2, 90);
        canvas.segment(dividerX, plusY, dividerX, canvas.pin(dividerPoint, 1).y);
        canvas.segment(dividerX, canvas.pin(dividerPoint, 2).y, dividerX, groundY);
        canvas.dot(differentialSourceX, groundY);
        canvas.dot(dividerX, plusY);
        canvas.node(plusInput.node, differentialSourceX, plusY, { labelOffsetY: 22, dot: false });
        canvas.node(plusNode, dividerX, plusY, { labelOffsetY: 22, dot: false });
        canvas.node(invNode, invX, rowY, { labelOffsetY: -10, dot: false });
        groundX = dividerX;
    } else if (nonInverting) {
        // 同相输入在上方，反相端的分压电阻可从下方直接接地。
        const { component: resistor } = inputs[0].path[0];
        const dividerX = 210;
        const rinPoint = canvas.add(resistor.name, 'R', resistor.value, dividerX, (rowY + groundY) / 2, 90);
        const rin1 = canvas.pin(rinPoint, '1'), rin2 = canvas.pin(rinPoint, '2');
        canvas.segment(vx, inputY, plusPin.x, plusPin.y);
        canvas.path([[rin1.x, rin1.y], [dividerX, rowY], [invPin.x, invPin.y]]);
        canvas.segment(rin2.x, rin2.y, dividerX, groundY);
        groundX = dividerX;
    } else {
        if (inputs.length > 1) {
            canvas.segment(invX, rowY, invX, rowY + (inputs.length - 1) * inputSpacing);
            canvas.node(invNode, invX, rowY + inputSpacing, { labelOffsetY: -10, dot: false });
        }
        canvas.segment(plusPin.x, plusPin.y, plusPin.x, groundY);
    }
    canvas.dot(invX, rowY);

    // 并联反馈元件各占一行，两端连接到同一对竖直母线。
    const fbY = nonInverting ? 315 : 90;
    const outX = opX + 200, outY = outPin.y;
    const topFeedbackY = fbY - (feedback.length - 1) * 54;
    canvas.segment(invX, rowY, invX, topFeedbackY);
    canvas.segment(outX, topFeedbackY, outX, outY);
    for (const [index, { name, kind, value }] of feedback.entries()) {
        const y = fbY - index * 54;
        const point = canvas.add(name, kind, value, (invX + outX) / 2, y, 0);
        canvas.segment(invX, y, canvas.pin(point, 1).x, y);
        canvas.segment(canvas.pin(point, 2).x, y, outX, y);
        if (y !== topFeedbackY) {
            canvas.dot(invX, y);
            canvas.dot(outX, y);
        }
    }

    // 运放输出与负载。
    canvas.segment(outPin.x, outPin.y, outX, outY);
    canvas.dot(outX, outY);
    if (rl) {
        const rlPoint = canvas.add(rl.name, 'R', rl.value, outX, (outY + groundY) / 2, 90);
        const rl1 = canvas.pin(rlPoint, '1'), rl2 = canvas.pin(rlPoint, '2');
        canvas.segment(outX, nonInverting ? fbY : outY, outX, rl1.y);
        canvas.path([[rl2.x, rl2.y], [outX, groundY]]);
        if (nonInverting) canvas.dot(outX, fbY);
    }

    const groundEnd = rl ? outX : groundX;
    canvas.segment(leftX, groundY, groundEnd, groundY);
    canvas.node(outNode, outX, outY);
    const block = canvas.finish({ ground: { x: groundX, y: groundY }, top: inNode, bottomSpan: [leftX, groundEnd], topSpan: [vx, outX] });
    if (differential) block.hideTopLabel = true;
    return block;
}

function layoutControlled(parsed, top, bottom) {
    const { components } = parsed;
    const sources = components.filter(c => c.kind === 'E');
    if (sources.length !== 2) fail(components[0].line, '含受控源的自动布局当前支持两级 E 源级联电路');
    const [e1, e2] = sources;
    if (isOpampMacro(parsed, e1, e2, bottom)) {
        return layoutOpampAmplifier(parsed, {
            name: 'OPAMP', line: e1.line, opampNodes: [bottom, e1.nodes[3], e2.nodes[0]]
        }, bottom);
    }
    const other = components.filter(c => c.kind !== 'E');
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const has = (c, node) => c.n1 === node || c.n2 === node;
    const v = requireComponent(e1.line, other.find(c => c.kind === 'V'), '输入电源');
    const resistor = other.filter(c => c.kind === 'R');
    const capacitors = other.filter(c => c.kind === 'C');
    const e1Out = e1.nodes[0], e2Out = e2.nodes[0];
    // 反相器模板：输入 -> RIN -> E1 控制端，RF 跨接 E1，随后 RP/CP 滤波再进入 E2。
    const feedback = resistor.find(c => isBetween(c, e1.nodes[3], e2Out)) ?? resistor.find(c => isBetween(c, e1.nodes[3], e2Out));
    const rin = resistor.find(c => c !== feedback && has(c, e1.nodes[3]) && has(c, v.n1 === bottom ? v.n2 : v.n1));
    const rp = resistor.find(c => c !== feedback && c !== rin && isBetween(c, e1Out, e2.nodes[2]));
    const load = resistor.find(c => c !== feedback && c !== rin && c !== rp && isBetween(c, e2Out, bottom));
    const cp = capacitors.find(c => isBetween(c, e2.nodes[2], bottom));
    if (!feedback || !rin || !rp || !cp || !load) fail(e1.line, '受控源电路的自动布局需要完整输入、反馈、滤波和负载支路');
    const canvas = createCanvas();
    const groundY = 520;
    const e1x = 310, e2x = 620, eY = 230;
    const pE1 = canvas.add(e1.name, 'E', e1.value, e1x, eY, 0,
        { labelX: 24, labelY: -2, labelAnchor: 'start' });
    const pE2 = canvas.add(e2.name, 'E', e2.value, e2x, eY, 0,
        { labelX: 24, labelY: -2, labelAnchor: 'start' });
    const e1np = canvas.pin(pE1, 'N+'), e1nn = canvas.pin(pE1, 'N-');
    const e1cp = canvas.pin(pE1, 'C+'), e1cn = canvas.pin(pE1, 'C-');
    const e2np = canvas.pin(pE2, 'N+'), e2nn = canvas.pin(pE2, 'N-');
    const e2cp = canvas.pin(pE2, 'C+'), e2cn = canvas.pin(pE2, 'C-');

    // 输入电源与 RIN，接到 E1 控制负端。
    const rowY = e1cn.y;
    const input = canvas.add(v.name, 'V', v.value, 75, (rowY + groundY) / 2, 90);
    const ip1 = canvas.pin(input, '1'), ip2 = canvas.pin(input, '2');
    const inputPositive = v.n1 === bottom ? ip2 : ip1;
    const inputNegative = v.n1 === bottom ? ip1 : ip2;
    canvas.path([[inputPositive.x, rowY], [inputPositive.x, inputPositive.y]]);
    canvas.path([[inputNegative.x, inputNegative.y], [inputNegative.x, groundY]]);
    const inNode = { x: inputPositive.x, y: rowY };
    centerLabel(canvas, 'in', inNode.x, inNode.y);
    const rinPoint = canvas.add(rin.name, 'R', rin.value, (inNode.x + e1cn.x) / 2, rowY, 0);
    const rin1 = canvas.pin(rinPoint, '1'), rin2 = canvas.pin(rinPoint, '2');
    canvas.segment(inNode.x, rowY, rin1.x, rin1.y);
    canvas.segment(rin2.x, rin2.y, e1cn.x, e1cn.y);
    const invX = (rin2.x + e1cn.x) / 2;

    // E1 输出经 RP 到 pole，再经 CP 到地，同时送 E2 控制正端。
    const poleY = 120;
    const poleX = 490;
    const rpPoint = canvas.add(rp.name, 'R', rp.value, (e1np.x + poleX) / 2, poleY, 0);
    const rp1 = canvas.pin(rpPoint, '1'), rp2 = canvas.pin(rpPoint, '2');
    canvas.path([[e1np.x, e1np.y], [e1np.x, poleY], [rp1.x, poleY]]);
    canvas.segment(rp2.x, poleY, poleX, poleY);
    canvas.path([[poleX, poleY], [e2cp.x, poleY], [e2cp.x, e2cp.y]]);
    canvas.dot(poleX, poleY);
    const cpPoint = canvas.add(cp.name, 'C', cp.value, poleX, (poleY + groundY) / 2, 90);
    const cp1 = canvas.pin(cpPoint, '1'), cp2 = canvas.pin(cpPoint, '2');
    canvas.path([[poleX, poleY], [poleX, cp1.y]]);
    canvas.path([[cp2.x, cp2.y], [cp2.x, groundY]]);

    // 反馈 RF 从输出节点沿上方回到 inv。
    const outY = 150;
    const outX = 720;
    canvas.path([[e2np.x, e2np.y], [e2np.x, outY], [outX, outY]]);
    const rfPoint = canvas.add(feedback.name, 'R', feedback.value, (invX + outX) / 2, 90, 0);
    const rf1 = canvas.pin(rfPoint, '1'), rf2 = canvas.pin(rfPoint, '2');
    canvas.path([[invX, rowY], [invX, 90], [rf1.x, rf1.y]]);
    canvas.segment(rf2.x, rf2.y, outX, 90);
    canvas.path([[outX, 90], [outX, outY]]);
    canvas.dot(invX, rowY);
    canvas.dot(outX, outY);
    canvas.node('out', outX, outY);

    // 输出负载。
    const rlPoint = canvas.add(load.name, 'R', load.value, outX, (outY + groundY) / 2, 90);
    const rl1 = canvas.pin(rlPoint, '1'), rl2 = canvas.pin(rlPoint, '2');
    canvas.path([[outX, outY], [outX, rl1.y]]);
    canvas.path([[rl2.x, rl2.y], [rl2.x, groundY]]);

    // 各接地端汇入地母线。
    const e1GroundX = e1nn.x;
    canvas.path([[e1nn.x, e1nn.y], [e1nn.x, groundY]]);
    canvas.path([[e1cp.x, e1cp.y], [e1cp.x, 50], [35, 50], [35, groundY]]);
    canvas.path([[e2cn.x, e2cn.y], [e2cn.x, groundY]]);
    canvas.path([[e2nn.x, e2nn.y], [e2nn.x, groundY]]);
    const leftGround = 35;
    canvas.segment(leftGround, groundY, outX, groundY);
    for (const x of [inputNegative.x, e1GroundX, poleX, e2cn.x, e2nn.x, outX]) {
        if (x > leftGround && x < outX) canvas.dot(x, groundY);
    }
    const groundX = 430;
    canvas.dot(groundX, groundY);
    if (visibleName(e1.nodes[0])) canvas.node(e1.nodes[0], e1np.x, e1np.y);
    if (visibleName(e1.nodes[2])) canvas.node(e1.nodes[2], e1cp.x, e1cp.y);
    return canvas.finish({ ground: { x: groundX, y: groundY }, top: { x: inNode.x, y: inNode.y }, bottomSpan: [leftGround, outX], topSpan: [inNode.x, outX] });
}

function centerLabel(canvas, name, x, y) {
    canvas.node(name, x, y);
}

export function layoutTwoPinFallback(parsed, bottom) {
    return layoutBridge(parsed, bottom) ?? layoutLayeredNetwork(parsed, bottom);
}

function layoutControlledSwitch(parsed, bottom) {
    const { components } = parsed;
    const switches = components.filter(c => c.kind === 'S');
    const [sw] = switches;
    if (switches.length > 1) fail(switches[1].line, '当前自动布局仅支持一个压控开关');
    const isBetween = (c, a, b) => (c.n1 === a && c.n2 === b) || (c.n1 === b && c.n2 === a);
    const [contact1, contact2, positive, negative] = sw.nodes;
    if ((positive === bottom) === (negative === bottom) ||
        new Set([bottom, contact1, contact2, positive === bottom ? negative : positive]).size !== 4) {
        fail(sw.line, '压控开关布局需要独立的触点节点与单端接地的控制支路');
    }
    const controlNode = positive === bottom ? negative : positive;
    const sources = components.filter(c => c.kind === 'V');
    const supply = requireComponent(sw.line, sources.find(c =>
        isBetween(c, contact1, bottom) || isBetween(c, contact2, bottom)), '接到开关触点的主电源');
    const control = requireComponent(sw.line, sources.find(c => isBetween(c, controlNode, bottom)), '接到开关控制端的电压源');
    const supplyNode = supply.n1 === bottom ? supply.n2 : supply.n1;
    const switchedNode = supplyNode === contact1 ? contact2 : contact1;
    const series = components.find(c => c.kind === 'R' && c.nodes.includes(switchedNode) && !c.nodes.includes(bottom));
    const outputNode = series ? (series.n1 === switchedNode ? series.n2 : series.n1) : switchedNode;
    if ([supplyNode, controlNode].includes(outputNode)) fail(sw.line, '压控开关的输出必须与电源和控制节点分开');
    const loads = components.filter(c => ['R', 'C', 'L'].includes(c.kind) && isBetween(c, outputNode, bottom));
    if (!loads.length) fail(sw.line, '压控开关布局需要接地的 R/C/L 负载');
    const used = new Set([sw, supply, control, series, ...loads]);
    const extra = components.find(c => !used.has(c));
    if (extra) fail(extra.line, `压控开关布局暂不支持额外支路 ${extra.name}`);

    const canvas = createCanvas();
    const rowY = 90, controlY = 230, groundY = 470;
    const supplyX = 70, switchX = 285, outputX = 600;
    const controlX = positive === bottom ? 415 : 155;
    const point = canvas.add(sw.name, sw.kind, sw.value, switchX, rowY, 0,
        { labelX: 0, labelY: -28, labelAnchor: 'middle' });
    const leftContact = canvas.pin(point, '1'), rightContact = canvas.pin(point, '2');
    const ctrlPin = canvas.pin(point, positive === bottom ? 'C-' : 'C+');
    const groundPin = canvas.pin(point, positive === bottom ? 'C+' : 'C-');

    function drawSupply(component, node, x, y) {
        const pin1Top = component.n1 === node;
        const source = canvas.add(component.name, 'V', component.value, x, (y + groundY) / 2, pin1Top ? 90 : 270);
        canvas.segment(x, y, x, canvas.pin(source, pin1Top ? 1 : 2).y);
        canvas.segment(x, canvas.pin(source, pin1Top ? 2 : 1).y, x, groundY);
        canvas.node(node, x, y, { labelOffsetY: -12, dot: false });
    }
    drawSupply(supply, supplyNode, supplyX, rowY);
    drawSupply(control, controlNode, controlX, controlY);
    canvas.segment(supplyX, rowY, leftContact.x, rowY);
    canvas.path([[ctrlPin.x, ctrlPin.y], [ctrlPin.x, controlY], [controlX, controlY]]);
    canvas.segment(groundPin.x, groundPin.y, groundPin.x, groundY);

    if (series) {
        const resistor = canvas.add(series.name, 'R', series.value, (rightContact.x + outputX) / 2, rowY, 0);
        canvas.segment(rightContact.x, rowY, canvas.pin(resistor, 1).x, rowY);
        canvas.segment(canvas.pin(resistor, 2).x, rowY, outputX, rowY);
        canvas.node(switchedNode, rightContact.x + 12, rowY, { labelOffsetY: 22, dot: false });
    } else {
        canvas.segment(rightContact.x, rowY, outputX, rowY);
    }
    let x = outputX, lastX = outputX;
    for (const [index, load] of loads.entries()) {
        const branch = canvas.add(load.name, load.kind, load.value, x, (rowY + groundY) / 2, 90);
        canvas.segment(x, rowY, x, canvas.pin(branch, 1).y);
        canvas.segment(x, canvas.pin(branch, 2).y, x, groundY);
        if (index < loads.length - 1) {
            canvas.dot(x, rowY);
            canvas.dot(x, groundY);
        }
        lastX = x;
        x += Math.max(110, textWidth(`${load.name} ${load.value}`) + 48);
    }
    if (lastX !== outputX) canvas.segment(outputX, rowY, lastX, rowY);
    canvas.segment(supplyX, groundY, lastX, groundY);
    canvas.dot(controlX, groundY);
    canvas.node(outputNode, outputX, rowY, { labelOffsetY: -12, dot: false });
    const block = canvas.finish({
        ground: { x: groundPin.x, y: groundY }, top: { x: supplyX, y: rowY }, bottomSpan: [supplyX, lastX]
    });
    block.hideTopLabel = true;
    return block;
}

export function layoutAdvanced(parsed, top, bottom) {
    const instance = parsed.components.find(component => component.kind === 'X');
    if (instance) {
        const components = parsed.components.filter(component => component !== instance);
        const extra = components.find(component => !twoPinKinds.has(component.kind));
        if (extra) fail(extra.line, `行为子电路的外围布局暂不支持多端器件 ${extra.name}`);
        const buck = matchBuck(instance, components, bottom);
        if (buck) return layoutBuck(instance, buck);
        const bank = matchParallelDiodeBank(instance, components, bottom);
        if (bank) return layoutParallelDiodeBank(instance, bank);
        const wiredNodes = new Set(components.flatMap(component => component.nodes));
        const nodeOrder = parsed.nodeOrder.filter(node => wiredNodes.has(node));
        return layoutLayeredNetwork({ components, nodeOrder }, bottom, { instance });
    }
    if (parsed.components.some(component => component.kind === 'S')) return layoutControlledSwitch(parsed, bottom);
    const opamp = parsed.components.find(component => component.kind === 'OPAMP');
    if (opamp) return layoutOpampAmplifier(parsed, opamp, bottom);
    const currentControlledSource = parsed.components.find(component => component.kind === 'F');
    if (currentControlledSource) fail(currentControlledSource.line, '含流控电流源 F 和多端器件的混合电路暂不支持自动布局');
    const kinds = new Set(parsed.components.map(c => c.kind));
    if ([...kinds].some(kind => transistorKinds.has(kind))) return layoutTransistor(parsed, bottom);
    return layoutControlled(parsed, top, bottom);
}
