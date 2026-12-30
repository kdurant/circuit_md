import { escapeXml, renderCircuit } from './renderer.js';
import { parseSpice } from './spice.js';

export { renderCircuit };
export { isSpiceSource, parseSpice as parseCircuit } from './spice.js';

export function buildNetlist(source, options) {
    return parseSpice(source, options).netlist;
}

export default function installCircuit(md) {
    const renderFence = md.renderer.rules.fence;
    md.renderer.rules.fence = (tokens, index, options, env, self) => {
        const token = tokens[index];
        const info = token.info.trim();
        if (info !== 'circuit' && info !== 'spice') return renderFence(tokens, index, options, env, self);
        try {
            const warnings = [];
            const svg = renderCircuit(token.content, {
                onWarning({ line, message }) {
                    warnings.push(`警告 · 第 ${line} 行：${escapeXml(message)}`);
                }
            });
            const notice = warnings.length ? `<pre class="circuit-warning">${warnings.join('\n')}</pre>\n` : '';
            return `${notice}<div class="circuit">${svg}</div>\n`;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            return `<pre class="circuit-error">${escapeXml(error.message)}</pre>\n`;
        }
    };
}
