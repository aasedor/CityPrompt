"""Phone review boards (1080 x 1920) for one Mile End triplex candidate directory. Needs Pillow.

    python3 tools/catalogue_mile_end_triplex_pilot/boards.py <candidate directory>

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
    views = ('facade_close', 'mural_close', 'loggia_close', 'corner_close', 'entrance_contact', 'cafe_contact', 'roof_contact', 'rear_side')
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
                      'Check: buff brick corner block, three storeys; recessed balconies in the\nwest bay; tall tile mural of a robed figure; corner loggia round a glazed\n'
                      'room on both upper floors; cafe glazing round the corner; string courses;\ntiled ledge and set-back parapet. Fitted camera, 12 px RMS. People and\nplanting are not in the model.')
    shared.comparison(directory, report, 'phone-oblique.png', 'Oblique view', source['oblique'], 'match_oblique',
                      'Check: tiled ledge in front of the set-back parapet on the front and side,\nstair house and units on the roof, loggia slabs and rails at the corner,\n'
                      'tile panels under the side windows. Fitted camera, 8 px RMS.')
    shared.comparison(directory, report, 'phone-roof.png', 'Roof plan', source['top'], 'match_top',
                      'Check: tile band round the front and both sides, parapet on the wall line\nat the back, stair house toward the back left with units beside it.\n'
                      'The reference is tilted toward the street; this is orthographic and\nscaled to the roof width, so depth and ground features do not register.')
    construction(directory, report)
    print(json.dumps({'boards': sorted(path.name for path in (directory / 'boards').iterdir())}))


if __name__ == '__main__':
    main()
