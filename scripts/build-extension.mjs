import { build } from 'esbuild';

await build({
    entryPoints: ['vscode-extension/extension-entry.js'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile: 'vscode-extension/extension.js',
    logLevel: 'info'
});
