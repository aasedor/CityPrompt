"""Phone review boards (1080 x 1920) for one light rail stop candidate directory. Needs Pillow.

    python3 tools/catalogue_light_rail_stop_pilot/boards.py <candidate directory>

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
    views = ('front_corner', 'canopy_under', 'machine_close', 'bench_close', 'end_screen_close', 'canopy_edge_close', 'ramp_contact', 'rear_side')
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
                      'Check: glass canopy on one line of stainless columns, ribs with warm\nstrips, two hung displays, the navy ticket machine and the timber bench\n'
                      'against the columns, the map case, patterned end screens and tactile\nstrips on both edges. Fitted camera, held level. Buildings, road,\n'
                      'rails and lettering are not modelled.')
    shared.comparison(directory, report, 'phone-oblique.png', 'Oblique view', source['oblique'], 'match_oblique',
                      'Check: the stadium-shaped canopy and its edge ring, the transverse\nribs, glass screens on the street side, the end screens, the machine\n'
                      'and bench in front of the columns. Fitted camera at the built size;\nthe oblique alone cannot fix the size (recorded conflict).')
    shared.comparison(directory, report, 'phone-roof.png', 'Roof plan', source['top'], 'match_top',
                      'Check: the stadium outline, eight transverse ribs, the crown member,\nthe platform width and tactile strips. Orthographic, scaled to the\n'
                      'canopy length; the rails and road are site, not model.')
    construction(directory, report)
    print(json.dumps({'boards': sorted(path.name for path in (directory / 'boards').iterdir())}))


if __name__ == '__main__':
    main()
