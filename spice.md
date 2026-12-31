# 节点电压法
在具体节点，联合KCL列方程，最后获得节点电压

```spice 

* Calculate the node voltage V1
* and branch currents i1 and i2.

* Circuit netlist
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
* Calculate the node voltages V1 and V2,
* and branch currents i1, i2 and i3.

* Circuit netlist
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
* Calculate the node voltages V1 and V2
* using the supernode method.

* Circuit netlist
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
* Calculate the node voltages V1 and V2,
* and the controlling current ix.

* Circuit netlist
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
* Calculate the mesh currents i1 and i2,
* and the current through the shared resistor R2.

* Circuit netlist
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
* Calculate the mesh currents i1, i2 and i3.

* Circuit netlist
V1  n1  0   DC 30
R1  n1  n2  5
R2  n2  0   4
R3  n2  n3  1
R4  n1  n3  3
R5  n3  n4  2
V2  n4  0   DC 15

.control
    op

    * Mesh currents
    let i1 = -i(v1)
    let i2 = @r5[i]
    let i3 = @r4[i]

    print i1 i2 i3

    * Shared branch currents
    print @r1[i] @r2[i] @r3[i]

    * KVL verification
    let kvl1 = 9*i1 - 4*i2 - 5*i3 - 30
    let kvl2 = -4*i1 + 7*i2 - i3 + 15
    let kvl3 = -5*i1 - i2 + 9*i3

    print kvl1 kvl2 kvl3
    quit
.endc

.end
```


```spice
* Calculate the mesh currents i1 and i2,
* and the voltage across the current source.

* Circuit netlist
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


# 运放

## 反向放大
```spice

* Design an inverting amplifier with a voltage gain of -10.
* Input: 100 mV amplitude, 1 kHz sine wave.

* Ideal operational amplifier model
.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

* Circuit netlist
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

* Design a non-inverting amplifier with a voltage gain of 10.
* Input: 100 mV amplitude, 1 kHz sine wave.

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
* Verify the buffering characteristics of a voltage follower.
* Source resistance: 10 kOhm.
* Load resistance: 100 Ohm.

.subckt OPAMP vp vn out
    E1  out  0  vp  vn  1e6
.ends OPAMP

V1  src  0    DC 0 SIN(0 1 1k)
R1  src  in   10k
X1  in   out  out OPAMP
R2  out  0    100

* Reference circuit without voltage follower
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
* Calculate the output voltage of a three-input
* inverting summing amplifier.
* Input voltages: 1 V, 2 V and 3 V.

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
* Design a difference amplifier with a differential gain of 10.
* Input voltages: V1 = 1.2 V, V2 = 1.5 V.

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
* Convert a square wave into a triangular waveform.
* Input: 1 kHz square wave.
* Integration time constant: 1 ms.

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
* Observe the differentiation of a sinusoidal signal.
* Input: 1 V amplitude, 1 kHz sine wave.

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
* Design an active low-pass filter.
* Passband gain: -10.
* Cutoff frequency: 1.5915 kHz.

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
* Design an active high-pass filter.
* Passband gain: -10.
* Cutoff frequency: 1.5915 kHz.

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
* Design an active band-pass filter.
* Lower pole frequency: 159.15 Hz.
* Upper pole frequency: 15.915 kHz.
* Nominal midband gain: -10.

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
* Observe the charging process of a capacitor.
* Supply voltage: 5 V.
* Time constant: 1 ms.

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
* Observe the discharging process of a capacitor.
* Initial capacitor voltage: 5 V.
* Time constant: 1 ms.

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
* Observe the response of an RC circuit to a square wave.
* Input voltage: 0 to 5 V.
* Input frequency: 1 kHz.
* Duty cycle: approximately 50 percent.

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
* Observe the transient response of a series RL circuit.
* Supply voltage: 5 V.
* Time constant: 1 ms.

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
* Compare underdamped, critically damped and overdamped
* responses of a series RLC circuit.
* L = 10 mH, C = 1 uF.

V1  in  0     PULSE(0 5 0 1n 1n 20m 40m)

* Underdamped
R1  in  n1    20
L1  n1  out1  10m
C1  out1 0    1u

* Critically damped
R2  in  n2    200
L2  n2  out2  10m
C2  out2 0    1u

* Overdamped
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
* Close the switch at 1 ms.
* Open the switch at approximately 6 ms.
* Observe capacitor charging and discharging.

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
* Observe the transient response of a half-wave rectifier.
* Input: 10 V peak, 50 Hz AC.
* Compare filtered and unfiltered output voltages.

V1  in    0     SIN(0 10 50)
R1  in    n1    10

* Rectifier with capacitor filter
D1  n1    out1  DIODE
C1  out1  0     100u
R2  out1  0     1k

* Rectifier without capacitor filter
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

## 运算放大器的阶跃响应 

```spice
* Observe the step response of a non-inverting amplifier.
* Closed-loop gain: 10.
* Open-loop gain: 100000.
* Gain bandwidth product: 10 MHz.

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
