import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import MarkdownIt from 'markdown-it';

const require = createRequire(import.meta.url);
const extension = require('../vscode-extension/extension.js');

test('VS Code 扩展通过 markdown-it 插件渲染 spice 与 circuit 代码块', () => {
    const api = extension.activate();
    assert.equal(typeof api.extendMarkdownIt, 'function');
    assert.equal(typeof extension.extendMarkdownIt, 'function');
    const md = new MarkdownIt();
    // 当前 VS Code 直接调用扩展模块导出的 extendMarkdownIt。
    extension.extendMarkdownIt(md);
    const source = `* 测试电路

\`\`\`spice
V1 in 0 DC 5
R1 in out 1k
C1 out 0 100n
.end
\`\`\`

\`\`\`circuit
V1 in 0 5
R1 in out 1k
R2 out 0 1k
\`\`\`

\`\`\`js
const x = 1
\`\`\`
`;
    const html = md.render(source);
    assert.equal(html.match(/<div class="circuit-md"/g).length, 2);
    assert.equal(html.match(/<svg xmlns=/g).length, 2);
    assert.match(html, /测试电路/);
    assert.match(html, /language-js/);
    const invalid = md.render('```spice\nV1 in 0 5\nK1 c b e unknown\n```');
    assert.match(invalid, /circuit-error/);
    assert.match(invalid, /第 2 行/);
});
