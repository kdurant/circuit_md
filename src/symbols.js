// 图符按 KiCad 默认符号的几何比例绘制。双端元件以水平方向为基准，渲染时旋转为竖直方向。
const resistor = '<path d="M-26 0H-17.33M26 0H17.33"/><rect x="-17.33" y="-6.94" width="34.66" height="13.88"/>';
const capacitor = '<path d="M-26 0H-6.93M26 0H6.93"/><path d="M-5.2 -13.87V13.87M5.2 -13.87V13.87" stroke-width="3.6"/>';
const inductor = '<path d="M-26 0H-17.33a4.33 4.33 0 0 1 8.67 0 4.33 4.33 0 0 1 8.67 0 4.33 4.33 0 0 1 8.67 0 4.33 4.33 0 0 1 8.67 0H26"/>';
const diode = '<path d="M-26 0H-8.67M-8.67 -8.67V8.67L8.67 0ZM8.67 -8.67V8.67M8.67 0H26"/>';
const source = '<circle r="17.33"/><path d="M-34.67 0H-17.33M17.33 0H34.67"/>';
const transistorBody = '<path d="M-34.67 0H4.33M4.33 -13V13M4.33 -4.33L17.33 -17.33L17.33 -34.67M4.33 4.33L17.33 17.33L17.33 34.67" stroke-width="2.1"/><path d="M4.33 -13V13" stroke-width="3.6"/><circle cx="8.67" cy="0" r="19.24"/>';
const nmosBody = '<path d="M-34.67 0H-17.33M-17.33 -13V13M-9 -13V-5M-9 -4V4M-9 5V13M17.33 -34.67V-9H-9M17.33 34.67V9H-9"/><path d="M-17.33 -13V13" stroke-width="3.4"/>';
export const symbols = {
    R: resistor,
    C: capacitor,
    L: inductor,
    D: diode,
    V: source + '<path d="M-13.75 0h8M-9.75 -4v8M9.75 -4v8"/>',
    I: source + '<path d="M-10 0H10L4 -5m6 5L4 5"/>',
    NPN: transistorBody + '<path d="M15.2 15.2L9.4 13.4L11.6 9.6Z" fill="currentColor"/>',
    PNP: transistorBody + '<path d="M6.8 6.8L12.6 8.6L10.4 12.4Z" fill="currentColor"/>',
    NMOS: nmosBody + '<path d="M-1 0L-6 -3V3Z" fill="currentColor"/>',
    PMOS: nmosBody + '<path d="M-8 0L-3 -3V3Z" fill="currentColor"/>',
    OPAMP: '<path d="M-52 -17.33H-34.67M-52 17.33H-34.67M34.67 0H52"/><path d="M-34.67 -34.67L34.67 0L-34.67 34.67Z"/><path d="M-27 -12H-19" stroke-width="1.8"/><path d="M-27 12H-19M-23 8V16" stroke-width="1.8"/>',
    E: '<path d="M0 -34.67V-17.33M0 17.33V34.67M-34.67 -34.67V-17.33M-34.67 17.33V34.67"/><circle cx="-34.67" cy="0" r="17.33"/><path d="M0 -17.33L17.33 0 0 17.33 -17.33 0Z"/><text x="-34.67" y="4" text-anchor="middle" fill="currentColor" stroke="none" font-size="12" font-weight="600">V</text>'
};
