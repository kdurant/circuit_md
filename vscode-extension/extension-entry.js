import MarkdownIt from 'markdown-it';
import { renderCircuit } from '../src/index.js';
import { escapeXml } from '../src/renderer.js';

function circuitPreviewPlugin(md) {
    const defaultFence = md.renderer.rules.fence;
    md.renderer.rules.fence = (tokens, index, options, env, self) => {
        const token = tokens[index];
        const info = token.info.trim().split(/\s+/)[0];
        if (info !== 'spice' && info !== 'circuit') {
            return defaultFence ? defaultFence(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
        }
        try {
            const svg = renderCircuit(token.content);
            return `<div class="circuit-md" style="display:grid;place-items:center;margin:1em 0;overflow-x:auto">${svg}</div>\n`;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            return `<pre class="circuit-error" style="color:#c62828;background:rgba(198,40,40,.08);border-left:3px solid #c62828;padding:8px 12px;white-space:pre-wrap">${escapeXml(error.message)}</pre>\n`;
        }
    };
    return md;
}

export function renderMarkdown(source) {
    const md = new MarkdownIt({ html: true, linkify: true });
    md.use(circuitPreviewPlugin);
    return md.render(source);
}

// 当前 VS Code 直接从扩展模块导出中读取 extendMarkdownIt；
// 同时保留 activate() 返回该方法的写法以兼容旧版本。
export function extendMarkdownIt(md) {
    return md.use(circuitPreviewPlugin);
}

function createPreview(vscode) {
    const path = require('path');
    let panel;
    let panelDocument;
    let subscriptions = [];

    function isMarkdown(document) {
        return document && (document.languageId === 'markdown' || /\.(md|markdown|mdown|mkdn|mkd)$/i.test(document.fileName));
    }

    function update() {
        if (!panel || !panelDocument) return;
        const directory = panelDocument.uri.scheme === 'file'
            ? path.dirname(panelDocument.uri.fsPath)
            : (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '');
        try {
            panel.webview.options = {
                enableScripts: false,
                localResourceRoots: directory ? [vscode.Uri.file(directory)] : []
            };
            const base = directory ? vscode.Uri.file(directory).toString().replace(/\/?$/, '/') : '';
            panel.webview.html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
${base ? `<base href="${base}">` : ''}
<style>
body { margin: 0; padding: 18px 28px 48px; color: var(--vscode-editor-foreground); background: var(--vscode-editor-background); font-family: var(--vscode-markdown-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif); font-size: var(--vscode-markdown-font-size, 14px); line-height: 1.65; }
h1, h2, h3, h4 { margin: 1.1em 0 .55em; line-height: 1.3; }
h1 { border-bottom: 1px solid var(--vscode-panel-border, #8884); padding-bottom: .25em; }
code { font-family: var(--vscode-editor-font-family, monospace); background: var(--vscode-textCodeBlock-background, #8882); padding: 2px 5px; border-radius: 3px; }
pre:not(.circuit-error) { background: var(--vscode-textCodeBlock-background, #8882); padding: 10px 12px; border-radius: 4px; overflow-x: auto; }
pre code { padding: 0; background: transparent; }
img { max-width: 100%; }
a { color: var(--vscode-textLink-foreground, #3794ff); }
blockquote { margin: .8em 0; padding: 0 1em; border-left: 3px solid var(--vscode-panel-border, #8886); opacity: .9; }
table { border-collapse: collapse; } th, td { border: 1px solid var(--vscode-panel-border, #8886); padding: 4px 9px; }
</style></head>
<body class="markdown-body">${renderMarkdown(panelDocument.getText())}</body></html>`;
        } catch (error) {
            panel.webview.html = `<!doctype html><html><body><pre style="color:#c62828;white-space:pre-wrap">${escapeXml(error.stack || error.message || String(error))}</pre></body></html>`;
        }
    }

    function open() {
        const editor = vscode.window.activeTextEditor;
        if (!editor || !isMarkdown(editor.document)) {
            vscode.window.showWarningMessage('请先在一个 Markdown 文档中执行 Circuit MD 预览。');
            return;
        }
        panelDocument = editor.document;
        if (!panel) {
            panel = vscode.window.createWebviewPanel('circuitMd.preview', `Circuit MD: ${path.basename(panelDocument.fileName)}`, vscode.ViewColumn.Beside, { enableScripts: false, retainContextWhenHidden: true });
            panel.onDidDispose(() => {
                subscriptions.forEach(d => d.dispose());
                subscriptions = [];
                panel = undefined;
                panelDocument = undefined;
            });
            subscriptions.push(vscode.workspace.onDidChangeTextDocument(event => {
                if (event.document === panelDocument) update();
            }));
            subscriptions.push(vscode.window.onDidChangeActiveTextEditor(next => {
                if (isMarkdown(next?.document)) {
                    panelDocument = next.document;
                    panel.title = `Circuit MD: ${path.basename(panelDocument.fileName)}`;
                    update();
                }
            }));
        } else {
            panel.title = `Circuit MD: ${path.basename(panelDocument.fileName)}`;
            panel.reveal(vscode.ViewColumn.Beside);
        }
        update();
    }
    return open;
}

export function activate(context) {
    try {
        const vscode = require('vscode');
        if (vscode?.commands && vscode?.window) {
            const open = createPreview(vscode);
            const disposable = vscode.commands.registerCommand('circuitMd.openPreview', open);
            context?.subscriptions?.push(disposable);
        }
    } catch {
        // 在普通 Node 环境（例如单元测试）中允许不加载 vscode 模块。
    }
    return { extendMarkdownIt };
}

export function deactivate() {}
