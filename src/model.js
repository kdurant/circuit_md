const twoPins = { 1: 'left', 2: 'right' };
const twoPinKinds = 'R C L D V CP LED PD ZD SD SW VAC I BAT F XTAL'.split(' ');
// 端口方向只供布局使用，电气连接以引脚名为准。
const controlledPins = { CP: 'leftTop', CN: 'leftBottom', P: 'up', N: 'down' };
export const pinMaps = {
    ...Object.fromEntries(twoPinKinds.map(kind => [kind, twoPins])),
    NPN: { B: 'left', C: 'up', E: 'down' },
    PNP: { B: 'left', E: 'up', C: 'down' },
    NMOS: { G: 'left', D: 'up', S: 'down' },
    PMOS: { G: 'left', S: 'up', D: 'down' },
    RV: { W: 'left', A: 'up', B: 'down' },
    OPAMP: { 'IN+': 'leftTop', 'IN-': 'leftBottom', OUT: 'right' },
    VCVS: controlledPins, VCCS: controlledPins, CCVS: controlledPins, CCCS: controlledPins
};

export function isTwoPin(kind) {
    return pinMaps[kind] === twoPins;
}

export function fail(line, message) {
    throw new SyntaxError(`第 ${line} 行：${message}`);
}
