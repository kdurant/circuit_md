const resistor = '<path d="M-26 0h6l4 -8 8 16 8 -16 8 16 8 -16 4 8h6"/>';
const diode = '<path d="M-26 0h16m0 -12v24L10 0zM10 -12v24M10 0h16"/>';
const source = '<circle r="21"/><path d="M-26 0h5m42 0h5"/>';
const transistor = '<path d="M-26 0h12M-14 -14v28M0 -26v10L-14 -6m0 12L0 16v10"/>';
const mosfet = '<path d="M-26 0h10m0 -14v28M-11 -15v7m0 5v6m0 5v7M0 -26v14h-11m0 24H0v14M-11 0H0v12"/>';
const diamond = '<path d="M0 -26L20 0 0 26 -20 0Z"/>';
const voltageOutput = diamond + '<path d="M-5 -9H5M0 -14v10M-5 10H5"/>';
const currentOutput = diamond + '<path d="M0 -13V13l-6 -7m6 7l6 -7"/>';
const voltageControl = '<path d="M-48 -14h8m-8 28h8M-40 -7h8m-4 -4v8M-40 7h8"/><circle cx="-38" cy="-14" r="2"/><circle cx="-38" cy="14" r="2"/>';
const currentControl = '<path d="M-48 -14h10v28h-10M-43 -3l5 6 5 -6"/>';
export const symbols = {
    R: resistor,
    C: '<path d="M-26 0h21m0 -15v30M26 0H5m0 -15v30"/>',
    L: '<path d="M-26 0h2a6 7 0 0 1 12 0 6 7 0 0 1 12 0 6 7 0 0 1 12 0 6 7 0 0 1 12 0h2"/>',
    D: diode,
    V: source + '<path d="M-14 0h9m-4.5 -4.5v9M9 -4.5v9"/>',
    CP: '<path d="M-26 0h21m0 -15v30M26 0H4M8 -15Q0 0 8 15M-20 -10h8m-4 -4v8"/>',
    LED: diode + '<path d="M-6 -12l8 -8h-5m5 0v5M4 -12l8 -8H7m5 0v5"/>',
    PD: diode + '<path d="M2 -20l-8 8v-5m0 5h5M12 -20l-8 8v-5m0 5h5"/>',
    ZD: diode + '<path d="M5 -16l5 4m0 24l5 4"/>',
    SD: diode + '<path d="M4 -8v-4h6m0 24h6V8"/>',
    SW: '<path d="M-26 0h12m28 0h12M-10 -1L11 -14"/><circle cx="-12" r="2"/><circle cx="12" r="2"/>',
    VAC: source + '<path d="M-14 0Q-7 -16 0 0T14 0"/>',
    I: source + '<path d="M-12 0H12L5 -6m7 6L5 6"/>',
    BAT: '<path d="M-26 0h14m0 -15v30M-4 -8V8M4 -15v30M12 -8V8m0 -8h14M-23 -9h7m-3.5 -3.5v7"/>',
    F: '<rect x="-17" y="-6" width="34" height="12"/><path d="M-26 0H26"/>',
    XTAL: '<rect x="-5" y="-14" width="10" height="28"/><path d="M-26 0h16m0 -10v20M26 0H10m0 -10v20"/>',
    NPN: transistor + '<path fill="currentColor" d="M-1 15l-8 -2 4 -6z"/>',
    PNP: `<g transform="scale(1 -1)">${transistor}<path fill="currentColor" d="M-12 7l8 2 -4 6z"/></g>`,
    NMOS: mosfet + '<path fill="currentColor" d="M-10 0l6 -3v6z"/>',
    PMOS: `<g transform="scale(1 -1)">${mosfet}<path fill="currentColor" d="M-1 0l-6 -3v6z"/></g>`,
    RV: `<g transform="rotate(90)">${resistor}</g><path d="M-26 0h17l-6 -5m6 5l-6 5"/>`,
    OPAMP: '<path d="M-22 -28L26 0 -22 28ZM-48 -14h26m-26 28h26M-18 -14h8m-4 -4v8M-18 14h8"/>',
    VCVS: voltageControl + voltageOutput,
    VCCS: voltageControl + currentOutput,
    CCVS: currentControl + voltageOutput,
    CCCS: currentControl + currentOutput
};
