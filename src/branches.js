import { isTwoPin } from './model.js';

// 把两个分叉点之间的串联器件折叠为一条支路。保留遍历时的入脚，反向器件不能交换极性。
export function findBranchGroups(netlist, isSupply) {
    const adjacent = new Map(netlist.nets.map(net => [net.name, []]));
    const stops = new Set();
    const hasRail = netlist.nets.some(net => net.name === 'GND' || isSupply(net.name));
    for (const net of netlist.nets) {
        if (net.pins.length !== 2 || isSupply(net.name) || net.name === 'GND' ||
            (!hasRail && !net.name.startsWith('N$'))) stops.add(net.name);
    }
    for (const part of netlist.components) {
        const complete = part.pins.every(pin => pin.net !== null);
        for (const pin of part.pins) {
            if (pin.net === null) continue;
            if (complete && isTwoPin(part.kind)) adjacent.get(pin.net).push(part);
            else stops.add(pin.net);
        }
    }
    const seen = new Set();
    const groups = new Map();
    for (const start of stops) {
        for (const first of adjacent.get(start)) {
            if (seen.has(first)) continue;
            const branch = [];
            let current = start, part = first;
            while (part && !seen.has(part)) {
                seen.add(part);
                const [a, b] = part.pins;
                branch.push({ part, reverse: a.net !== current });
                current = a.net === current ? b.net : a.net;
                if (stops.has(current)) break;
                part = adjacent.get(current).find(next => next !== part);
            }
            if (current === start) continue;
            const flip = start === 'GND' || (isSupply(current) && !isSupply(start));
            const from = flip ? current : start, to = flip ? start : current;
            if (flip) {
                branch.reverse();
                for (const edge of branch) edge.reverse = !edge.reverse;
            }
            const key = `${from}:${to}`;
            if (!groups.has(key)) groups.set(key, { from, to, branches: [] });
            groups.get(key).branches.push(branch);
        }
    }
    // 分压中点即使有横向负载，唯一的上、下臂仍属于同一列。
    const paired = new Set();
    for (const upper of groups.values()) {
        if (!isSupply(upper.from) || upper.to === 'GND' || upper.branches.length !== 1) continue;
        const lower = groups.get(`${upper.to}:GND`);
        if (!lower || lower.branches.length !== 1 || paired.has(lower)) continue;
        const key = `${upper.from}:GND`;
        if (!groups.has(key)) groups.set(key, { from: upper.from, to: 'GND', branches: [] });
        const bank = groups.get(key);
        bank.tapped = true;
        bank.branches.push([...upper.branches[0], ...lower.branches[0]]);
        paired.add(lower);
    }
    return [...groups.values()].filter(({ from, to, branches }) =>
        branches.length > 1 || (isSupply(from) && to === 'GND' && branches[0].length === netlist.components.length));
}
