from facades import IRON, entrances, facing


def cornice(k, s, w, z, y):
    rich = s["ornament"] == "italianate"
    mat = "weathered metal" if rich else s["trim"]
    for h, d, dz in (
        (
            (0.08, 0.12, -0.60),
            (0.5, 0.165, -0.33),
            (0.13, 0.44, -0.076),
            (0.06, 0.49, 0.005),
        )
        if rich
        else ((0.13, 0.19, -0.07),)
    ):
        k.box(mat, 0, y - d / 2, z + dz, w, d, h, 0.009)
    if not rich:
        return
    n = s["bays"] * 3
    for i in range(n + 1):
        x = (w - 0.32) * (i / n - 0.5)
        for dz, h, d, width in (
            (-0.535, 0.092, 0.242, 0.11),
            (-0.404, 0.18, 0.296, 0.14),
            (-0.26, 0.12, 0.366, 0.166),
            (-0.171, 0.07, 0.405, 0.222),
        ):
            k.box(mat, x, y - d / 2, z + dz, width, d, h, 0.01)
        if not k.simple:
            k.bar(
                IRON,
                (x - 0.08, y - 0.252, z - 0.331),
                (x + 0.08, y - 0.252, z - 0.331),
                0.057,
                12,
            )
            if i < n:
                for j in (1, 2, 3):
                    k.box(
                        mat,
                        x + (w - 0.32) / n * j / 4,
                        y - 0.216,
                        z - 0.17,
                        0.065,
                        0.134,
                        0.079,
                    )


def roof(k, s, front):
    d = s["dimensions"]
    w, z, depth_extent = d["width"], d["height"], d["depth"]
    depth = depth_extent - front
    c = (depth_extent + front) / 2
    k.group = "Roof"
    if s["roof"] == "flat":
        k.box(s["roof_finish"], 0, c, z - 0.076, w, depth, 0.152)
        for sign in (-1, 1):
            x = sign * (w / 2 - 0.086)
            k.box(s["side"], x, c, z + 0.16, 0.172, depth, 0.32)
            k.box("concrete", x, c, z + 0.345, 0.19, depth, 0.05)
        for y in (front + 0.09, depth_extent - 0.09):
            k.box(s["trim"], 0, y, z + 0.063, w - 0.344, 0.18, 0.126)
            k.box("weathered metal", 0, y, z + 0.138, w - 0.344, 0.212, 0.024)
        if s["skylight"]:
            k.box(IRON, 0, c, z + 0.093, 1.38, 1.79, 0.186)
            k.box("pale glass", 0, c, z + 0.208, 1.32, 1.73, 0.066)
            for i in range(-2, 3):
                k.box(IRON, i * 0.32, c, z + 0.25, 0.039, 1.765, 0.034)
        if s["family"] in ("apartment", "tower", "shop"):
            k.box("concrete", 0, c + depth * 0.2, z + 0.565, w * 0.37, depth * 0.18, 1.13)
            k.box(
                IRON,
                0,
                c + depth * 0.2,
                z + 1.167,
                w * 0.37 + 0.15,
                depth * 0.18 + 0.15,
                0.074,
            )
            for j in range(6):
                k.box(
                    IRON,
                    0,
                    c + depth * 0.11,
                    z + 0.25 + j * 0.105,
                    w * 0.29,
                    0.064,
                    0.038,
                )
    else:
        run = min(w * 0.30, depth * 0.32, 2.7)
        x = w / 2 + 0.16
        lower = [
            (-x, -0.2, z),
            (x, -0.2, z),
            (x, depth_extent + 0.2, z),
            (-x, depth_extent + 0.2, z),
        ]
        ridge = min(w * 0.46, depth_extent * 0.32) if s["roof"] == "hip" else -0.2
        planes = [(1, 2, 5, 4), (3, 0, 4, 5), (0, 3, 2, 1)]
        if s["roof"] == "hip":
            planes.extend([(0, 1, 4), (2, 3, 5)])
        k.shape(
            s["roof_finish"],
            lower + [(0, ridge, z + run), (0, depth_extent - ridge, z + run)],
            planes,
        )
        if s["roof"] == "gable":
            for y in (0, depth_extent):
                k.shape(
                    s["side"],
                    [(-x, y, z), (x, y, z), (0, y, z + run)],
                    [(0, 1, 2) if y == 0 else (2, 1, 0)],
                )
    if d["chimney_top"]:
        for y in (front + 0.27 * depth, front + 0.76 * depth):
            x = -w / 2 + 0.43
            t = d["chimney_top"]
            k.box("historic brick", x, y, (t + z - 0.36) / 2, 0.52, 0.76, t - z - 0.16)
            for dz, b in ((-0.395, 0.58), (-0.272, 0.64)):
                k.box("red brick", x, y, t + dz, b, b + 0.25, 0.12, 0.009)
            for side in (-1, 1):
                k.bar(
                    "rock",
                    (x, y + side * 0.17, t - 0.24),
                    (x, y + side * 0.17, t),
                    0.119,
                    12,
                )


def build(k, s):
    d = s["dimensions"]
    w, depth_extent = d["width"], d["depth"]
    z = 0
    for i, h in enumerate(s["levels"]):
        k.group = "Storey %02d" % (i + 1)
        shift = s["setback"] if i == d["storeys"] - 1 else 0
        for back in (False, True):
            facing(k, s, w, depth_extent if back else shift, z, h, i, back=back)
        for sign in (-1, 1):
            if s["party_walls"] or shift:
                k.box(
                    s["side"],
                    sign * (w / 2 - 0.144),
                    (depth_extent + shift) / 2,
                    z + h / 2,
                    0.288,
                    depth_extent - shift - 0.592,
                    h,
                )
            else:
                facing(k, s, depth_extent - 0.592, sign * w / 2, z, h, i, side=sign)
        k.box(
            "concrete",
            0,
            (depth_extent + shift) / 2,
            z + 0.056,
            w - 0.52,
            depth_extent - shift - 0.52,
            0.112,
        )
        if not i:
            k.box(s["trim"], 0, depth_extent - 0.04, 0.105, w, 0.17, 0.21)
        if shift:
            k.box("concrete", 0, shift / 2, z, w, shift, 0.16)
            k.box("glass", 0, 0.064, z + 0.574, w, 0.046, 1.1)
            k.box(IRON, 0, 0.064, z + 1.135, w, 0.076, 0.056)
        if i and s["ornament"] != "plain":
            k.box(s["trim"], 0, shift - 0.026, z - 0.044, w, 0.115, 0.106, 0.008)
        z += h
    cornice(k, s, w, z, shift)
    roof(k, s, shift)
    run = 1.02 + 0.273 * (round(d["entry"] / 0.175) - 1) if d["entry"] else 0
    if run and s["doors"] == 1:
        k.group = "Area rail"
        k.box("concrete", 0, -run / 2, 0.021, w, run, 0.042)
        step = -w / 2 + (entrances(s)[0] + 0.5) * w / s["bays"]
        for sign in (-1, 1):
            a = step + sign * (s["door_width"] / 2 + 0.28)
            b = sign * (w / 2 - 0.075)
            if abs(a - b) < 0.46:
                continue
            k.fence((a, -run, 0), (b, -run, 0), 0.97, True)
            k.fence((b, -run, 0), (b, -0.14, 0), 0.97, True)
            k.fence((a, -run, 0), (a, -run + 1.5, 0), 0.97, True)
    return (
        max(
            run,
            1.25 if s["balcony"] == "projecting" else s["bay_projection"],
            1.488 if s["ground_use"] != "residential" else 0.49,
        )
        - depth_extent
    ) / 2
