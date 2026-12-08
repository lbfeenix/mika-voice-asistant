"""Trace compact, Earth-fixed field lines from the official IGRF-14 coefficients."""

import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COEFFICIENTS = ROOT / "downloaded/Jarvis/igrf14coeffs.txt"
SOURCE = "https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt"
OUTPUT = ROOT / "web/assets/jarvis/earth-magnetic-field.json"
EPOCH = 2026.0
DEGREE = 13
MAX_RADIUS = 2.55
STEP = 0.045


def unit(point):
    length = math.hypot(*point)
    return tuple(value / length for value in point)


def add(point, direction, distance):
    return tuple(value + component * distance for value, component in zip(point, direction))


def read_coefficients(path):
    terms = {}
    for row in path.read_text(encoding="ascii").splitlines():
        columns = row.split()
        if not columns or columns[0] not in ("g", "h"):
            continue
        kind, degree, order = columns[:3]
        n, m = int(degree), int(order)
        normalization = math.sqrt((2 if m else 1) * math.factorial(n - m) / math.factorial(n + m))
        value = float(columns[-2]) + (EPOCH - 2025) * float(columns[-1])
        terms[kind, n, m] = value * normalization
    if len(terms) != DEGREE * (DEGREE + 2):
        raise ValueError("Incomplete IGRF-14 coefficients.")
    return terms


def potential(point, terms):
    x, y, z = point
    radius = math.hypot(x, y, z)
    cosine = z / radius
    sine = math.hypot(x, y) / radius
    longitude = math.atan2(y, x)
    cosines = [math.cos(m * longitude) for m in range(DEGREE + 1)]
    sines = [math.sin(m * longitude) for m in range(DEGREE + 1)]
    legendre = [[0.0] * (n + 1) for n in range(DEGREE + 1)]
    legendre[0][0] = 1.0
    total = 0.0
    # Unnormalized associated Legendre functions without the Condon-Shortley phase.
    for n in range(1, DEGREE + 1):
        legendre[n][n] = (2 * n - 1) * sine * legendre[n - 1][n - 1]
        for m in range(n):
            previous = legendre[n - 2][m] if m < n - 1 else 0
            legendre[n][m] = (
                (2 * n - 1) * cosine * legendre[n - 1][m] - (n + m - 1) * previous
            ) / (n - m)
        total += sum(
            legendre[n][m] * (terms["g", n, m] * cosines[m] + terms.get(("h", n, m), 0) * sines[m])
            for m in range(n + 1)
        ) / radius ** (n + 1)
    return total


def field(point, terms):
    epsilon = 0.00001
    axes = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
    return tuple(
        (potential(add(point, axis, -epsilon), terms) - potential(add(point, axis, epsilon), terms))
        / (2 * epsilon)
        for axis in axes
    )


def trace(seed, terms, direction):
    points = []
    point = seed
    for _ in range(200):
        # A normalized midpoint step samples the shape at approximately constant arc length.
        tangent = unit(field(point, terms))
        midpoint = add(point, tangent, direction * STEP / 2)
        endpoint = add(point, unit(field(midpoint, terms)), direction * STEP)
        radius = math.hypot(*endpoint)
        if radius <= 1:
            segment = tuple(end - start for start, end in zip(point, endpoint))
            squared = sum(value * value for value in segment)
            along = sum(start * value for start, value in zip(point, segment))
            discriminant = along**2 - squared * (sum(value * value for value in point) - 1)
            crossing = (-along - math.sqrt(discriminant)) / squared
            return [*points, add(point, segment, crossing)]
        if radius > MAX_RADIUS:
            break
        points.append(endpoint)
        point = endpoint
    raise ValueError("Field line did not close within the modeled region.")


def lines(terms):
    axis = unit((terms["g", 1, 1], terms["h", 1, 1], terms["g", 1, 0]))
    east = unit((-axis[1], axis[0], 0))
    north = (
        axis[1] * east[2] - axis[2] * east[1],
        axis[2] * east[0] - axis[0] * east[2],
        axis[0] * east[1] - axis[1] * east[0],
    )
    for radius, count, offset in ((1.45, 12, 0), (1.83, 16, 0.25), (2.24, 20, 0.5)):
        for index in range(count):
            angle = (index + offset) * math.tau / count
            seed = add(
                add((0, 0, 0), east, radius * math.cos(angle)), north, radius * math.sin(angle)
            )
            line = [*reversed(trace(seed, terms, -1)), seed, *trace(seed, terms, 1)]
            samples = [*line[:-1:2], line[-1]]
            # Jarvis uses east at longitude 90° for X, south for Y, and Greenwich for Z.
            yield [[round(y, 5), round(-z, 5), round(x, 5)] for x, y, z in samples]


def main():
    geometry = list(lines(read_coefficients(COEFFICIENTS)))
    asset = {
        "source": {
            "model": "IGRF-14",
            "epoch": EPOCH,
            "coefficients": SOURCE,
            "sha256": hashlib.sha256(COEFFICIENTS.read_bytes()).hexdigest(),
        },
        "coordinates": geometry,
    }
    OUTPUT.write_text(json.dumps(asset, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Prepared {len(geometry)} magnetic field lines and {sum(map(len, geometry))} points.")


if __name__ == "__main__":
    main()
