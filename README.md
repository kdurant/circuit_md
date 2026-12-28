# Circuit MD v0.3.4

把 `circuit` 代码块渲染为内联 SVG。核心是无运行时依赖的 JavaScript ES 模块，可在浏览器或 Node.js 中运行。

## 本地预览

安装 Node.js、npm、Python 3 后，在项目根目录执行：

```sh
npm ci
npm run demo
```

打开 <http://127.0.0.1:8080/>，编辑左侧 Markdown，右侧实时预览。页面提供 30 个示例，覆盖 26 种元件。预览区右上角可以切换布局方式，选择结果写回当前代码块。点击下方元件图鉴可载入对应示例，高亮表示当前电路使用的元件。页面只有一个 `circuit` 代码块时，可展开「网络表 · JSON」查看数据，或点击「导出网络表」下载 `circuit.netlist.json`。运行 `npm test` 验证解析和 Markdown 集成。

## 无接地闭环

```circuit
layout manual

V1[V, 5V]
R1[R, 1kΩ]
C1[C, 100nF]

V1 -- R1 | C1 -- V1
```

末尾的 `V1` 引用同一个电源。电阻接正极 `V1.1`，电容的另一端接回负极 `V1.2`，三个网络都不接地。也可显式写成 `V1.1 -- R1 | C1 -- V1.2`，或分行连接：

```text
V1 -- R1
R1 | C1
C1 -- V1
```

手动布局默认向右、向下展开。接回同一子图内已放置的双端元件时，`--` 优先水平走线，`|` 优先竖直走线，允许向左、向上并自动转弯。要给回线命名，可写 `V1 -- R1 | C1 | RET -- V1`。需要接地时显式连接 `GND`。

## 双端元件的引脚推断

```circuit
layout manual

V1[V, 5V]
R1[R, 1kΩ]
C1[C, 100nF]

V1 -- R1 | C1 | GND
V1 | GND
```

上例等价于 `V1.1 -- R1 | C1 | GND` 和 `V1.2 | GND`。手动布局中电源正极朝上，电阻水平，电容竖直。

- 显式指定的引脚优先，包括后续行的 `.1`、`.2` 和 `net` 成员。连线中间的双端元件占用两个引脚。
- 省略引脚时，普通双端元件在行首优先使用 `.2`，行末优先使用 `.1`。例如 `R1 -- R2` 默认连接 `R1.2` 与 `R2.1`。
- 电压源 `V`、交流源 `VAC` 和电池 `BAT` 直接接 `GND` 时优先使用 `.2`，否则优先使用 `.1`。首选引脚已占用时改用另一个空闲引脚。
- 两个引脚都被占用后，分支请写具体引脚或使用网络名。多端元件和 `net` 成员仍须指定引脚。

## 手动布局：直接转弯

```circuit
layout manual

R1[R, 1kΩ]
C1[C, 100nF]

VIN -- R1 | C1 | GND
```

双端元件按前面的连接符放置：`--` 向右，`|` 向下。上例中 R1 水平、C1 竖直，导线在 R1 右侧自动转弯。拐角占一格，不显示圆点或标签；R1.2 和 C1.1 属于同一个匿名网络。需要标出输出、分支或跨行引用时，仍可显式写出 `OUT`。也可以连续转弯，例如 `VIN -- R1 | R2 -- C1 | GND`（需先声明 R2）。

## 自动布局与正交布线

在代码块开头写 `layout auto`，只需描述电气连接。例如同相放大器的输出通过 `Rf` 反馈到反相输入：

```circuit
layout auto
U1[OPAMP, LM358]
Rf[R, 10kΩ]
Rg[R, 1kΩ]

net VIN = U1.IN+
net FB = U1.IN-, Rf.1, Rg.1
net OUT = U1.OUT, Rf.2
net GND = Rg.2
```

| 布局方式 | 行为 |
| --- | --- |
| `layout auto` | 从网络表摆放元件、调整双端元件方向，自动连接各引脚。`--`、`|` 不再约束最终位置。 |
| `layout manual` | 使用原网格方向与间距。含 `net` 的图按元件分别引出同名网络标签。 |
| 省略布局指令 | 包含 `net` 时自动布局，其他写法沿用 v0.2 的网格布局。 |

布局指令放在元件声明之前，每个代码块限一次。自动模式优先沿信号链摆放元件，识别电源、地、晶体管串联负载和运放反馈支路。走线沿水平或垂直方向避开图符和参数，优先复用同一网络已有的线段。**实心连接点表示分支相连，弧形跨线桥表示不同网络相交但不相连。** 接地符号空间不足时显示 `GND` 文字。

### 不等长的并联支路

```circuit
layout auto
R1[R, 1kΩ]
R2[R, 2kΩ]
R3[R, 3kΩ]
R4[R, 4.7kΩ]
LED1[LED, 红色]
C1[C, 100nF]

VCC | R1 | R2 | R3 | GND
VCC | R4 | LED1 | GND
VCC | C1 | GND
```

- **v0.3.2 布局**：识别共享两端网络的串联支路，以最长支路确定母线间距。上例三列等距，R4 和 LED1 上下对称，C1 居中。列距考虑位号和参数宽度。电阻电桥的横向负载优先放在两个分压中点之间。
- **v0.3.3 布线**：当多个引脚分别朝上接电源或朝下接地且路径畅通时，优先使用外侧直母线。遇到障碍时改用正交寻路。发生布线失败、交叉或转弯较多时，最多尝试三轮，根据交叉数、转弯数和长度选择走线方案。

自动模式针对简单原理图，按启发式规则布局，不保证全局最短。手动图中用于转弯的同网节点会合并，别名保留在网络表中。密集电路若出现布线或标签空间不足的提示，可用 `layout manual` 调整。切换布局不改变网络表。

## Markdown 示例

````markdown
## RC 低通滤波器

```circuit
R1[R, 1kΩ]
C1[C, 100nF]

VIN -- R1 -- OUT
OUT | C1 | GND
```
````

**先声明全部元件，再写连线**。格式为 `label[元件, 值]`，每行一个声明，空行可选，行首 `#` 表示注释。声明只在当前代码块内有效。

`label` 是唯一位号，以英文字母或下划线开头，可包含数字。方括号内的第一个字段决定元件符号和引脚，第二个字段显示数值、颜色或型号。两个字段均必填，用英文逗号分隔。例如 `R1[R, 100kΩ]`、`ZD1[ZD, 5.5V]`、`status[LED, 红色]`、`Q1[NPN, 2N3904]`。

双端元件作为串联中间项时只能出现一次。节点和 `GND` 无需声明。大写字母紧跟数字的名字（如 `R1`、`OUT1`）保留给元件位号，带编号的节点可写作 `OUT_1`。

未接线只产生警告。完全未接线的元件不绘制，部分接线的元件仍显示已接支路。网络表保留所有声明，悬空引脚的 `net` 为 `null`。如果所有元件均未接线，`renderCircuit()` 返回空字符串，Markdown 仅显示警告。

| 写法 | 含义 |
| --- | --- |
| `A -- B` | B 在 A 右侧一格 |
| `A \| B` | B 在 A 下方一格 |
| `OUT` | 同名节点共享位置。名称以英文字母或下划线开头，后续可用数字、点、加号或减号 |
| `GND` | 行末接地符号，每次独立绘制 |
| `R1[R, 10kΩ]` | 声明位号为 R1、阻值为 10kΩ 的电阻，连线时只写 `R1` |

## 引脚与网络表

所有元件统一使用 `位号.引脚`。双端元件的 `.1` 为左端或上端，`.2` 为右端或下端。二极管 `.1` 为阳极，`.2` 为阴极；直流电压源、电池和极性电容 `.1` 为正极。多端元件使用下方元件表中的引脚名称。这里的引脚是图符上的逻辑引脚，不对应具体封装的管脚编号。

上面的 RC 滤波器可改用显式引脚：

```circuit
R1[R, 1kΩ]
C1[C, 100nF]

VIN -- R1.1
R1.2 -- OUT
OUT | C1.1
C1.2 | GND
```

也可以只写网络成员，省略几何方向：

```circuit
R1[R, 1kΩ]
C1[C, 100nF]

net VIN = R1.1
net OUT = R1.2, C1.1
net GND = C1.2
```

- `net` 后写网络名，等号右侧为逗号分隔的引脚列表。允许多行追加同名网络，也可与普通连线混用。
- 同名节点、重复引用的引脚和所有 `GND` 各自合并。直接相连的不同节点名记录在 `aliases` 中；若直接连通两个不同的显式网络或将非地显式网络短接到 `GND`，则报错。
- 未命名的引脚间连接按出现顺序生成 `N$1`、`N$2` 等名称。网络表只记录连通性，不跨过元件内部。
- 未指定布局且没有 `net` 时，带显式双端引脚的连线优先使用原网格布局，遇到扇出或位置冲突时改用标签。仅使用原版串联简写的图仍报告网格冲突，可加 `layout auto` 自动布线。

### JavaScript API

```js
import { buildNetlist } from './src/index.js';

const data = buildNetlist('R1[R, 1kΩ]\nVIN -- R1 -- GND');
console.log(JSON.stringify(data, null, 4));
```

```json
{
    "components": [
        {
            "name": "R1",
            "kind": "R",
            "value": "1kΩ",
            "pins": [{"name": "1", "net": "VIN"}, {"name": "2", "net": "GND"}]
        }
    ],
    "nets": [
        {"name": "VIN", "aliases": [], "pins": ["R1.1"]},
        {"name": "GND", "aliases": [], "pins": ["R1.2"]}
    ]
}
```

| 导出函数 | 结果 |
| --- | --- |
| `parseSource(source)` | 语法树，含 `components` 和 `statements`，保留源码行号 |
| `buildNetlist(source)` | 可序列化的 `components` 和 `nets`，无需布局或浏览器 |
| `parseCircuit(source, options)` | 绘图对象，含 `points`、`wires`、`size`、`mode` 和 `netlist`；自动模式下 `wires` 按网络给出 `paths` 折线、`junctions` 连接点和 `crossings` 跨线桥位置 |
| `renderCircuit(source, options)` | 内联 SVG 字符串；自动模式按网络生成 `data-net` 属性 |

可传入 `{ layout: 'auto' }` 或 `{ layout: 'manual' }` 覆盖源码中的布局方式，例如 `renderCircuit(source, { layout: 'auto' })`。自动模式下坐标以格为单位，`size.step` 为每格像素数。

源码中 `parser.js` 解析声明及连线，`model.js` 定义引脚，`netlist.js` 计算连通性。`diagram.js` 选择布局流程，`layout.js` 负责手动网格，`branches.js` 识别并联支路，`placement.js` 和 `router.js` 负责自动摆放与正交走线，`symbols.js` 和 `renderer.js` 负责图符及 SVG。`index.js` 汇总公开 API 并提供 Markdown 插件。

## 元件表

| 双端元件 | 声明示例 |
| --- | --- |
| 电阻、电容、极性电容、电感 | `R1[R, 1kΩ]`、`C1[C, 100nF]`、`CP1[CP, 47µF]`、`L1[L, 10mH]` |
| 普通、稳压、肖特基二极管 | `D1[D, 1N4148]`、`ZD1[ZD, 5.1V]`、`SD1[SD, SS14]` |
| 发光、光电二极管 | `LED1[LED, 红色]`、`PD1[PD, BPW34]` |
| 直流电压源、交流电压源、恒流源、电池 | `V1[V, 5V]`、`VAC1[VAC, 12V]`、`I1[I, 10mA]`、`BAT1[BAT, 3V]` |
| 常开开关、保险丝、晶体 | `SW1[SW, SPST]`、`F1[F, 1A]`、`XTAL1[XTAL, 8MHz]` |

二极管阳极、直流电压源和电池正极、极性电容正极位于左端或上端。恒流源箭头向右或向下。参数只用于显示。

| 三端元件 | 声明示例 | 上端 | 左端 | 下端 |
| --- | --- | --- | --- | --- |
| NPN 三极管 | `Q1[NPN, 2N3904]` | C | B | E |
| PNP 三极管 | `Q1[PNP, 2N3906]` | E | B | C |
| N 沟道 MOSFET | `M1[NMOS, 2N7000]` | D | G | S |
| P 沟道 MOSFET | `M1[PMOS, AO3401]` | S | G | D |
| 电位器 | `RV1[RV, 10kΩ]` | A | W（滑动端） | B |

上端和左端引脚写在行末，下端引脚写在行首。整行都使用 `--` 时，连接上、下引脚的支路会自动转为纵向。

### 运算放大器

`OPAMP` 省略电源脚。左上 `IN+` 为同相输入，左下 `IN-` 为反相输入，右侧 `OUT` 为输出。两个输入节点分别位于运放左上、左下各一格。以下同相放大器的理想闭环增益为 `1 + R1/R2 = 11`：

```circuit
U1[OPAMP, LM358]
R1[R, 10kΩ]
R2[R, 1kΩ]

VIN -- U1.IN+
FB -- U1.IN-
U1.OUT -- OUT
FB | A -- R1 -- B
OUT | C | B
A | R2 | GND
```

### 受控源

| 类型 | 声明示例 | 参数含义 |
| --- | --- | --- |
| 电压控制电压源 | `E1[VCVS, 10 V/V]` | 电压增益 |
| 电压控制电流源 | `G1[VCCS, 2 mS]` | 跨导 |
| 电流控制电压源 | `H1[CCVS, 1 kΩ]` | 跨阻 |
| 电流控制电流源 | `F1[CCCS, 5 A/A]` | 电流增益 |

四种受控源共用相同引脚。左侧 `CP`、`CN` 为控制端，菱形上端 `P`、下端 `N` 为输出端。电压取正端减负端，控制电流方向为 `CP → CN`，输出电流方向为 `P → N`。电流控制端串入被测支路。

```circuit
G1[VCCS, 2 mS]

IN -- G1.CP
REF -- G1.CN
REF | GND
OUT | G1.P
G1.N | GND
```

### NPN 驱动 LED

```circuit
Q1[NPN, 2N3904]
LED1[LED, 红色]
R1[R, 330Ω]
R2[R, 4.7kΩ]

VCC | R1 | LED1 | Q1.C
IN -- R2 -- Q1.B
Q1.E | GND
```

### 闭合回路

连线两端可写节点、双端元件位号或具体引脚，可在节点处或双端元件之后转弯。同一节点的每个方向只能接一条线。闭环各路径的坐标必须一致，可插入中间节点补足格数，例如下图用 `B` 对齐上方的 `R1`：

```circuit
R1[R, 330Ω]
V1[V, 5V]
D1[D, 1N4148]

P -- R1 -- A
P | V1 | N
A | D1 | K
N -- B -- K
B | GND
```

以上补齐格数的要求只适用于手动网格。元件参数仅用于显示，不进行电路仿真。

## 接入项目

将整个 `src/` 目录复制到目标项目，保留模块间的相对路径。直接生成 SVG：

```js
import { renderCircuit } from './src/index.js';

const svg = renderCircuit('R1[R, 10kΩ]\nR2[R, 10kΩ]\nVCC | R1 | OUT | R2 | GND');
```

若使用 `markdown-it`，安装 `npm install markdown-it` 并注册插件：

```js
import MarkdownIt from 'markdown-it';
import installCircuit from './src/index.js';

const md = new MarkdownIt().use(installCircuit);
const html = md.render('```circuit\nL1[L, 10mH]\nIN -- L1 -- OUT\n```');
```

`parseCircuit(source).warnings` 返回含 `line` 和 `message` 的警告列表。`renderCircuit`、`parseCircuit` 和 `buildNetlist` 均可通过第二个参数 `{ onWarning: warning => console.warn(warning) }` 接收警告。Markdown 插件在图旁显示警告，可自定义 `.circuit-warning` 样式。

`renderCircuit()` 遇到语法或布局错误会抛出 `SyntaxError`。插件把错误显示在对应代码块，其他内容继续渲染。SVG 颜色继承父元素的 `color`，可通过 `.circuit` 和 `.circuit-error` 自定义样式。

GitHub 等未安装插件的 Markdown 平台会显示代码原文。可将下载的 SVG 提交到仓库并使用 `![电路图](./circuit.svg)` 引用。
