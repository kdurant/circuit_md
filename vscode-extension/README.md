# Circuit MD - SPICE Markdown Preview

在 VS Code 内置 Markdown 预览中渲染 SPICE 电路图。

## 使用

在 Markdown 中写入 `spice` 或 `circuit` 代码块：

````markdown
```spice
# Voltage divider

V1 in 0 DC 10
R1 in out 2k
R2 out 0 3k
.end
```
````

然后打开预览（三种方式任选）：

- `Ctrl+Alt+V`（macOS：`Cmd+Alt+V`）：Circuit MD 独立侧边预览，不受其他 Markdown 预览插件影响（推荐）。
- 命令面板执行 `Circuit MD: 打开 SPICE 预览`。
- 内置 Markdown 预览：命令面板 `Markdown: Open Preview to the Side` / `Ctrl+Shift+V`。

> 如果安装了 Markdown Preview Enhanced，它会占用 `Ctrl+K V` 和 `Ctrl+Shift+V`，但不会加载 VS Code 的 `markdownItPlugins`。此时请使用 `Ctrl+Alt+V` 或命令面板中的 `Circuit MD: 打开 SPICE 预览`。

保存或修改 Markdown 后预览会实时更新，电路图使用项目当前的 KiCad 风格图符和配色。

## 本地安装

在项目根目录执行：

```sh
code --install-extension vscode-extension/circuit-md-spice-0.1.2.vsix
```

卸载：

```sh
code --uninstall-extension circuit-md.circuit-md-spice
```
