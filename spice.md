# 节点电压法
在具体节点，联合KCL列方程，最后获得节点电压

```spice 
* 计算节点电压 V1, 以及支路电流 i1 和 i2。

I1  0   v1  DC 6
R1  v1  0   2
R2  v1  0   4

.control
    op

    let i1 = @r1[i]
    let i2 = @r2[i]

    print v(v1) i1 i2
    quit
.endc

.end
```

```spice
* 计算节点电压 V1 和 V2， 以及支路电流 i1、i2 和 i3。

I1  0   v1  DC 5
R1  v1  0   2
R2  v1  v2  4
R3  v2  0   6
I2  0   v2  DC 2

.control
    op

    let i1 = @r1[i]
    let i2 = @r2[i]
    let i3 = @r3[i]

    print v(v1) v(v2)
    print i1 i2 i3
    quit
.endc

.end
```


```spice 
* 计算节点电压 V1 和 V2, 使用超节点法。

I1  0   v1  DC 4
R1  v1  0   2
V1  v1  v2  DC 5
R2  v2  0   3

.control
    op

    print v(v1) v(v2)
    print i(v1)
    print @r1[i] @r2[i]
    quit
.endc

.end
```

```spice
* 计算节点电压 V1 和 V2， 以及控制电流 ix。

I1  0   v1  DC 20
R1  v1  0   1
R2  v1  nx  0.5
VS1 nx  0   DC 0
F1  v2  v1  VS1 4
R3  v2  0   0.2
I2  v2  0   DC 7

.control
    op

    let ix = i(vs1)
    let if1 = 4 * ix

    print v(v1) v(v2)
    print ix if1
    quit
.endc

.end
```

# 网孔电流法
网孔电流法以 KVL 为基础

```spice
* 计算网孔电流 i1 和 i2， 以及公共电阻 R2 上的电流。

V1  n1  0   DC 12
R1  n1  n2  2
R2  n2  0   6
R3  n2  n3  4
V2  n3  0   DC 6

.control
    op

    let i1 = @r1[i]
    let i2 = @r3[i]
    let ir2 = @r2[i]

    print i1 i2 ir2

    let kvl1 = -12 + 2*i1 + 6*(i1-i2)
    let kvl2 = 6 + 4*i2 + 6*(i2-i1)

    print kvl1 kvl2
    quit
.endc

.end
```


```spice
* 计算网孔电流 i1、i2 和 i3。

V1  n1  0   DC 30
R1  n1  n2  5
R2  n2  0   4
R3  n2  n3  1
R4  n1  n3  3
R5  n3  n4  2
V2  n4  0   DC 15

.control
    op

    * 网孔电流
    let i1 = -i(v1)
    let i2 = @r5[i]
    let i3 = @r4[i]

    print i1 i2 i3

    * 公共支路电流
    print @r1[i] @r2[i] @r3[i]

    * 验证 KVL
    let kvl1 = 9*i1 - 4*i2 - 5*i3 - 30
    let kvl2 = -4*i1 + 7*i2 - i3 + 15
    let kvl3 = -5*i1 - i2 + 9*i3

    print kvl1 kvl2 kvl3
    quit
.endc

.end
```


```spice
* 计算网孔电流 i1 和 i2， 以及电流源两端的电压。

I1  0   n1  DC 3
R1  n1  n2  2
R2  n2  0   6
R3  n2  n3  4
V1  n3  0   DC 8

.control
    op

    let i1 = @r1[i]
    let i2 = @r3[i]
    let ir2 = @r2[i]

    print i1 i2 ir2
    print v(n1) v(n2) v(n3)

    quit
.endc

.end
```


# 交流稳态与频率响应

## 无源 RC 低通与高通

两条支路使用相同的 $R = 1\,\mathrm{k\Omega}$ 和 $C = 1\,\mathrm{\mu F}$。电容的复阻抗为 $Z_C = \frac{1}{j\omega C}$，其中 $\omega = 2\pi f$。输入加单位幅值正弦量时，用分压关系可以得到两个传递函数：

低通（输出取电容两端）：

$$H_{\mathrm{LP}}(j\omega) = \frac{V_{\mathrm{out,LP}}}{V_{\mathrm{in}}} = \frac{Z_C}{R + Z_C} = \frac{1}{1 + j\omega RC}$$

高通（输出取电阻两端）：

$$H_{\mathrm{HP}}(j\omega) = \frac{V_{\mathrm{out,HP}}}{V_{\mathrm{in}}} = \frac{R}{R + Z_C} = \frac{j\omega RC}{1 + j\omega RC}$$

令 $\tau = RC = 1\,\mathrm{ms}$，则 $f_c = \frac{1}{2\pi\tau} \approx 159.15\,\mathrm{Hz}$，对应 $\omega_c RC = 1$。两个传递函数的幅值和相位分别为：

- $|H_{\mathrm{LP}}| = \frac{1}{\sqrt{1 + (\omega RC)^2}}$，$\angle H_{\mathrm{LP}} = -\arctan(\omega RC)$。
- $|H_{\mathrm{HP}}| = \frac{\omega RC}{\sqrt{1 + (\omega RC)^2}}$，$\angle H_{\mathrm{HP}} = 90^\circ - \arctan(\omega RC)$。

由此可得两者的截止频率相同：在 $f = f_c$ 处，$|H_{\mathrm{LP}}| = |H_{\mathrm{HP}}| = \frac{1}{\sqrt{2}}$，换算成分贝为 $20\log_{10}\frac{1}{\sqrt{2}} \approx -3.01\,\mathrm{dB}$，低通相位为 $-45^\circ$，高通相位为 $+45^\circ$。

从物理意义上看，低通中的电容在高频时阻抗很小，将输出节点旁路到地，因此幅值随频率升高而下降；高通中的电容在低频时阻抗很大，阻断了从输入到输出的通路，因此只有高于 $f_c$ 的信号能通过。两者的幅频特性在截止频率处交汇于 $-3.01\,\mathrm{dB}$，相频特性分别从 $0^\circ$ 趋近 $-90^\circ$，以及从 $+90^\circ$ 趋近 $0^\circ$。

```spice
* 对比同一组 R、C 构成的低通和高通

V1   in      0       DC 0 AC 1
R1   in      out_lp  1k
C1   out_lp  0       1u
C2   in      out_hp  1u
R2   out_hp  0       1k

.control
    ac dec 200 1 100k

    let lp_db = db(v(out_lp))
    let hp_db = db(v(out_hp))
    let lp_phase = cph(v(out_lp)) * 180 / pi
    let hp_phase = cph(v(out_hp)) * 180 / pi

    plot lp_db hp_db
    plot lp_phase hp_phase

    meas ac fc_lp WHEN lp_db=-3.0103 FALL=1
    meas ac fc_hp WHEN hp_db=-3.0103 RISE=1
.endc

.end
```

## 串联 RLC 谐振

沿用暂态章节的 $L = 10\,\mathrm{mH}$、$C = 1\,\mathrm{\mu F}$，取 $R = 20\,\Omega$。把输出取在电阻两端，因为 $V_R = IR$，输出幅值的峰值就对应串联电流的峰值。

- 谐振频率 $f_0 = \frac{1}{2\pi\sqrt{LC}} \approx 1.592\,\mathrm{kHz}$。此时电流与输入电压同相。
- 两个半功率频率约为 $1.440\,\mathrm{kHz}$ 和 $1.759\,\mathrm{kHz}$，带宽 $\Delta f = \frac{R}{2\pi L} \approx 318.3\,\mathrm{Hz}$，品质因数 $Q = \frac{f_0}{\Delta f} \approx 5$。
- 把 `R1` 改为 $40\,\Omega$ 再扫频：谐振频率基本不变，带宽约翻倍，峰值电流约减半。

```spice
* 观察串联谐振并测量半功率带宽

V1   in   0     DC 0 AC 1
L1   in   n1    10m
C1   n1   out   1u
R1   out  0     20

.control
    ac dec 200 100 100k

    let gain_db = db(v(out))
    let phase_deg = cph(v(out)) * 180 / pi
    let current_mag = mag(i(v1))

    plot gain_db
    plot phase_deg
    plot current_mag

    meas ac f0 WHEN phase_deg=0 CROSS=1
    meas ac f_lo WHEN gain_db=-3.0103 RISE=1
    meas ac f_hi WHEN gain_db=-3.0103 FALL=1
    let bandwidth = f_hi - f_lo
    let quality_factor = f0 / bandwidth
    print bandwidth quality_factor
.endc

.end
```

# 运放

## 反向放大
```spice

* 设计电压增益为 -10 的反相放大器。
* 输入：幅值 100 mV、频率 1 kHz 的正弦波。

* 理想运算放大器模型
.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

* 电路网表
V1  in   0    DC 0 SIN(0 100m 1k) AC 1
R1  in   vn   1k
R2  vn   out  10k
X1  0    vn   out OPAMP

.control
    tran 1u 3m
    plot v(in) v(out)

    ac dec 100 10 1Meg
    plot db(v(out))
.endc

.end
```

## 同向放大器
```spice 

* 设计电压增益为 10 的同相放大器。
* 输入：幅值 100 mV、频率 1 kHz 的正弦波。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    DC 0 SIN(0 100m 1k) AC 1
R1  vn   0    1k
R2  vn   out  9k
X1  in   vn   out OPAMP

.control
    tran 1u 3m
    plot v(in) v(out)

    ac dec 100 10 1Meg
    plot db(v(out))
.endc

.end
```


## 电压跟随器
```spice 
* 验证电压跟随器的缓冲特性。
* 信号源内阻：10 kΩ。
* 负载电阻：100 Ω。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  src  0    DC 0 SIN(0 1 1k)
R1  src  in   10k
X1  in   out  out OPAMP
R2  out  0    100

* 不带电压跟随器的对照电路
R3  src  ref  10k
R4  ref  0    100

.control
    tran 1u 3m

    plot v(src) v(out) v(ref)
.endc

.end
```

## 反相加法器
```spice 
* 计算三输入反相求和放大器
* 的输出电压。
* 输入电压：1 V、2 V 和 3 V。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in1  0    DC 1
R1  in1  vn   10k
V2  in2  0    DC 2
R2  in2  vn   10k
V3  in3  0    DC 3
R3  in3  vn   10k
R4  vn   out  10k
X1  0    vn   out OPAMP

.control
    op

    print v(in1) v(in2) v(in3)
    print v(vn) v(out)
    print @r1[i] @r2[i] @r3[i] @r4[i]

    quit
.endc

.end
```

## 差分放大器
```spice 
* 设计差模增益为 10 的差分放大器。
* 输入电压：V1 = 1.2 V，V2 = 1.5 V。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in1  0    DC 1.2
R1  in1  vn   10k
R2  vn   out  100k
V2  in2  0    DC 1.5
R3  in2  vp   10k
R4  vp   0    100k
X1  vp   vn   out OPAMP

.control
    op

    let vdiff = v(in2) - v(in1)
    let gain = v(out) / vdiff

    print v(vp) v(vn) v(out)
    print vdiff gain

    quit
.endc

.end
```

## 积分器
```spice 
* 将方波转换为三角波。
* 输入：1 kHz 方波。
* 积分时间常数：1 ms。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    PULSE(-1 1 0 1n 1n 500u 1m)
R1  in   vn   10k
R2  vn   out  1Meg
C1  vn   out  100n IC=0
X1  0    vn   out OPAMP

.control
    tran 1u 5m uic

    plot v(in)
    plot v(out)
.endc

.end
```

## 微分器
```spice 
* 观察正弦信号的微分。
* 输入：幅值 1 V、频率 1 kHz 的正弦波。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    DC 0 SIN(0 1 1k) AC 1
C1  in   vn   10n
R1  vn   out  10k
X1  0    vn   out OPAMP

.control
    tran 1u 3m
    plot v(in) v(out)

    ac dec 100 10 1Meg
    plot db(v(out))
.endc
```

## 一阶有源低通滤波器
```spice 
* 设计有源低通滤波器。
* 通带增益：-10。
* 截止频率：1.5915 kHz。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    DC 0 AC 1
R1  in   vn   1k
R2  vn   out  10k
C1  vn   out  10n
X1  0    vn   out OPAMP

.control
    ac dec 100 10 10Meg

    plot db(v(out))
    plot 180/pi*cph(v(out))

    meas ac gain_max MAX vdb(out)
.endc

.end
```

## 一阶有源高通滤波器
```spice 
* 设计有源高通滤波器。
* 通带增益：-10。
* 截止频率：1.5915 kHz。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    DC 0 AC 1
C1  in   n1   100n
R1  n1   vn   1k
R2  vn   out  10k
X1  0    vn   out OPAMP

.control
    ac dec 100 10 10Meg

    plot db(v(out))
    plot 180/pi*cph(v(out))
.endc

.end
```


## 有源带通滤波器
```spice
* 设计有源带通滤波器。
* 下限极点频率：159.15 Hz。
* 上限极点频率：15.915 kHz。
* 标称中频增益：-10。

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  in   0    DC 0 AC 1
C1  in   n1   1u
R1  n1   vn   1k
R2  vn   out  10k
C2  vn   out  1n
X1  0    vn   out OPAMP

.control
    ac dec 100 1 10Meg

    plot db(v(out))
    plot 180/pi*cph(v(out))
.endc

.end
```


# 暂态分析

## RC 电路充电
```spice
* 观察电容的充电过程。
* 电源电压：5 V。
* 时间常数：1 ms。

V1  in   0    PULSE(0 5 0 1n 1n 20m 40m)
R1  in   out  1k
C1  out  0    1u

.control
    tran 1u 10m

    plot v(in) v(out)

    meas tran vc_1tau FIND v(out) AT=1m
    meas tran vc_3tau FIND v(out) AT=3m
    meas tran vc_5tau FIND v(out) AT=5m
.endc

.end
```

## RC 电路放电

```spice
* 观察电容的放电过程。
* 电容初始电压：5 V。
* 时间常数：1 ms。

C1  out  0  1u IC=5
R1  out  0  1k

.control
    tran 1u 10m uic

    plot v(out)

    meas tran vc_1tau FIND v(out) AT=1m
    meas tran vc_3tau FIND v(out) AT=3m
    meas tran vc_5tau FIND v(out) AT=5m
.endc

.end
```

## RC 周期性充放电
```spice
* 观察 RC 电路对输入的响应。
* 输入电压：0~5 V。
* 输入频率：1 kHz。
* 占空比：约 50%。

V1  in   0    PULSE(0 5 0 1n 1n 500u 1m)
R1  in   out  1k
C1  out  0    100n

.control
    tran 100n 5m

    plot v(in) v(out)
.endc

.end
```

## RL 电路阶跃响应
```spice
* 观察串联 RL 电路的阶跃响应。
* 电源电压：5 V。
* 时间常数：1 ms。

V1  in  0   PULSE(0 5 0 1n 1n 20m 40m)
R1  in  n1  10
L1  n1  0   10m

.control
    tran 1u 10m

    plot i(l1)
    plot v(in) v(n1)
    plot v(in,n1)

    meas tran il_1tau FIND i(l1) AT=1m
.endc

.end
```

## RLC 二阶电路阶跃响应
```spice
* 比较串联 RLC 电路在欠阻尼、临界阻尼
* 和过阻尼下的响应。
* L = 10 mH，C = 1 µF。

V1  in  0     PULSE(0 5 0 1n 1n 20m 40m)

* 欠阻尼
R1  in  n1    20
L1  n1  out1  10m
C1  out1 0    1u

* 临界阻尼
R2  in  n2    200
L2  n2  out2  10m
C2  out2 0    1u

* 过阻尼
R3  in  n3    400
L3  n3  out3  10m
C3  out3 0    1u

.control
    tran 1u 5m

    plot v(out1) v(out2) v(out3)
    plot i(l1) i(l2) i(l3)

    meas tran peak1 MAX v(out1)
    meas tran peak2 MAX v(out2)
    meas tran peak3 MAX v(out3)
.endc

.end
```

## 带开关的 RC 充放电电路
```spice
* 在 1 ms 时闭合开关。
* 在约 6 ms 时断开开关。
* 观察电容的充电和放电。

V1  src   0    DC 5
S1  src   n1   ctrl 0 SW1
R1  n1    out  1k
C1  out   0    1u
R2  out   0    10k

V2  ctrl  0    PULSE(0 1 1m 1n 1n 5m 20m)

.model SW1 SW(RON=1m ROFF=1G VT=0.5 VH=0)

.control
    tran 1u 20m

    plot v(ctrl)
    plot v(out)
.endc

.end
```

## 二极管整流与电容滤波
```spice
* 观察半波整流器的瞬态响应。
* 输入：峰值 10 V、50 Hz 交流电。
* 对比滤波和未滤波的输出电压。

V1  in    0     SIN(0 10 50)
R1  in    n1    10

* 带电容滤波的整流电路
D1  n1    out1  DIODE
C1  out1  0     100u
R2  out1  0     1k

* 不带电容滤波的整流电路
D2  in    out2  DIODE
R3  out2  0     1k

.model DIODE D(IS=2.5n N=1.75 RS=0.1)

.control
    tran 10u 200m

    plot v(in) v(out1) v(out2)

    meas tran vmax MAX v(out1) FROM=100m TO=200m
    meas tran vmin MIN v(out1) FROM=100m TO=200m
    meas tran ripple PP v(out1) FROM=100m TO=200m
.endc

.end
```

## 全波桥式整流与电容滤波

沿用半波整流的 `10 V` 峰值、`50 Hz` 输入及 `100 µF`、`1 kΩ` 滤波负载。桥式整流在两个半周都给电容充电，充电峰之间约隔 `10 ms`，而半波整流约隔 `20 ms`。按本页网表，桥式与半波的输出纹波峰峰值分别约为 `0.67 V` 和 `1.38 V`。桥式每次导通经过两只二极管，输出峰值会扣掉两只二极管的正向压降。

```spice
* 观察桥式整流的两个半周及稳态输出纹波

V1   acp  acn  DC 0 SIN(0 10 50)
Rref acn  0    100Meg

D1   acp  out  DIODE
D2   acn  out  DIODE
D3   0    acp  DIODE
D4   0    acn  DIODE

C1   out  0    100u
R1   out  0    1k

.model DIODE D(IS=2.5n N=1.75 RS=0.1)

.control
    tran 10u 200m

    plot v(acp,acn) v(out)

    meas tran vmax MAX v(out) FROM=100m TO=200m
    meas tran vmin MIN v(out) FROM=100m TO=200m
    meas tran ripple PP v(out) FROM=100m TO=200m
.endc

.end
```

`Rref` 为浮置交流源提供对地参考，其阻值远大于负载，对整流结果的影响可忽略。

## 运算放大器的阶跃响应 

```spice
* 观察同相放大器的阶跃响应。
* 闭环增益：10。
* 开环增益：100000。
* 增益带宽积：10 MHz。

.subckt OPAMP vp vn out params: AOL=100k GBW=10Meg
    E1  n1   0    vp vn {AOL}
    R1  n1   n2   1k
    C1  n2   0    {AOL/(6.283185307*1k*GBW)}
    E2  out  0    n2 0 1
.ends OPAMP

V1  in   0    PULSE(0 100m 1u 1n 1n 5u 10u)
R1  vn   0    1k
R2  vn   out  9k
X1  in   vn   out OPAMP

.control
    tran 1n 20u

    plot v(in) v(out)

    meas tran trise TRIG v(out) VAL=0.1 RISE=1
    + TARG v(out) VAL=0.9 RISE=1
.endc

.end
```


# 三极管（BJT）

## NPN 低侧开关

基极通过 $10\,\mathrm{k\Omega}$ 电阻接收 $0\sim 5\,\mathrm{V}$ 脉冲，集电极经 $1\,\mathrm{k\Omega}$ 电阻接到 $5\,\mathrm{V}$ 电源。输入为高时，`Q1` 导通并进入饱和，`c` 近似接地；输入为低时，`Q1` 截止，`c` 回到电源电压。本网表测得导通时 $v(c) \approx 0.07\,\mathrm{V}$、电源电流约 $4.93\,\mathrm{mA}$，截止时 $v(c) = 5\,\mathrm{V}$。

```spice
* 观察 NPN 低侧开关对负载的通断控制。
* 电源电压：5 V。
* 输入：0~5 V、250 Hz 方波。

VCC vcc 0 DC 5
V1  in  0 PULSE(0 5 0 1u 1u 2m 4m)

RB  in  b 10k
RL  vcc c 1k
Q1  c   b 0 QN

.model QN NPN(IS=1e-14 BF=100 VAF=100)

.control
    tran 10u 8m

    plot v(in) v(c) v(b)

    meas tran vc_on  FIND v(c) AT=1m
    meas tran vc_off FIND v(c) AT=3m
    meas tran ic_on  FIND i(vcc) AT=1m
.endc

.end
```

## 分压偏置与射极电阻

分压电阻设定基极电压，发射极电阻通过直流负反馈稳定工作点，使集电极电流对 $\beta$ 的变化不敏感。用 `.op` 直接检查 $V_b$、$V_e$、$V_c$ 和两支路电流；将模型中的 `BF=100` 改为 `BF=200` 再比较。本网表测得 $V_b \approx 2.00\,\mathrm{V}$、$V_e \approx 1.34\,\mathrm{V}$、$V_c \approx 7.62\,\mathrm{V}$，$I_C \approx 1.33\,\mathrm{mA}$。

```spice
* 求分压偏置 BJT 的直流工作点。
* 电源电压：12 V。

VCC vcc 0 DC 12
R1  vcc b 47k
R2  b   0 10k
RC  vcc c 3.3k
RE  e   0 1k
Q1  c   b e QN

.model QN NPN(IS=1e-14 BF=100 VAF=100)

.control
    op

    print v(b) v(e) v(c)
    print @rc[i] @re[i] @r1[i] @r2[i]
.endc

.end
```

## 共射放大器与射极旁路电容

输入和输出都通过耦合电容接入，`RE` 稳定直流工作点，`CE` 在交流中旁路 `RE` 以提高交流增益。保持其他参数不变，把 `CE` 从网表中删除后再扫频：本网表有 `CE` 时 $1\,\mathrm{kHz}$ 增益约 $41.8\,\mathrm{dB}$，删除后约 $7.6\,\mathrm{dB}$。

```spice
* 比较带射极旁路电容的共射放大器的交流响应。
* 电源电压：12 V。
* 输入：幅值 10 mV、频率 1 kHz 的正弦波。

VCC vcc 0 DC 12
V1  in  0 DC 0 AC 1 SIN(0 10m 1k)

CIN in  b 10u
R1  vcc b 47k
R2  b   0 10k
RC  vcc c 3.3k
RE  e   0 1k
CE  e   0 100u
Q1  c   b e QN

COUT c out 10u
RL   out 0 10k

.model QN NPN(IS=1e-14 BF=100 VAF=100)

.control
    ac dec 100 10 1Meg

    let gain_db = db(v(out) / v(in))
    plot gain_db

    meas ac gain_1k  FIND gain_db AT=1k
    meas ac gain_10k FIND gain_db AT=10k
.endc

.end
```

## 射极跟随器

集电极直接接电源，输出从发射极经耦合电容取出。发射极电压跟随基极电压，电压增益接近 $1$，输出与输入同相；输入阻抗较高，可作为缓冲级。本网表在 $1\,\mathrm{kHz}$ 处增益约 $-0.18\,\mathrm{dB}$（约 $0.98$ 倍），输出相位接近 $0^\circ$。

```spice
* 观察射极跟随器的电压跟随与缓冲作用。
* 电源电压：12 V。
* 输入：幅值 100 mV、频率 1 kHz 的正弦波。

VCC vcc 0 DC 12
V1  in  0 DC 0 AC 1 SIN(0 100m 1k)

CIN in  b 10u
R1  vcc b 47k
R2  b   0 10k
Q1  vcc b e QN
RE  e   0 1k
COUT e  out 10u
RL  out 0 10k

.model QN NPN(IS=1e-14 BF=100 VAF=100)

.control
    ac dec 100 10 1Meg

    let gain_db = db(v(out) / v(in))
    let gain_linear = mag(v(out) / v(in))
    plot gain_db
    plot gain_linear

    meas ac gain_1k FIND gain_db AT=1k
    meas ac out_phase FIND vp(out) AT=1k
.endc

.end
```
