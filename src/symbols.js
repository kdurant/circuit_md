const resistor = '<path d="M-26 0h6l4 -8 8 16 8 -16 8 16 8 -16 4 8h6"/>';
const diode = '<path d="M-26 0h16m0 -12v24L10 0zM10 -12v24M10 0h16"/>';
const source = '<circle r="21"/><path d="M-26 0h5m42 0h5"/>';
export const symbols = {
    R: resistor,
    C: '<path d="M-26 0h21m0 -15v30M26 0H5m0 -15v30"/>',
    L: '<path d="M-26 0h2a6 7 0 0 1 12 0 6 7 0 0 1 12 0 6 7 0 0 1 12 0 6 7 0 0 1 12 0h2"/>',
    D: diode,
    V: source + '<path d="M-14 0h9m-4.5 -4.5v9M9 -4.5v9"/>',
    I: source + '<path d="M-12 0H12L5 -6m7 6L5 6"/>'
};
