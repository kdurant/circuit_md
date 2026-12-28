import { escapeXml, renderCircuit } from './renderer.js';

export { renderCircuit };
export { parseCircuit } from './diagram.js';
export { parseSource } from './parser.js';
export { buildNetlist } from './netlist.js';

export default function installCircuit(md) {
    const renderFence = md.renderer.rules.fence;
    md.renderer.rules.fence = (tokens, index, options, env, self) => {
        const token = tokens[index];
        if (token.info.trim() !== 'circuit') return renderFence(tokens, index, options, env, self);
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
