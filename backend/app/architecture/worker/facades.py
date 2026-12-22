"""Components use local opening coordinates, x at the bay centre and positive out from wall."""

from kit import Kit

IRON = "painted metal"
WOOD = "timber"


class Unit:
    def __init__(self, kit: Kit, s, x, y, z, index, back=False, side=0):
        self.k = kit
        self.s = s
        self.x, self.y, self.z = x, y, z
        self.back, self.side = back, side
        self.rich = not (back or side or kit.simple) and s["ornament"] == "italianate"
        self.trim = s["trim"] if not (back or side) else "concrete"
        self.frame = IRON if s["glazing"] != "sash" or self.rich else "ivory"
        self.glass = "glass" if index % 5 else "pale glass"

    def b(self, mat, x, out, z, w, d, h, bevel=0):
        if self.side:
            self.k.box(mat, self.x + self.side * out, self.y + x, self.z + z, d, w, h, bevel)
        else:
            self.k.box(
                mat,
                self.x + x,
                self.y + out * (1 if self.back else -1),
                self.z + z,
                w,
                d,
                h,
                bevel,
            )

    def bracket(self, x, z, size):
        for i, (w, h, d) in enumerate(
            (
                (0.17, 0.14, 0.13),
                (0.19, 0.10, 0.22),
                (0.23, 0.08, 0.3),
                (0.26, 0.06, 0.36),
            )
        ):
            self.b(
                self.trim,
                x,
                d * size / 2 - 0.007,
                (z + size * (h / 2)),
                w * size,
                d * size,
                h * size,
                0.009,
            )
            z += h * size

    def surround(self, w, top, sill, door=False):
        t = self.trim
        if not door or self.z:
            self.b(t, 0, 0.07, sill - 0.05, w + 0.32, 0.30, 0.11, 0.012)
        if self.k.simple:
            return
        for sign in (-1, 1):
            self.b(
                t,
                sign * (w / 2 + 0.065),
                0.034,
                (sill + top) / 2,
                0.128,
                0.13,
                top - sill,
            )
            if self.rich:
                self.b(
                    t,
                    sign * (w / 2 + 0.03),
                    0.105,
                    (sill + top) / 2,
                    0.044,
                    0.05,
                    top - sill,
                    0.005,
                )
                if not door and sill >= 0.4:
                    self.bracket(sign * (w / 2 - 0.04), sill - 0.365, 0.68)
        self.b(t, 0, 0.064, top + 0.074, w + 0.32, 0.19, 0.148, 0.013)
        if self.rich:
            for dz, p, extra, h in (
                (0.17, 0.24, 0.36, 0.045),
                (0.226, 0.294, 0.408, 0.07),
                (0.284, 0.36, 0.47, 0.046),
            ):
                self.b(t, 0, p / 2 - 0.026, top + dz, w + extra, p, h, 0.009)
            if door:
                for sign in (-1, 1):
                    self.bracket(sign * (w / 2 + 0.048), top - 0.37, 1.4)
                self.b(t, 0, 0.24, top + 0.322, w + 0.50, 0.56, 0.07, 0.011)
            for i in range(-4, 5):
                self.b(t, i * w / 10, 0.179, top + 0.128, 0.065, 0.076, 0.082, 0.006)

    def window(self, w, h, sill, shop=False):
        b = self.b
        m = self.frame
        c = sill + h / 2
        if self.k.simple:
            b(self.glass, 0, -0.121, c, w, 0.045, h)
            if self.s["glazing"] == "sash":
                b(m, 0, -0.071, c, w, 0.095, 0.074)
            elif w > 1.4:
                b(m, 0, -0.071, c, 0.065, 0.092, h)
            return
        b("shadow", 0, -0.203, c, w, 0.08, h)
        b(self.glass, 0, -0.147, c, w - 0.07, 0.042, h - 0.07)
        for sign in (-1, 1):
            b(m, sign * (w - 0.064) / 2, -0.078, c, 0.066, 0.134, h)
            b(m, 0, -0.078, c + sign * (h - 0.064) / 2, w - 0.10, 0.14, 0.066)
        if self.s["glazing"] == "sash" and not shop:
            b(m, 0, -0.069, c, w, 0.12, 0.079)
            b(m, 0, -0.097, c, 0.031, 0.063, h - 0.08)
            if not self.k.simple:
                for i in (-1, 1):
                    b(m, 0, -0.105, c + i * (h / 2 - 0.104), w - 0.11, 0.055, 0.032)
        elif shop or self.s["glazing"] == "curtain":
            b(m, 0, -0.06, c + h * 0.28, w, 0.124, 0.066)
            if w > 1.35:
                b(m, 0, -0.08, c, 0.06, 0.13, h)
        else:
            b(m, -w * 0.17, -0.073, c, 0.05, 0.143, h)
        if not shop and (self.rich or self.s["ornament"] == "trim"):
            self.surround(w, h + sill, sill)
        elif not shop:
            self.b(self.trim, 0, 0.02, sill - 0.048, w + 0.15, 0.22, 0.1)

    def portal(self, w, h, raised=False):
        b = self.b
        classic = self.rich or (self.s["glazing"] == "sash" and not self.k.simple)
        m = WOOD if classic else IRON
        b("shadow", 0, -0.239, h / 2, w, 0.06, h)
        for sign in (-1, 1):
            b(m, sign * (w - 0.09) / 2, -0.094, h / 2, 0.09, 0.195, h)
        top = h - 0.49 if h > 2.52 else h - 0.245
        b(self.glass, 0, -0.16, (h + top) / 2, w - 0.14, 0.08, h - top)
        b(m, 0, -0.088, h - 0.045, w, 0.16, 0.09)
        b(m, 0, -0.071, top, w, 0.16, 0.113)
        for i in range(-2, 3):
            b(m, w * i / 6, -0.101, (h + top) / 2, 0.027, 0.04, h - top - 0.08)
        for side in (-1, 1):
            x = w * side * 0.24
            b(m, x, -0.162, top / 2, w * 0.47, 0.083, top)
            b(self.glass, x, -0.108, 0.65 * top, w * 0.32, 0.034, 0.51 * top)
            if classic:
                for a in (-1, 1):
                    b(
                        m,
                        x + w * a * 0.16,
                        -0.072,
                        0.65 * top,
                        0.048,
                        0.065,
                        0.51 * top,
                        0.008,
                    )
                    b(
                        m,
                        x,
                        -0.072,
                        (0.65 + a * 0.252) * top,
                        w * 0.33,
                        0.065,
                        0.047,
                        0.008,
                    )
                b("rock", x, -0.105, 0.20 * top, w * 0.31, 0.049, 0.26 * top, 0.018)
                b(m, x, -0.066, 0.20 * top, w * 0.263, 0.034, 0.22 * top, 0.01)
                b("bronze", side * 0.089, -0.033, 1.04, 0.032, 0.112, 0.256, 0.009)
            else:
                b("bronze", side * 0.11, -0.035, 1.03, 0.034, 0.09, 0.54)
        if self.rich:
            self.surround(w, h, 0, True)
        if not self.k.simple:
            for sign in (-1, 1):
                x = sign * (w / 2 + 0.095)
                b(IRON, x, 0.115, 1.89, 0.132, 0.092, 0.355)
                b("light", x, 0.185, 1.90, 0.092, 0.077, 0.24)
                b(IRON, x, 0.17, 2.046, 0.165, 0.173, 0.046)
        if raised:
            self.stoop(w, self.z)

    def stoop(self, w, z):
        n = round(z / 0.175)
        tread = 0.273
        run = tread * (n - 1)
        lip = 1.02
        sw = w + 0.302
        x = self.x
        for i in range(n):
            h = z * (i + 1) / n
            d = tread if i < n - 1 else lip
            edge = lip + run - i * tread
            self.b(self.trim, 0, edge - d / 2, -z + h / 2, sw, d, h)
            self.b(
                self.trim,
                0,
                edge + 0.01,
                -z + h - 0.028,
                sw + 0.03,
                0.054,
                0.057,
                0.007,
            )
        for a in (-1, 1):
            u = x + a * (sw / 2 - 0.075)
            corner = (u, -lip, z)
            self.k.fence((u, -lip - run, z / n), corner, 0.90, True)
            self.k.fence(corner, (u, -0.16, z), 0.90, True)


def facing(k, s, span, face, z, h, level, side=0, back=False):
    d = s["dimensions"]
    front = not (side or back)
    garden = d["entry"] > 0 and level == 0
    main = level == int(d["entry"] > 0)
    commercial = main and front and s["ground_use"] == "commercial"
    curtain = s["glazing"] == "curtain"
    mat = s["wall"] if front else s["side"]
    count = s["bays"] if not side else max(2, min(15, int(span / 3.3)))
    pitch = span / count
    door_ids = entrances(s)
    for i in range(count):
        x = -span / 2 + (i + 0.5) * pitch
        unit = Unit(
            k,
            s,
            face if side else x,
            x + d["depth"] / 2 if side else face,
            z,
            i + level,
            back,
            side,
        )
        door = front and main and i in door_ids or back and not level and i == count - 1
        balcony = front and not main and not garden and i % 2 == 0 and s["balcony"] != "none"
        w = min(pitch - 0.19, s["window_width"] if not door else s["door_width"])
        if (commercial or curtain) and not door:
            w = pitch - 0.14
        if balcony:
            w = pitch - 0.38
        bottom = (
            0
            if door
            else 0.09 if balcony else 0.16 if commercial or curtain else 0.48 if garden else min(0.78, h * 0.21)
        )
        tall = min(
            h - bottom - 0.37,
            (3.22 if unit.rich else 2.68) if door else h * s["window_fraction"],
        )
        if front and s["ornament"] == "italianate" and level == d["storeys"] - 1:
            tall = min(tall, h - bottom - 1.01)
        if not door and (balcony or commercial or curtain):
            tall = h - bottom - 0.21
        inset = 1.12 if balcony and s["balcony"] == "recessed" else 0
        out = s["bay_projection"] if front and level and not main and i % 2 == 0 else 0
        if inset or out:
            for sign in (-1, 1):
                unit.b(
                    mat,
                    sign * (pitch / 2 - 0.08),
                    (out - inset) / 2 - 0.148,
                    h / 2,
                    0.16,
                    abs(inset - out) + 0.296,
                    h,
                )
            unit.y += inset - out
            unit.b(
                "concrete",
                0,
                (inset - out) / 2,
                0.066,
                pitch,
                abs(out - inset) + 0.23,
                0.132,
            )
            unit.b(
                "concrete",
                0,
                (inset - out) / 2,
                h - 0.066,
                pitch,
                abs(out - inset) + 0.23,
                0.132,
            )
        b = unit.b

        def stone(x, c, w, h):
            if h <= 0.001:
                return
            b(mat, x, -0.148, c, w, 0.296, h)
            if garden and front:
                rows = max(1, round(h / 0.285))
                for j in range(rows):
                    b(
                        mat,
                        x,
                        0.028,
                        c - h / 2 + (j + 0.5) * h / rows,
                        w - 0.012,
                        0.07,
                        h / rows - 0.014,
                        0.007,
                    )

        for sign in (-1, 1):
            stone(sign * (pitch + w) / 4, h / 2, (pitch - w) / 2, h)
        stone(0, bottom / 2, w, bottom)
        stone(0, (h + bottom + tall) / 2, w, h - bottom - tall)
        if door:
            unit.portal(w, tall, front and z > 0)
        else:
            unit.window(w, tall, bottom, commercial)
            if garden and front:
                for n in range(7):
                    b(
                        IRON,
                        (n - 3) * w / 7,
                        0.068,
                        bottom + tall / 2,
                        0.021,
                        0.052,
                        tall,
                    )
                for n in (0.18, 0.8):
                    b(IRON, 0, 0.056, bottom + n * tall, w, 0.064, 0.026)
        if commercial and unit.rich:
            for sign in (-1, 1):
                if sign == 1 and i < count - 1:
                    continue
                xp = sign * (pitch / 2 - (0.067 if i == 0 or sign == 1 else 0))
                b(unit.trim, xp, 0.031, h / 2, 0.134, 0.117, h)
                for zp, deep, hp in (
                    (0.133, 0.208, 0.266),
                    (h - 0.255, 0.155, 0.15),
                    (h - 0.12, 0.22, 0.12),
                ):
                    b(unit.trim, xp, deep / 2, zp, 0.186, deep, hp, 0.008)
        if door and front and not unit.rich and (commercial or s["ground_use"] == "lobby"):
            b(IRON, 0, 0.729, tall + 0.167, pitch, 1.518, 0.09)
            b("pale glass", 0, 0.72, tall + 0.224, pitch - 0.124, 1.35, 0.025)
            for sign in (-1, 1):
                b(
                    IRON,
                    sign * (pitch / 2 - 0.12),
                    0.453,
                    tall + 0.111,
                    0.067,
                    0.956,
                    0.09,
                )
        if balcony:
            reach = inset or 1.25
            b("concrete", 0, reach * 0.5, 0.049, pitch - 0.08, reach + 0.14, 0.098)
            b("balustrade", 0, reach, 0.575, pitch - 0.16, 0.044, 0.99)
            b(IRON, 0, reach, 1.089, pitch - 0.08, 0.076, 0.053)
            for sign in (-1, 1):
                b(IRON, sign * (pitch / 2 - 0.08), reach, 0.56, 0.049, 0.083, 1.09)
            if not inset:
                for sign in (-1, 1):
                    b(
                        "balustrade",
                        sign * (pitch / 2 - 0.08),
                        reach / 2,
                        0.57,
                        0.05,
                        reach,
                        0.98,
                    )


def entrances(s):
    n = s["bays"]
    if s["doors"] > 1:
        return [int((i + 0.5) * n / s["doors"]) for i in range(s["doors"])]
    return [{"left": 0, "right": n - 1, "centre": n // 2}[s["entrance"]]]
