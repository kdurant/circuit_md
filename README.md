# Circuit MD

把 SPICE 网表渲染为内联 SVG。核心是无运行时依赖的 JavaScript ES 模块，可在浏览器或 Node.js 中运行。

## 本地预览

安装 Node.js、npm、Python 3 后，在项目根目录执行：

```sh
npm ci
npm run demo
```

打开 <http://127.0.0.1:8080/>，在上方的 Markdown 编辑区修改原始网表，下方实时预览电路图。宽图保持原尺寸，可横向滚动。Demo 提供 8 个 SPICE 示例和图鉴，点击图鉴可载入对应示例，页面顶部可下载 SVG。

## VS Code 插件

仓库提供可本地安装的 VS Code 扩展，在 VS Code 内置 Markdown 预览中直接渲染 `spice` 和 `circuit` 代码块：

```sh
code --install-extension vscode-extension/circuit-md-spice-0.1.2.vsix
```

安装后在 Markdown 文档中写入 SPICE 代码块，按 `Ctrl+Alt+V` 打开 Circuit MD 独立侧边预览，或在命令面板执行 `Circuit MD: 打开 SPICE 预览`。修改或保存文档时电路图会同步刷新。如果使用 VS Code 内置 Markdown 预览，执行 `Markdown: Open Preview to the Side` 即可（`Ctrl+K V` 可能被 Markdown Preview Enhanced 等其他插件占用）。卸载命令：

```sh
code --uninstall-extension circuit-md.circuit-md-spice
```

修改渲染核心后可用 `npm run build:extension` 重新打包扩展脚本，用 `npm run package:extension` 生成 VSIX。

## Markdown 用法

在 Markdown 中使用 `spice` 代码块，或直接在 `circuit` 代码块中写入 SPICE 网表：

````markdown
```spice
.title KiCad schematic
.op

V1 /Vout Net-_R1-Pad1_ DC 30
V2 /Vout Net-_R2-Pad1_ DC 20
R3 /Vout GND 4k
R2 Net-_R2-Pad1_ GND 5k
R1 Net-_R1-Pad1_ GND 2k
.end
```
````

该网表会自动识别为两条电压源串联支路与一条负载支路，排成左右并列的竖直支路，负载 `R3` 自动居中。

## SPICE 支持范围

- 平坦网表器件：`R` 电阻、`C` 电容、`L` 电感、`V` 电压源、`I` 电流源、`D` 二极管、`Q` 双极型三极管、`M` MOS 管（体端接源极）、`E` 压控电压源、`F` 流控电流源、`S` 压控开关。
- 通过 `.model` 自动识别 `NPN`/`PNP` 与 `NMOS`/`PMOS`，未声明时分别按 `NPN`、`NMOS` 绘制。`Q` 按 SPICE 顺序写集电极、基极、发射极；`E` 按输出正、输出负、控制正、控制负、增益书写。
- `0` 或 `GND` 作为接地节点；顶层平坦网表必须包含接地节点。
- 可直接渲染一个独立的 `.subckt 名称 端口…` 到 `.ends [名称]` 定义。没有 `0`／`GND` 时，优先用已连接的 `VSS` 端口作为底部布局参考，否则使用第一个已连接的端口。参考端口画成带名称的圆形端子，网络名不改为地。
- 在顶层电路中，可用一个 `X` 实例调用三端理想运放或单极点运放子电路，后者的串联输出电阻可省略。实例节点按 `.subckt` 端口顺序绑定，支持反相（含多路求和）、非反相、差分和电压跟随器布局，负载电阻可省略。跟随器支持输入串联电阻和从信号源引出的一条参考分压支路。`.subckt` 参数默认值和 `X` 参数覆盖只用于仿真，渲染时跳过。
- 支持多个并列的 `.subckt` 定义，定义之间可以用 `X` 实例调用，允许向前引用并检查端口数和递归调用。顶层可将一个行为或层级子电路绘制为带引脚名的器件块；只封装一个直连两端口二极管的子电路可多次实例化，按原极性绘制为二极管。内部行为表达式仅用于仿真。
- 反相运放实例支持串联 R/C 输入和并联 R/C 反馈，可绘制积分器、微分器及一阶有源低通、高通和带通电路。
- 压控开关 `S` 支持由单端接地电压源控制、带接地 R/C/L 负载的单开关布局。
- `*` 或 `#` 开头为注释，`+` 开头可续行，分号后可写行内注释。网表最开头由空行分隔的第一段连续注释会作为标题逐行居中显示在电路图上方；空行后的分节注释和元件之间的注释不显示。
- `.title` 写入 SVG 标题；`.op`、`.tran`、`.ac`、`.dc`、`.model` 等仿真指令会被忽略；`.control` 到 `.endc` 之间的控制块整段忽略；`.end` 后的内容不再解析。
- 电压源 `V1 in 0 DC 5` 和 `V1 in 0 5` 均可；`4k`、`100n`、`1m` 等 SPICE 数值会转换为 `4 kΩ`、`100 nF`、`1 mH` 显示。
- 独立电压源和电流源保留 `AC` 幅值标记，例如 `V1 in 0 AC 20` 显示为 `V1 AC 20 V`。
- 隐藏 KiCad 自动网络名 `Net-_R1-Pad1_`，显示 `/Vout`、`MID` 等有意义的节点标签。
- 根据网表拓扑自动识别串联、并联及嵌套串并联网络。单层网络按节点对排列支路。绘出的 SPICE 器件均显示位号和参数值。
- 多端器件和四二极管桥式整流使用教材式布局；三极管/MOS 放大电路及常见反馈、偏置、耦合支路可自动排布。BJT 还支持低侧开关、分压偏置、带射极旁路电容的共射放大器和射极跟随器。
- 由 `E` 源、`RP`、`CP` 构成的两级运放宏模型会识别并绘制为 `OPAMP` 三角形；内部宏模型仍完整保留在网络表中，外部 `RIN`、`RF`、`RL` 按反相放大器布局。
- 图符几何直接取自本机 KiCad 10 符号库（Device、Simulation_SPICE、Transistor_FET、power），按统一比例缩放：矩形电阻、平行板电容、四段线圈电感、二极管、KiCad 直流源/电流源、NPN/PNP、DGS 排列的 NMOS/PMOS、ESOURCE 图标、OPAMP 三角形及三角形地符号。
- 配色与本机 KiCad 默认经典主题一致：暗红 `#840000` 符号轮廓、浅黄 `#FFFFC2` 器件底色、绿色 `#009600` 导线与连接点、青色 `#006464` 参数值、黑色 `#0F0F0F` 节点标号、米白 `#F5F4EF` 页面背景。
- 不支持的器件、未知指令和未连接的主电路会给出带行号的错误提示。

## 自动布局

完整的布局选择流程、各类布局的坐标规则、标签与边距规则见 [docs/layout-rules.md](docs/layout-rules.md)。

渲染器把网表视为以地为参考的图网络，按明确的拓扑规则布局：

布局优先让信号从左向右：能识别的输入源靠左，输出节点和负载靠右。同一优先级按网表顺序排列。

1. 二端网络从地节点做 BFS 分层，并尝试让电压源正端高于负端，以选择布局方式。若两个非地节点都有直接对地支路，且由浮置电压源连接，则保留同层布局，将电压源水平放置。
2. 单层网络的竖直支路按节点分组，优先排列输入源和输出负载，再用网表顺序处理同一优先级。相邻节点间的第一条支路在同一行直连，其余支路走上方轨道；地符号位于底部母线中心。
3. 多层网络使用串联、并联及嵌套串并联递归布局：较短支路在上下母线之间垂直居中。
4. 无法拆成串并联树的二端网络，匹配四二极管桥式整流时使用菱形桥布局，否则用通用行列布局。没有接地支路的节点只连接其相关支路。
5. 含 `Q`/`M`/`E` 的放大或受控源电路使用教材式布局。

## 当前支持的元件

### SPICE 原生器件

| 类型 | 类型代码 | SPICE 示例 | 引脚与说明 |
| --- | --- | --- | --- |
| 电阻 | `R` | `R1 VIN OUT 1k` | `.1` / `.2` 无极性，显示 `1 kΩ` |
| 电容 | `C` | `C1 OUT 0 100n` | 无极性，显示 `100 nF` |
| 电感 | `L` | `L1 a b 1m` | 无极性，显示 `1 mH` |
| 二极管 | `D` | `D1 out 0 1N4148` | 第一个节点为阳极，第二个为阴极，显示型号 |
| 电压源 | `V` | `V1 in 0 DC 5` | 第一个节点为正极；圆柱形 KiCad 直流源符号 |
| 电流源 | `I` | `I1 in 0 DC 1m` | 电流从第一个节点流向第二个节点 |
| 双极型三极管 | `Q` → `NPN`/`PNP` | `Q1 c b e QN` | 依次为集电极、基极、发射极；由 `.model QN NPN(...)` 或 `PNP(...)` 识别，默认 `NPN` |
| MOS 管 | `M` → `NMOS`/`PMOS` | `M1 d g s s MN` | 依次为漏极、栅极、源极、体端；由 `.model MN NMOS(...)` 或 `PMOS(...)` 识别，默认 `NMOS`；当前要求体端与源极相同 |
| 压控电压源 | `E` | `E1 out 0 in+ in- 100k` | 依次为输出正、输出负、控制正、控制负、增益；输出端在上下、控制端在左侧 |
| 流控电流源 | `F` | `F1 out 0 VS1 4` | 输出正、输出负、控制电压源位号、电流增益；显示 `F1 4 × I(VS1)`，支持二端网络布局 |
| 压控开关 | `S` | `S1 src out ctrl 0 SW1` | 两个触点、控制正端、控制负端、模型名；模型须用 `.model SW1 SW(...)` 声明 |

### 派生与特殊符号

| 符号 | 类型代码 | 识别 / 书写方式 | 说明 |
| --- | --- | --- | --- |
| 运算放大器 | `OPAMP` | 由两级 `E` 源及 `RP`、`CP` 单极点宏模型自动识别 | 合并绘制为 KiCad 三角形运放符号；`E1`、`RP`、`CP`、`E2` 仍保留在网络表中 |
| 接地 | `GND` | 节点名 `0` 或 `GND` | 绘制为 KiCad 三角形地符号 |

> 说明：`OPAMP`、`GND` 是渲染时识别出的图形符号，不是额外的网表器件语句。`.subckt` 定义应并列书写，不能在定义内部声明另一个 `.subckt`。暂不支持 `G`/`H` 受控源。


## JavaScript API

```js
import { buildNetlist, parseCircuit, renderCircuit } from './src/index.js';

const source = 'V1 VIN 0 DC 10\nR1 VIN MID 1k\nR2 MID 0 1k';
const svg = renderCircuit(source);
const diagram = parseCircuit(source);
const data = buildNetlist(source);
```

| 导出函数 | 结果 |
| --- | --- |
| `renderCircuit(source, options)` | 内联 SVG 字符串 |
| `parseCircuit(source, options)` | 绘图对象，含 `mode: 'spice'`、`title`、`layout`、`size`、`netlist`、`warnings` |
| `buildNetlist(source, options)` | 含 `components` 与 `nets` 的网络表 JSON 对象 |

`parseCircuit` 的 `layout` 包含最终像素坐标的 `components`、`wires`、`dots`、`labels`，以及 `ground` 或 `referencePort`。子电路的名称和声明端口顺序在 `diagram.subcircuit` 中返回。三个函数都接受 `{ onWarning }` 回调参数，当前 SPICE 渲染以语法错误为主，警告列表默认为空。

### Markdown 插件

```js
import MarkdownIt from 'markdown-it';
import installCircuit from './src/index.js';

const md = new MarkdownIt().use(installCircuit);
const html = md.render('```spice\nV1 in 0 5\nR1 in out 1k\nC1 out 0 100n\n```');
```

插件支持 `spice` 和 `circuit` 两种代码块；语法错误显示为 `.circuit-error`，其他代码块保持原样。

## 模块结构

`spice.js` 解析网表、分解串并联拓扑并计算布局；`advanced.js` 负责桥式整流、三极管/MOS 放大电路、受控源及运放宏模型布局；`symbols.js` 提供 `R`、`C`、`L`、`D`、`V`、`I`、`NPN`、`PNP`、`NMOS`、`PMOS`、`E`、`OPAMP` 的 KiCad 几何图符；`renderer.js` 绘制导线、元件、节点、标号和 KiCad 配色；`index.js` 汇总 API 并提供 Markdown 插件。
