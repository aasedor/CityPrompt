"""Phone review boards (1080 x 1920) for one Vancouver Special candidate directory. Needs Pillow.

    python3 tools/catalogue_vancouver_special_pilot/boards.py <candidate directory>

Three boards set each locked reference over the model seen from a fitted camera; the
fourth collects the close views. Existing boards are never overwritten.
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('clay_review_boards', ROOT / 'tools' / 'catalogue_plus15_concrete_pilot' / 'boards.py')
shared = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shared)


def construction(directory, report):
    board, draw = shared.sheet('Construction and contact views', report)
    views = ('facade_close', 'architecture_close', 'entrance_contact', 'side_entrance', 'roof_contact', 'soffit_contact', 'balcony_contact', 'rear_side')
    for k, view in enumerate(views):
        x, y = 36 + (k % 2) * 510, 150 + (k // 2) * 430
        board.paste(shared.fitted(directory / 'renders' / f'{view}.png', 498, 374), (x, y + 34))
        draw.text((x, y), view, fill=shared.INK, font=shared.font(22))
    shared.save(board, directory / 'boards' / 'phone-construction.png')


def main():
    directory = Path(sys.argv[1])
    report = json.loads((directory / 'build-report.json').read_text(encoding='utf-8'))
    source = {lock['role']: lock for lock in report['sources']}
    shared.comparison(directory, report, 'phone-street.png', 'Street view', source['front'], 'match_front',
                      'Check: brick ground floor raised five risers, door with sidelights off\ncentre, landing and steps along the brick, stucco upper storey a little\n'
                      'forward, balcony with a picket rail, very shallow gable with outlookers,\nside door with steps. Fitted camera, 9 px RMS. People and planting are\nnot in the model.')
    shared.comparison(directory, report, 'phone-oblique.png', 'Oblique view', source['oblique'], 'match_oblique',
                      'Check: balcony from the middle to the east corner, about 1 m deep;\nfront stair east along the brick; walk to the street; shallow gable with\n'
                      'wide side eaves; side walk and side door steps. Fitted camera, 15 px RMS.')
    shared.comparison(directory, report, 'phone-roof.png', 'Roof plan', source['top'], 'match_top',
                      'Check: one shallow gable with the ridge front to back over the middle,\nwide eaves, the balcony and stair in front of the front rake.\n'
                      'The reference is tilted toward the street; this is orthographic and\nscaled to the roof width, so depth and ground features do not register.')
    construction(directory, report)
    print(json.dumps({'boards': sorted(path.name for path in (directory / 'boards').iterdir())}))


if __name__ == '__main__':
    main()
