"""Phone review boards (1080 x 1920) for one brick main street candidate directory. Needs Pillow.

    python3 tools/catalogue_brick_main_street_pilot/boards.py <candidate directory>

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
    views = ('facade_close', 'shopfront_close', 'window_close', 'entrance_contact', 'cornice_close', 'lane_close', 'roof_contact', 'rear_side')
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
                      'Check: red brick banded in cream; green shopfront of two shops with\nlacework arches; six arched windows (pair, single, single, pair);\n'
                      'frieze, cornice, parapet with sunk panels and three pedestals; plain\nlane wall in front. Fitted camera, lit from the front right like the\n'
                      'reference. Trees, street and neighbours are not modelled.')
    shared.comparison(directory, report, 'phone-oblique.png', 'Oblique view', source['oblique'], 'match_oblique',
                      'Check: hipped iron roof in an L along the street and the lane, steeper\non the outside, round a gravel deck; chimney on the lane wall; three\n'
                      'arched and two flat lane windows from about 9.7 m back. Fitted camera,\nclose at the front, loose toward the back.')
    shared.comparison(directory, report, 'phone-roof.png', 'Roof plan', source['top'], 'match_top',
                      'Check: front range hipped at the east end, lane range hipped at the\nback, ridges nearer the street and the lane, the deck in the back-east\n'
                      'quarter. The reference is tilted toward the street; this is orthographic\nand scaled to the roof width, so depth and ground features do not register.')
    construction(directory, report)
    print(json.dumps({'boards': sorted(path.name for path in (directory / 'boards').iterdir())}))


if __name__ == '__main__':
    main()
