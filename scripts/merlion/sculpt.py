"""Rebuild the two original Merlion meshes. Run with numpy, scipy, scikit-image,
trimesh, embreex and fast-simplification installed. Coordinates are metres, +X faces the bay.
"""

from itertools import pairwise
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from trimesh.ray.ray_pyembree import RayMeshIntersector

ROOT = Path(__file__).resolve().parents[2]
STONE = "#f3ede1"
RECESS = "#cfc4b3"
TAU = 2 * np.pi
parts = []


def linear_rgb(hex_color):
    srgb = np.frombuffer(bytes.fromhex(hex_color[1:]), dtype="uint8") / 255
    return np.where(srgb < 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def add(mesh, color, shade=1):
    rgb = linear_rgb(color) * np.asarray(shade).reshape(-1, 1)
    mesh.visual.vertex_colors = np.broadcast_to(
        np.round(255 * rgb).clip(0, 255), (len(mesh.vertices), 3)
    ).astype("uint8")
    parts.append(mesh)
    return mesh


def surface(points, color, reverse=False, shade=1):
    rows, cols, _ = points.shape
    ids = np.arange(rows * cols).reshape(rows, cols)
    a, b, c, d = ids[:-1, :-1], ids[:-1, 1:], ids[1:, :-1], ids[1:, 1:]
    faces = np.stack([a, b, c, b, d, c], axis=-1).reshape(-1, 3)
    if reverse:
        faces = faces[:, ::-1]
    mesh = trimesh.Trimesh(points.reshape(-1, 3), faces, process=False)
    return add(mesh, color, shade)


def iso(bounds, field, step, count, color):
    axes = [np.arange(a, b, step) for a, b in bounds]
    x, y, z = np.meshgrid(*axes, indexing="ij", sparse=True)
    values = field(x, y, z)
    verts, faces, _, _ = marching_cubes(values, 0, spacing=(step,) * 3)
    mesh = trimesh.Trimesh(verts + np.array([v[0] for v in axes]), faces, process=False)
    if mesh.volume < 0:
        mesh.invert()
    mesh = mesh.simplify_quadric_decimation(face_count=count)
    gradient = np.stack(np.gradient(values, step), axis=-1)
    mesh.vertex_normals = trimesh.util.unitize(RegularGridInterpolator(axes, gradient)(mesh.vertices))
    return add(mesh, color)


def ell(x, y, z, center, radius):
    return (np.sqrt(sum(((v - c) / r) ** 2 for v, c, r in zip((x, y, z), center, radius))) - 1) * min(radius)


def blend(a, b, k):
    return np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)


def oval(center, radius, color, tilt=0, rings=(10, 10)):
    m = trimesh.creation.uv_sphere(count=rings)
    m.vertices *= radius
    m.apply_transform(trimesh.transformations.rotation_matrix(tilt, (0, 0, 1)))
    m.apply_translation(center)
    return add(m, color)


def interpolate(y, knots, values):
    return PchipInterpolator(knots, values)(np.clip(y, knots[0], knots[-1]))


# Side elevations, including the forward turn of the tail. Its two lobes rise
# ABOVE the aperture on the breast. The open space goes all the way through.
def section(y):
    levels = [0.85, 1.02, 1.32, 1.85, 2.55, 3.35, 4.12, 4.75, 5.25, 5.62, 5.72]
    left = interpolate(y, levels, [-0.89, -1.17, -1.25, -1.29, -1.26, -1.22, -1.16, -1.11, -1, -0.88, -0.8])
    right = interpolate(y, levels, [1.41, 1.75, 1.84, 1.84, 1.72, 1.68, 1.73, 1.91, 2.17, 2.23, 2.13])
    width = interpolate(y, levels, [0.57, 0.86, 0.99, 1.06, 1.07, 1.07, 1.09, 1.11, 1.09, 0.96, 0.86])
    return (left + right) / 2, (right - left) / 2, width


def fish_depth(x, y):
    mid, rx, rz = section(y)
    # The large scales wrap an almost round back. The palmette on the breast is thinner.
    taper = (0.30 + 0.39 * np.clip((y - 2.85) / 1.3, 0, 1)) / (1 + np.exp(-5 * (x - 0.86)))
    return rz * np.sqrt(np.clip(1 - ((x - mid) / rx) ** 2, 0, 1)) * (1 - taper)


# The six soft-edged rays are relief on the fish surface. Their contours are
# Beziers in the side elevation, projected onto each side of the body.
RAYS = [
    [(0.53, 2.10), (0.30, 2.65), (0.92, 2.94), (1.49, 2.58)],
    [(0.34, 2.35), (0.12, 2.96), (0.91, 3.36), (1.48, 2.62)],
    [(0.22, 2.70), (0.02, 3.41), (0.78, 3.73), (1.47, 2.65)],
    [(0.27, 3.09), (0.14, 3.97), (0.73, 4.12), (1.47, 2.72)],
    [(0.52, 3.56), (0.44, 4.48), (1.19, 4.51), (1.50, 2.78)],
    [(1.00, 4.06), (1.06, 4.75), (1.44, 5.19), (1.54, 2.83)],
]


def palmette():
    root = np.array([1.51, 2.60])
    ribs = [*RAYS, [(1.63, 5.29), (1.65, 4.9), (1.50, 4.00), root]]
    u, v = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, 5))

    def curve(controls):
        return sum(
            weight[..., None] * np.array(pt)
            for weight, pt in zip([(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u**3], controls)
        )

    for side in [-1, 1]:
        for a, b in pairwise(ribs):
            xy = curve(a) * (1 - v[..., None]) + curve(b) * v[..., None]
            x = xy[:, :, 0] - 0.14 * np.sin(np.pi * v) * (1 - u) ** 4
            y = xy[:, :, 1] + 0.06 * np.sin(np.pi * v) * (1 - u) ** 3
            relief = 0.008 + 0.074 * (1 - v) * (0.60 + 0.40 * np.sin(u * np.pi)) * (1 - u**4)
            z = side * (fish_depth(x, y) + relief)
            p = np.stack((x, y, z), axis=-1)
            surface(p, STONE, reverse=side < 0, shade=0.88 + 0.105 * (1 - v))
            for edge in [0, -1]:
                lip = p[edge].copy()
                inner = lip.copy()
                inner[:, 2] -= side * (0.10 if edge == 0 else 0.025)
                surface(np.stack((lip, inner)), STONE, reverse=(edge == 0) == (side < 0), shade=0.86)


def body_field(x, y, z):
    mid, rx, rz = section(y)
    depth = rz * (1 - (0.30 + 0.39 * np.clip((y - 2.85) / 1.3, 0, 1)) / (1 + np.exp(-5 * (x - 0.86))))
    d = (np.sqrt(((x - mid) / rx) ** 2 + (z / depth) ** 2) - 1) * depth
    # Narrow waist and rounded upper ends of the divided terminal fin.
    top = 5.24 + 0.46 * np.tanh((x - 1.82) * 4) - 0.13 * np.exp(-((z / 0.105) ** 2))
    top += 1.68 / (1 + np.exp(12 * (x - 1.00)))
    # Below the fork the slender central groove continues down the breast.
    groove = 0.062 * np.exp(-((z / 0.083) ** 2)) * np.clip(x - 1.0, 0, 1) * np.clip(y - 2.65, 0, 1)
    d += groove

    d = -blend(-d, np.minimum(y - 0.86, top - y), 0.14)
    # Two rounded lobes at the end of the tail above the fan.
    stops = [2.30, 2.62, 3.05, 3.62, 4.28, 4.78, 5.21, 5.41, 5.63]
    axis = interpolate(y, stops, [1.55, 1.61, 1.63, 1.64, 1.72, 1.82, 2.00, 2.12, 2.16])
    # The terminal lobes curl back under the lower jaw.
    axis -= 0.55 * np.clip((y - 5.57) / 0.48, 0, 1) ** 1.4
    rx_fin = interpolate(y, stops, [0.12, 0.16, 0.15, 0.14, 0.16, 0.19, 0.22, 0.22, 0.15])
    rz_fin = interpolate(y, stops, [0.16, 0.16, 0.14, 0.14, 0.145, 0.155, 0.18, 0.18, 0.15])
    # Round over the top and split the lip. Both blades run all the way
    # down to the scaled rosette on the front of the pedestal.
    top_cap = np.maximum(y - 5.66, 0) / 0.51
    terminal = (
        np.sqrt(((x - axis) / (rx_fin * 1.5)) ** 2 + ((abs(z) - 0.105) / (rz_fin * 1.55)) ** 2 + top_cap**2) - 1
    ) * 0.16
    terminal = np.maximum(terminal, 2.30 - y)
    d = blend(d, terminal, 0.06)
    hole = np.sqrt(((x - 0.99) / 0.258) ** 2 + ((y - 2.37) / 0.30) ** 2) - 1
    return -blend(-d, hole * 0.30, 0.16)


def scales():
    # Map overlapping, fluted porcelain plate edges directly onto the body surface.
    for row, y in enumerate(np.arange(1.05, 5.7, 0.224)):
        count = 16
        for i in range(count):
            angle = (i + 0.5 * (row % 2)) * TAU / count
            mid, rx, _ = section(y)
            x = mid + rx * np.cos(angle)
            if (y > 4.46 and x < -0.29) or y > 5.53:
                continue  # Covered by the rear mane, or above the highest side opening.
            # The carved rays take over above the curled, scale-covered tail tip.
            if x > 0.23 + 0.48 * np.clip(y - 3.25, 0, 1.8) and y > 2.10 + 0.39 * (x - 0.35) and y < 5.7:
                continue
            if np.hypot((x - 0.99) / 0.44, (y - 2.37) / 0.51) < 1.05:
                continue
            u, v = np.meshgrid(np.linspace(-1, 1, 9), np.array([0, 0.72, 1]))
            arch = np.sqrt(np.maximum(0, 1 - u * u))
            curl = np.clip((x + 0.1) / 1.5, 0, 1) * np.clip((3.2 - y) / 0.95, 0, 1)
            # Rotate the plates around the bend so their rims turn up at the front.
            rot = curl * np.pi
            across = u * (0.15 + 0.18 * v)
            along = 0.14 - v * (0.16 + 0.22 * arch)
            a = angle + (across * np.cos(rot) - along * np.sin(rot)) * TAU / count / 0.61
            h = y + along * np.cos(rot) + across * np.sin(rot)
            mid, rx, _ = section(h)
            sx = mid + rx * np.cos(a)
            sz = np.sign(np.sin(a)) * fish_depth(sx, h)
            ridge = (0.016 + 0.012 * arch + 0.049 * (0.5 + 0.5 * np.cos(u * 4 * np.pi)) * arch) * v**1.5 - 0.004
            p = np.stack((sx + ridge * np.cos(a), h, sz + ridge * np.sin(a)), axis=-1)
            # A folded-under lip shades each plate even when the sun is overhead.
            under = p[-1:] - np.stack(
                (0.074 * np.cos(a[-1:]), np.full_like(a[-1:], 0.024) * np.cos(rot), 0.074 * np.sin(a[-1:])),
                axis=-1,
            )
            shade = np.concatenate(
                (0.90 + 0.05 * v + (0.07 + 0.16 * curl) * np.cos(u * 4 * np.pi) * v, np.full((1, 9), 0.70))
            )
            surface(np.concatenate((p, under)), STONE, shade=shade)


def face_field(x, y, z):
    az = np.abs(z)

    def egg(cx, cy, cz, rx, ry, rz):
        return ell(x, y, az, (cx, cy, cz), (rx, ry, rz))

    d = egg(0.37, 7.32, 0, 1.12, 1.14, 1.00)
    for e, k in [
        (egg(0.95, 7.40, 0.55, 0.64, 0.74, 0.53), 0.18),  # cheeks
        (egg(1.32, 7.69, 0, 0.70, 0.40, 0.46), 0.18),  # sloping nasal bridge
        (egg(1.79, 7.39, 0.35, 0.56, 0.50, 0.46), 0.12),  # bilateral muzzle
        (egg(2.066, 7.63, 0, 0.35, 0.26, 0.39), 0.065),  # nose leather
        (egg(1.38, 6.66, 0, 0.69, 0.36, 0.62), 0.18),  # underjaw
        (egg(1.72, 6.64, 0, 0.42, 0.29, 0.49), 0.08),
        (egg(1.11, 7.92, 0.65, 0.40, 0.18, 0.34), 0.10),  # brows
    ]:
        d = blend(d, e, k)
    chin_groove = egg(2.13, 6.57, 0, 0.10, 0.15, 0.031)
    d = -blend(-d, chin_groove, 0.04)
    # Broad undercut makes a genuine open jaw and leaves rounded corners at the cheek.
    mouth = egg(1.90, 6.97, 0, 0.95, 0.221, 0.83)
    d = -blend(-d, mouth, 0.042)
    nostril = egg(2.377, 7.593, 0.196, 0.099, 0.09, 0.11)
    d = -blend(-d, nostril, 0.035)
    cleft = egg(2.31, 7.29, 0, 0.20, 0.24, 0.032)
    d = -blend(-d, cleft, 0.021)
    # Brow crest and the inset, forward-facing teacup eyes.
    lateral = -(x - 1.33) * 0.64 + (az - 0.73) * 0.77
    depth = (x - 1.33) * 0.77 + (az - 0.73) * 0.64
    crest = ell(depth, y, lateral, (0, 7.98, 0), (0.15, 0.105, 0.34))
    d = blend(d, crest, 0.055)
    socket = ell(depth, y, lateral, (0.115, 7.84, 0), (0.18, 0.115, 0.216))
    return -blend(-d, socket, 0.034)


def head():
    m = iso([(-1, 2.53), (6.1, 8.6), (-1.35, 1.35)], face_field, 0.026, 5900, STONE)
    x, y, z = m.vertices.T
    mouth = (1 - np.clip((x - 1.59) / 0.32, 0, 1)) * np.exp(-(((y - 6.97) / 0.292) ** 4)) * (x > 0.82)
    mouth *= np.clip((0.75 - abs(z)) / 0.17, 0, 1)
    add_shade = 1 - 0.85 * mouth
    m.visual.vertex_colors[:, :3] = np.round(m.visual.vertex_colors[:, :3] * add_shade[:, None])
    oval((1.02, 6.97, 0), (0.19, 0.230, 0.47), "#5d5249")
    nozzle = trimesh.creation.annulus(r_min=0.083, r_max=0.121, height=0.55, sections=24)
    nozzle.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, (0, 1, 0)))
    nozzle.apply_translation((1.34, 6.97, 0))
    add(nozzle, "#897f70")

    def surface_y(x, z, start, end):
        ys = np.linspace(start, end, 160)
        inside = np.flatnonzero(face_field(x, ys, z) < 0)
        return ys[inside[0]]

    for side in [-1, 1]:
        # A convex almond of porcelain inside two sculpted lids.
        u, v = np.meshgrid(np.linspace(-1, 1, 23), np.linspace(-1, 1, 9))
        shape = 1 - u**2
        depth = 0.056 + 0.046 * shape * (1 - v * v)
        lateral = 0.191 * u
        y = 7.838 + 0.077 * shape * v + 0.018 * u
        ex = 1.33 + 0.77 * depth - 0.64 * lateral
        ez = side * (0.73 + 0.64 * depth + 0.77 * lateral)
        eye = surface(np.stack((ex, y, ez), axis=-1), "#ddd4c4", reverse=(side > 0))
        pupil = np.clip((0.082 - np.hypot(lateral, (y - 7.84))) / 0.022, 0, 1)
        dark = linear_rgb("#493a36")
        ivory = linear_rgb("#ddd4c4")
        eye.visual.vertex_colors[:, :3] = np.round(255 * (ivory + (dark - ivory) * pupil.reshape(-1, 1)))
        for upper in [-1, 1]:
            u, v = np.meshgrid(np.linspace(-1, 1, 23), np.linspace(0, 1, 6))
            shape = np.maximum(0, 1 - u * u)
            lateral = 0.23 * u
            y = 7.838 + 0.019 * u + upper * (0.056 + 0.084 * v) * shape
            depth = 0.069 + 0.035 * shape * np.sin(np.pi * (0.18 + 0.82 * v)) - 0.087 * v * v
            ex = 1.33 + 0.77 * depth - 0.64 * lateral
            ez = side * (0.73 + 0.64 * depth + 0.77 * lateral)
            surface(np.stack((ex, y, ez), axis=-1), STONE, reverse=(side * upper > 0), shade=0.90 + 0.095 * v)
        # Three short tapered incisions follow the actual surface of the cheek.
        for j in range(3):
            u, v = np.meshgrid(np.linspace(0, 1, 13), np.linspace(0, 1, 4))
            x = 1.73 + 0.49 * u
            cy = 7.45 - j * 0.076 + (u - 0.5) * (0.09 - j * 0.083)
            y = cy + (v - 0.5) * 0.060 * np.sin(np.pi * u) ** 0.65
            lo = np.zeros_like(x)
            hi = np.ones_like(x)
            for _ in range(12):
                mid = (lo + hi) / 2
                inside = face_field(x, y, mid) < 0
                lo = np.where(inside, mid, lo)
                hi = np.where(inside, hi, mid)
            z = side * (hi + 0.008 + 0.012 * np.sin(v * np.pi))
            surface(np.stack((x, y, z), axis=-1), "#d7cdbd", reverse=side < 0, shade=0.84 + 0.16 * v)
        for start, end, sgn in [(6.98, 7.46, -1), (6.96, 6.48, 1)]:
            x, z = (1.97 if sgn < 0 else 1.80), side * 0.37
            y = surface_y(x, z, start, end)
            cone = trimesh.creation.cone(0.091, 0.173 if sgn < 0 else 0.121, sections=16)
            cone.apply_transform(trimesh.transformations.rotation_matrix(-sgn * np.pi / 2, (1, 0, 0)))
            cone.apply_translation((x, y - 0.027 * sgn, z))
            add(cone, "#e9ddc6")
        # Little pointed ears emerge from the crown, facing forward.
        a, v = np.meshgrid(np.linspace(0, TAU, 21), np.linspace(0, 1, 14))
        r = np.sin(np.pi * v) ** 0.66 * (1 - 0.59 * v)
        x = 0.60 - 0.14 * v + 0.23 * r * np.cos(a)
        y = 8.015 + 0.54 * v
        z = side * (0.71 + 0.15 * v + 0.26 * r * np.sin(a))
        surface(
            np.stack((x, y, z), axis=-1),
            STONE,
            reverse=(side > 0),
            shade=1 - 0.18 * r * np.maximum(0, np.cos(a)) ** 4,
        )
    for n in range(6):
        z = (n - 2.5) * 0.115
        for direction, x, gum in [(-1, 2.045, 7.52), (1, 1.89, 6.46)]:
            x -= 0.17 * abs(z)
            y = surface_y(x, z, 6.97, gum)
            tooth = trimesh.creation.box(extents=[0.105, 0.095, 0.108])
            tooth.apply_translation((x, y + 0.028 * direction, z))
            add(tooth, "#e9dfcc")


def mane():
    # All tiers follow the same crown surface at a given height. Only the last
    # few centimetres at a ledge turn outward, then back underneath the stone.
    levels = [3.94, 4.30, 5.0, 5.8, 6.3, 6.65, 7.15, 7.65, 8.0, 8.27, 8.45, 8.55, 8.59]
    rear = [-1.49, -1.39, -1.25, -1.20, -1.20, -1.22, -1.19, -1.14, -1.01, -0.80, -0.48, -0.07, 0.21]
    front = [1.53, 1.51, 1.48, 1.30, 1.02, 0.72, 0.71, 0.88, 1.0, 0.89, 0.71, 0.46, 0.24]
    width = [1.14, 1.14, 1.10, 1.07, 1.11, 1.17, 1.22, 1.22, 1.14, 0.94, 0.66, 0.32, 0.025]
    borders = [0, 0.58, 1.09, 1.40, 1.78, 2.30, np.pi]
    heights = [4.15, 4.19, 5.39, 5.43, 4.25, 4.15]
    for side in [-1, 1]:
        for j, (a0, a1) in enumerate(pairwise(borders)):
            hem = heights[j]
            ledges = []
            if j >= 4:
                ledges.append(5.48)
            if j >= 5:
                ledges.append(6.57)
            # Paired samples immediately above/below each fold define a shadowed return.
            stations = list(np.arange(8.59, hem, -0.18))
            stations.extend(
                [
                    8.57,
                    8.54,
                    8.49,
                    hem + 0.025,
                    hem,
                    *[v + d for v in ledges for d in [-0.025, 0, 0.03, 0.10]],
                ]
            )
            h, u = np.meshgrid(sorted(set(stations), reverse=True), np.linspace(0, 1, 9), indexing="ij")
            a = a0 + (a1 - a0) * u
            bend = 0.22 * np.sin(2 * a) * np.exp(-(((h - 7.77) / 0.85) ** 2)) - 0.105 * np.sin(a) * np.exp(
                -(((h - 5.3) / 1.24) ** 2)
            )
            theta = a + bend + 0.012 * (2 * u - 1) * np.sin(a)
            y = h + (
                0.12 * np.cos(a) + (0.07 + 0.23 * (a / np.pi) ** 2) * np.abs(2 * u - 1) - 0.05
            ) * np.clip((7.5 - h) / 1.8, 0, 1)
            lo = interpolate(h, levels, rear)
            hi = interpolate(h, levels, front)
            rz = 1.075 * interpolate(h, levels, width)
            roll = 0.040 * (1 - abs(2 * u - 1)) - 0.035 * np.exp(-(((u - 0.94) / 0.09) ** 2))
            relief = 1 + 0.032 * roll / 0.04 * np.clip((8.56 - h) / 0.30, 0, 1)
            split = np.clip((h - 5.47) * 0.68, 0, 1.31)
            channel = np.exp(-(((a - split) / 0.20) ** 2)) * np.exp(-(((h - 6.26) / 1.09) ** 4))
            relief += 0.074 * channel
            seam = np.pi - a
            crown_fade = np.clip((8.58 - h) / 0.28, 0, 1)
            relief += crown_fade * (
                0.105 * np.exp(-(((seam - 0.12) / 0.09) ** 2)) - 0.070 * np.exp(-((seam / 0.055) ** 2))
            )
            shade = 1 - 0.085 * channel - 0.14 * crown_fade * np.exp(-((seam / 0.06) ** 2))
            for lip in ledges + [hem]:
                k = h - lip
                relief += 0.10 * np.exp(-np.maximum(k, 0) / 0.40) * np.clip(1 + k / 0.025, 0, 1)
                shade -= 0.19 * np.exp(-(((k + 0.018) / 0.043) ** 2))
            cx = (hi + lo) / 2
            x = cx + (hi - lo) / 2 * relief * np.cos(theta)
            z = side * rz * relief * np.sin(theta)
            p = np.stack((x, y, z), axis=-1)
            inset = p[-1:].copy()
            inset[:, :, 0] = cx[-1:] + (inset[:, :, 0] - cx[-1:]) * 0.88
            inset[:, :, 2] *= 0.86
            inset[:, :, 1] += 0.038
            surface(
                np.concatenate([p, inset]),
                STONE,
                reverse=side < 0,
                shade=np.vstack([shade, np.full((1, len(u[0])), 0.77)]),
            )
            for edge in [0, -1]:
                line = p[:, edge, :]
                inner = line.copy()
                inner[:, 0] = cx[:, edge] + (inner[:, 0] - cx[:, edge]) * 0.82
                inner[:, 2] *= 0.82
                surface(np.stack((line, inner), axis=1), STONE, reverse=(edge == 0) == (side > 0))
    for side in [-1, 1]:
        oval((0.16, 8.50, side * 0.25), (0.50, 0.205, 0.26), STONE, 0.09, rings=(8, 8))


def pedestal():
    palette = ["#324e82", "#547aaa", "#e0d5bd", "#438fa4", "#39738f", "#d4cbb7", "#50659d"]
    for j in range(9):
        a, v = np.meshgrid(np.linspace(0, TAU, 65), np.linspace(0, 1, 3))
        t = (j + v) / 9
        radius = np.cos(t * 1.56)
        x = 3.13 * radius * np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.78
        z = 2.02 * radius * np.sin(a)
        crest = 1.32 + 0.74 * np.clip(-x / 1.7, 0, 1) + 0.22 * np.sin(x * 2.3 + 0.6) + 0.11 * np.cos(a * 3)
        y = 0.11 + crest * np.sin(t * np.pi / 2)
        surface(np.stack((x, y, z), axis=-1), palette[j % len(palette)], reverse=True)
    # Tapered rolls curl back into the crest, with a recessed spiral end visible in profile.
    for side in [-1, 1]:
        angle, cross = np.meshgrid(np.linspace(-1.1, 5.9, 29), np.linspace(0, TAU, 9))
        t = (angle + 1.1) / 7
        spiral = 0.50 - 0.46 * t
        radius = 0.17 - 0.115 * t
        x = 2.40 + (spiral + radius * np.cos(cross)) * np.cos(angle)
        y = 0.90 + (spiral + radius * np.cos(cross)) * np.sin(angle)
        z = side * (1.05 + 0.16 * t + radius * np.sin(cross))
        surface(np.stack((x,y,z), axis=-1), "#a3d3d1", reverse=side < 0)
    # Thin round coping underneath the tile.
    a, v = np.meshgrid(np.linspace(0, TAU, 85), np.array([0, 0.04, 0.12, 0.14]))
    r = np.array([0.975, 1, 1, 0.973])[:, None]
    surface(
        np.stack(
            (
                3.20 * r * np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.72,
                v,
                2.07 * r * np.sign(np.sin(a)) * abs(np.sin(a)) ** 0.72,
            ),
            axis=-1,
        ),
        "#bfb6a8",
        reverse=True,
    )


def ambient_shade(mesh):
    # Bake short-range occlusion into the paint. Deep undercuts in the mouth and
    # beneath the hems stay readable under the game's bright hemispherical fill.
    rays = RayMeshIntersector(mesh)
    n = mesh.vertex_normals
    origin = mesh.vertices + 0.012 * n
    occluded = np.zeros(len(origin))
    total = np.zeros_like(occluded)
    for i in range(48):
        h = (i + 0.5) / 24 - 1
        r = np.sqrt(1 - h * h)
        a = i * np.pi * (3 - np.sqrt(5))
        direction = np.array([r * np.cos(a), h, r * np.sin(a)])
        weights = np.maximum(n @ direction, 0)
        total += weights
        samples = np.flatnonzero(weights > 0.01)
        directions = np.tile(direction, (len(samples), 1))
        hits = rays.intersects_first(origin[samples], directions)
        valid = hits >= 0
        samples = samples[valid]
        triangles = hits[valid]
        plane = mesh.face_normals[triangles]
        den = plane @ direction
        dist = np.einsum("ij,ij->i", mesh.triangles[triangles, 0] - origin[samples], plane) / np.where(
            abs(den) < 1e-9, 1, den
        )
        occluded[samples] += weights[samples] * np.clip(1 - abs(dist) / 1.1, 0, 1)
    light = 1 - 0.65 * occluded / np.maximum(total, 0.01)
    colors = mesh.visual.vertex_colors.copy()
    colors[:, :3] = np.round(colors[:, :3] * light[:, None])
    mesh.visual.vertex_colors = colors


def tile_material(mesh, uv, irregular=False):
    # Hand-laid blue ribbons on the main pedestal and finer ivory tesserae on
    # the cub. A periodic code-made tile pattern modulates the vertex paint.
    rng = np.random.default_rng(1972)
    cells = 8
    size = 128
    y, x = np.mgrid[:size, :size] / (size / cells)
    centers = np.indices((cells, cells)).reshape(2, -1).T + 0.5
    if irregular:
        centers += rng.uniform(-0.26, 0.26, centers.shape)
    dx = np.abs(x[..., None] - centers[:, 1])
    dx = np.minimum(dx, cells - dx)
    dy = np.abs(y[..., None] - centers[:, 0])
    dy = np.minimum(dy, cells - dy)
    distance = np.sqrt(dx * dx + dy * dy)
    nearest = np.argmin(distance, axis=-1)
    second = np.partition(distance, 1, axis=-1)[:, :, 1]
    grout = np.clip((second - distance.min(axis=-1)) / 0.09, 0, 1)
    tones = rng.integers(236, 256, len(centers))
    tones[0] = 255
    base = 222 if irregular else 186
    pixels = np.rint(base + (tones[nearest] - base) * grout).astype("uint8")
    colors = mesh.visual.vertex_colors.copy()
    texture = Image.fromarray(pixels).convert("RGB")
    material = trimesh.visual.material.PBRMaterial(
        baseColorTexture=texture, metallicFactor=0.0, roughnessFactor=0.93
    )
    mesh.visual = trimesh.visual.TextureVisuals(uv=uv, material=material)
    mesh.visual.vertex_attributes["color"] = colors


def save(name, mesh):
    # Keep the hard returns at panel hems and the colour changes at tile edges.
    # Each part already shares its own smooth vertices.
    output = ROOT / "assets" / "models-src"
    output.mkdir(parents=True, exist_ok=True)
    mesh.export(output / name, include_normals=True)
    print(f"{name}: {len(mesh.faces)} triangles")


if __name__ == "__main__":
    pedestal()
    base_count = len(parts)
    iso([(-1.55, 2.52), (0.70, 6.65), (-1.3, 1.3)], body_field, 0.040, 2300, STONE)
    scales_begin = len(parts)
    scales()
    scales_end = len(parts)
    palmette()
    mane()
    beginning = len(parts)
    head()
    # A long philtrum and deep chin set the fountain outlet below the brow.
    for feature in parts[beginning:]:
        transform = np.diag([0.965, 1.16, 1.0, 1.0])
        transform[1, 3] = 8.5 * (1 - 1.16) - 0.11
        feature.apply_transform(transform)
    full = trimesh.util.concatenate(parts)
    ambient_shade(full)
    paint = full.visual.vertex_colors.copy()
    uv = np.tile([0.0625, 0.9375], (len(full.vertices), 1))
    offset = 0
    for j, band in enumerate(parts[:9]):
        u, v = np.meshgrid(np.linspace(0, 1, 65), np.linspace(0, 1, 3))
        uv[offset : offset + u.size] = np.column_stack((u.ravel() * 18.0, (j + v.ravel()) * 0.24))
        offset += u.size
    tile_material(full, uv)
    save("merlion.glb", full)
    # The small west-facing companion has a dark low stand and a coarser mosaic.
    small = []
    offset = sum(len(m.vertices) for m in parts[:base_count])
    for i, m in enumerate(parts[base_count:], base_count):
        colors = paint[offset : offset + len(m.vertices)]
        offset += len(m.vertices)
        if scales_begin <= i < scales_end:
            # One fan per plate keeps each overlapping edge, even on a 2 m figure.
            chosen = [0, 8, 26, 24, 22, 20, 18]
            faces = [[0, 1, 4], [1, 2, 3], [1, 3, 4], [0, 4, 5], [0, 5, 6]]
            low = trimesh.Trimesh(m.vertices[chosen], faces, process=False)
            low.vertex_normals = m.vertex_normals[chosen]
            low.visual.vertex_colors = colors[chosen]
        else:
            fraction = 0.25 if i < beginning else 0.112
            target = 720 if i == base_count else max(6, int(len(m.faces) * fraction))
            low = m.simplify_quadric_decimation(face_count=target) if len(m.faces) > target else m.copy()
            if not len(low.faces):
                continue
            nearest = cKDTree(m.vertices).query(low.vertices)[1]
            low.vertex_normals = m.vertex_normals[nearest]
            low.visual.vertex_colors = colors[nearest]
        small.append(low)
    cub = trimesh.util.concatenate(small)
    cub.vertices *= 0.237
    cub.vertices[:, 1] += 0.20
    wave_parts = []
    for band in parts[:9]:
        # Preserve the horizontal bands at cub scale with sixteen sectors.
        ids = np.arange(195).reshape(3, 65)[::2, ::4]
        wave = band.vertices[ids] * [0.237, 0.40, 0.237]
        wave_parts.append(surface(wave, "#648ba2", reverse=True))
        wave_parts[-1].visual.vertex_colors = band.visual.vertex_colors[ids.ravel()]
    a, row = np.meshgrid(np.linspace(0, TAU, 49), np.arange(6))
    radii = np.array([0, 1.51, 1.53, 1.54, 1.72, 1.74])[row]
    heights = np.array([0.07, 0.07, 0.08, 0.19, 0.19, 0.01])[row]
    pool = np.stack([radii * np.cos(a), heights, radii * np.sin(a)], axis=-1)
    soil = surface(pool[:2], "#514937")
    foliage = []
    rng = np.random.default_rng(2411)
    for i in range(84):
        angle = i * 2.40
        radius = rng.uniform(0.73, 1.43)
        center = np.array([radius * np.cos(angle), 0.09, radius * np.sin(angle)])
        for j in range(4):
            axis = angle + j * TAU / 4
            dx, dz = np.cos(axis), np.sin(axis)
            tip = center + [0.16 * dx, rng.uniform(0.14, 0.26), 0.16 * dz]
            mid = (center + tip) / 2
            spread = np.array([-0.04 * dz, 0, 0.04 * dx])
            leaf = trimesh.Trimesh([center, mid + spread, tip, mid - spread, mid + [0, 0.04, 0]],
                                    [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], process=False)
            foliage.append(add(leaf, ["#4f7344", "#688450", "#769453"][i % 3]))
    kerb = surface(pool[1:], "#a59e92")
    companion = trimesh.util.concatenate([cub, *wave_parts, soil, kerb, *foliage])
    x, y, z = companion.vertices.T
    tile_material(companion, np.column_stack(((x + 0.66 * z) * 3.8, (y - 0.34 * z) * 3.8)), irregular=True)
    save("merlion-cub.glb", companion)
