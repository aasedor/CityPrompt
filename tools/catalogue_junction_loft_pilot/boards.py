"""Phone review boards (1080 x 1920) for one Junction loft candidate directory. Needs Pillow.

    python3 tools/catalogue_junction_loft_pilot/boards.py <candidate directory>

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
    views = ('facade_close', 'arch_close', 'window_close', 'entrance_contact', 'corner_close', 'pergola_close', 'roof_contact', 'rear_side')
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
                      'Check: three-storey red-brick factory on a corner, six bays between\npilasters; segmental arches with glazed steel doors in two bays; big\n'
                      'steel windows of small lites with lintels and sills; corbelled frieze;\nthe pergola above the parapet. Fitted camera, 8 px RMS. The tree and\nbicycle are not in the model.')
    shared.comparison(directory, report, 'phone-oblique.png', 'Oblique view', source['oblique'], 'match_oblique',
                      'Check: rooftop addition toward the back, the pergola over its deck with\na timber guard, the grey enclosure east of them; seven bays on the\n'
                      'side street. Fitted camera, 10 px RMS.')
    shared.comparison(directory, report, 'phone-roof.png', 'Roof plan', source['top'], 'match_top',
                      'Check: the addition across most of the width toward the back, the pergola\nin front of it, the enclosure and units east of both.\n'
                      'The reference is tilted toward the street; this is orthographic and\nscaled to the roof width, so depth and ground features do not register.')
    construction(directory, report)
    print(json.dumps({'boards': sorted(path.name for path in (directory / 'boards').iterdir())}))


if __name__ == '__main__':
    main()
