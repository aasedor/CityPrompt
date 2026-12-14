"""Build generalized Rivers District overlays from the pinned CMLC source.

Source artwork stays in the PDF. The character-area fills use reviewed vector
paths. The public realm and bicycle overlays trace selected map features in
the calibration file. Routes use display widths for cartography and inspection.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path

import fitz
import numpy as np
from pyproj import Transformer
from shapely import make_valid, normalize, set_precision
from shapely.affinity import affine_transform, scale
from shapely.geometry import LineString, Polygon, mapping
from shapely.ops import transform, unary_union

from extract_beltline import reviewed_paths
from extract_riley import path_geometry, path_parts, polygons

HERE = Path(__file__).resolve().parent
PRECISION = 1e-7


def read_config():
    return json.loads((HERE / 'rivers_district_calibration.json').read_text(encoding='utf8'))


def fit_transform(config, page):
    alignment = config['alignment'][str(page)]
    to_grid = Transformer.from_crs(4326, config['crs'], always_xy=True)

    def points(records):
        figure = np.array([[*point['figure_xy'], 1] for point in records])
        city = np.array([to_grid.transform(*point['city_lon_lat']) for point in records])
        return figure, city

    figure, city = points(alignment['fit'])
    coefficients, _, rank, _ = np.linalg.lstsq(figure, city, rcond=None)
    if rank != 3:
        raise ValueError(f'Collinear street controls on page {page}')
    figure, city = points(alignment['checks'])
    errors = np.linalg.norm(figure @ coefficients - city, axis=1)
    if math.ceil(max(errors)) != alignment['maximum_check_metres']:
        raise ValueError(f'Street check changed on page {page}: {max(errors):.2f} m')
    a, b, xoff = coefficients[:, 0]
    d, e, yoff = coefficients[:, 1]
    return (a, b, d, e, xoff, yoff), errors


def vector_ink(drawing, figure_scale):
    return scale(path_geometry(reviewed_paths(drawing)), xfact=figure_scale, yfact=figure_scale, origin=(0, 0))


def road_mask(drawings, indices, figure_scale):
    strokes = [
        LineString(part).buffer(drawings[index]['width'] / 2, quad_segs=4)
        for index in indices
        for part in path_parts(reviewed_paths(drawings[index]))
        if len(part) > 1
    ]
    return scale(unary_union(strokes), xfact=figure_scale, yfact=figure_scale, origin=(0, 0))


def geographic(projected, to_lon_lat):
    # Snap source vertices once. Keep intersections at full precision so
    # successive subtractions cannot create overlapping edge slivers.
    snapped = set_precision(transform(to_lon_lat, projected), PRECISION)
    return set_precision(snapped, 0)


def build(pdf, config):
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != config['source_sha256']:
        raise ValueError('The PDF differs from the reviewed CMLC edition. Review the figures and alignment before extraction.')

    to_lon_lat = Transformer.from_crs(config['crs'], 4326, always_xy=True).transform
    figure_scale = config['figure_scale']
    study = config['study_area']
    reference_transform, _ = fit_transform(config, study['page'])
    reference_boundary = geographic(affine_transform(Polygon(study['ring']), reference_transform), to_lon_lat)

    with fitz.open(pdf) as document:
        for map_id, spec in config['maps'].items():
            page = spec['page']
            matrix, errors = fit_transform(config, page)
            drawings = document[page - 1].get_drawings()
            boundary = reference_boundary
            mask = Polygon()
            if 'boundary_path' in spec:
                boundary_ink = vector_ink(drawings[spec['boundary_path']], figure_scale)
                boundary = geographic(affine_transform(boundary_ink, matrix), to_lon_lat)
                park_ink = [vector_ink(drawings[index], figure_scale) for index in spec['mask_paths']]
                mask = unary_union([*park_ink, road_mask(drawings, spec['mask_strokes'], figure_scale)])

            areas = []
            for category in spec['categories']:
                fills = [Polygon(ring) for ring in category.get('polygons', [])]
                fills.extend(vector_ink(drawings[index], figure_scale) for index in category.get('paths', []))
                area = affine_transform(unary_union([make_valid(fill) for fill in fills]).difference(mask), matrix)
                lines = [affine_transform(LineString(line), matrix) for line in category.get('lines', [])]
                width = category.get('width_metres', 0)
                projected = unary_union([area, *(line.buffer(width / 2, quad_segs=3) for line in lines)])
                areas.append((category, geographic(projected, to_lon_lat)))

            # Keep foreground symbols legible without darkening their crossings.
            occupied = Polygon()
            features = []
            for category, area in reversed(areas):
                visible = area.intersection(boundary).difference(occupied)
                occupied = unary_union([occupied, visible])
                pieces = sorted(polygons(visible), key=lambda part: (-part.area, part.bounds))
                for piece in pieces:
                    if piece.area < 1e-10:
                        continue
                    features.append({
                        'type': 'Feature',
                        'id': f'rivers-district-{map_id}-{len(features) + 1}',
                        'properties': {'category': category['name'], 'color': category['color']},
                        'geometry': mapping(normalize(piece)),
                    })

            yield map_id, {
                'type': 'FeatureCollection',
                'snapshot': f'rivers-district-{map_id}-{config["source_sha256"][:12]}-v1',
                'source': config['source_url'],
                'sourcePage': page,
                'bounds': list(boundary.bounds),
                'boundary': mapping(normalize(boundary)),
                'features': features,
            }, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pdf', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    for map_id, snapshot, errors in build(args.pdf, read_config()):
        destination = args.output / f'rivers-district-{map_id}.json'
        destination.write_text(json.dumps(snapshot, separators=(',', ':')) + '\n', encoding='utf8')
        print(f'{map_id}: {len(snapshot["features"])} polygons, {len(errors)} street checks; max {max(errors):.2f} m')


if __name__ == '__main__':
    main()
