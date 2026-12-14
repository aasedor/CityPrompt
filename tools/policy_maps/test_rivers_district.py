import json

import pytest
from shapely.geometry import shape
from shapely.ops import unary_union

from extract_rivers_district import HERE, fit_transform, read_config


CONFIG = read_config()
DATA = HERE.parent.parent / 'frontend' / 'src' / 'features' / 'policyPlans' / 'data'


@pytest.mark.parametrize('map_id', CONFIG['maps'])
def test_rivers_snapshot_stays_in_its_reviewed_study_area(map_id):
    spec = CONFIG['maps'][map_id]
    data = json.loads((DATA / f'rivers-district-{map_id}.json').read_text(encoding='utf8'))
    boundary = shape(data['boundary'])
    assert boundary.is_valid and boundary.geom_type == 'Polygon'
    assert list(boundary.bounds) == data['bounds']
    west, south, east, north = boundary.bounds
    assert -114.063 < west < -114.060
    assert -114.044 < east < -114.042
    assert 51.028 < south < 51.031
    assert 51.043 < north < 51.045

    expected = {category['name']: category['color'] for category in spec['categories']}
    seen = {feature['properties']['category']: feature['properties']['color'] for feature in data['features']}
    assert expected == seen
    assert len({feature['id'] for feature in data['features']}) == len(data['features'])
    shapes = [shape(feature['geometry']) for feature in data['features']]
    assert all(geometry.is_valid and geometry.geom_type == 'Polygon' and boundary.buffer(1e-7).covers(geometry)
               for geometry in shapes)
    assert sum(geometry.area for geometry in shapes) - unary_union(shapes).area < 1e-10

    assert data['source'] == CONFIG['source_url']
    assert data['sourcePage'] == spec['page']
    assert data['snapshot'] == f'rivers-district-{map_id}-{CONFIG["source_sha256"][:12]}-v1'
    _, errors = fit_transform(CONFIG, spec['page'])
    assert len(errors) == 8
