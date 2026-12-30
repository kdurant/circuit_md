```spice
# Voltage divider

V1 in 0 DC 10
R1 in out 2k
R2 out 0 3k

.control
    op
    print v(out) i(v1)
    quit
.endc

.end
```


```spice
# Nodal analysis - Example 3.5

V1 out n1 DC 30
R1 n1 0 2k

V2 out n2 DC 20
R2 n2 0 5k

R3 out 0 4k

.control
    op
    print v(out) i(v1) i(v2)
    quit
.endc

.end
```

```spice
# RC charging and discharging

V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u

.control
    tran 10u 20m
    plot v(in) v(out)
.endc

.end
```

```spice
# RL step response

V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 100
L1 out 0 100m

.control
    tran 10u 20m
    plot v(out)
    plot i(l1)
.endc

.end
```

```spice
# Series RLC resonance

V1 in 0 AC 1
L1 in n1 10m
C1 n1 out 100n
R1 out 0 100

.control
    ac dec 200 100 100k
    plot db(v(out))
    plot ph(v(out))*180/PI
.endc

.end
```

```spice
# RC low pass filter

V1 in 0 AC 1
R1 in out 1k
C1 out 0 100n

.control
    ac dec 200 10 1Meg
    plot db(v(out))
    plot ph(v(out))*180/PI
.endc

.end
```

```spice
# Full wave bridge rectifier

V1 acp acn SIN(0 12 50)
Rref acn 0 100Meg

D1 acp out DRECT
D2 acn out DRECT
D3 0 acp DRECT
D4 0 acn DRECT

C1 out 0 470u
R1 out 0 1k

.model DRECT D(IS=10n N=1.8 RS=0.1)

.control
    tran 20u 200m
    plot v(acp,acn) v(out)
.endc

.end
```

```spice
# BJT common emitter amplifier

VCC vcc 0 12
V1 in 0 DC 0 AC 1 SIN(0 10m 1k)

* Input coupling
CIN in b 10u

* Base bias
R1 vcc b 47k
R2 b 0 10k

* Collector and emitter resistors
RC vcc c 3.3k
RE e 0 1k

* Transistor
Q1 c b e QN

* Output coupling and load
COUT c out 10u
RL out 0 10k

.model QN NPN(IS=1e-14 BF=100 VAF=100
+ CJE=10p CJC=4p TF=0.4n)

.control
    op
    print v(b) v(e) v(c)

    ac dec 100 10 10Meg
    plot db(v(out))

    tran 2u 5m
    plot v(in) v(out)
.endc

.end
```

```spice
# NMOS common source amplifier

VDD vdd 0 12
V1 in 0 DC 0 AC 1 SIN(0 20m 1k)

CIN in g 1u

* Gate bias
R1 vdd g 300k
R2 g 0 100k

* Drain and source resistors
RD vdd d 3.3k
RS s 0 470

M1 d g s s MN W=10u L=1u

COUT d out 10u
RL out 0 10k

.model MN NMOS(LEVEL=1 VTO=1.5
+ KP=200u LAMBDA=0.02)

.control
    op
    print v(g) v(s) v(d)

    ac dec 100 10 1Meg
    plot db(v(out))

    tran 2u 5m
    plot v(in) v(out)
.endc

.end
```

```spice
# Inverting operational amplifier

V1 in 0 DC 0 AC 1 SIN(0 100m 1k)

RIN in inv 10k
RF out inv 100k

* Simplified single-pole opamp model
E1 raw 0 0 inv 100k
RP raw pole 1k
CP pole 0 15.915u
E2 out 0 pole 0 1

RL out 0 10k

.control
    ac dec 100 10 10Meg
    plot db(v(out))
    plot ph(v(out))*180/PI

    tran 2u 5m
    plot v(in) v(out)
.endc

.end
```



```spice

* Given the circuit in Fig. 3.53, calculate the currents
* i1 through i4.

* Circuit netlist
IS1 0  v1 DC 6
R1  v1 0  20
R2  v1 0  10
IS2 v2 v1 DC 3
R3  v2 0  40
R4  v2 0  40
IS3 0  v2 DC 2

* Simulation
.control
    op

    let i1 = @r1[i]
    let i2 = @r2[i]
    let i3 = @r3[i]
    let i4 = @r4[i]

    print v(v1) v(v2)
    print i1 i2 i3 i4
.endc

.end
```
