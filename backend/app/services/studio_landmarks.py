"""Architectural evidence for photo-based concepts. Never send the student brief to search."""

import re

from app.services.studio_design import ObservationTower, TowerProfile, CALGARY_TOWER_METRES as CALGARY

DIMENSIONS = frozenset({"width", "depth", "storeys"})

# Calgary Tower, https://www.calgarytower.com/architecture and /experience (SKY 360).
# City of Calgary, Historic Downtown Calgary, pp. 36-37 (four pod levels).
# The Iroquois Post, 3 July 1968, p. 4, "The Calgary Tower" dimensions in feet.
# https://archive.sdgcounties.ca/uploads/r/dundas-county-archives/9/4/6/9466d4a633d0475af888b2a06942df56fd5bbcc05713fd0a037511505a65db91/1968-07-03.pdf#page=4


def calgary_request(brief):
    # Only an unqualified request. "Hotel near Calgary Tower" or a requested
    # variation must never silently select the measured original.
    return bool(
        re.fullmatch(
            r"\s*(?:please\s+)?(?:(?:build|make|recreate|model|create|replicate)\s+)?"
            r"(?:me\s+)?(?:a\s+(?:3d\s+)?model\s+of\s+)?(?:the\s+)?(?:calgary|husky)\s+tower"
            r"(?:\s*,?\s*(?:calgary|alberta|canada|please))*[.! ]*",
            brief,
            re.I,
        )
    )


def guide(estimate, calgary):
    return (
        " Preserve all supplied site measurements. Estimate only omitted measurements in whole metres and "
        "occupied floors, using matching public evidence first, then the photograph. Check against repeated "
        "windows, entry height, perspective, footprint aspect and the ratio of height to width. "
        "Check the outline, voids, depth, supports and distinctive roof from two angles before answering. "
        "Do not flatten a visibly curved or waisted landmark into a box. For a distinctive arched entrance "
        "use portal, wing index starting at 0, bearing in degrees from front toward right. Otherwise use null. "
        + (
            "For a freestanding observation tower only, supply tower with total height including mast, "
            "deck elevation at the restaurant or lowest occupied viewing level, and BASE, NECK, POD DIAMETERS "
            "in metres, neck <= base <= pod <= min(width, depth), neck <= 0.72 pod. "
            "Use 1 to 6 pod floors, deck at least 45% of height, leave 3.2m per floor plus 2m at the top. "
            "The first volume colour supplies the concrete finish. Band is the pod skirt finish, glass the windows. "
            "For ordinary inhabited buildings always use null for tower. "
            if estimate == DIMENSIONS
            else "Return null for tower. "
        )
        + (
            f"The subject is Calgary Tower. Use published reference values {CALGARY}, four occupied pod levels, "
            "a 28 × 28 m placement envelope and the daytime finishes. Ignore nearby buildings."
            if calgary
            else ""
        )
    )


def observation(locked, spec, calgary):
    # A confirmed exact match can also use the measured profile without
    # spending another call on finish selection. Never guess other buildings.
    if spec is None and not calgary:
        raise ValueError("Missing observation tower design")
    tower = spec.tower if spec else None
    if calgary:
        # Never infer the shaft from the number of floors or vice versa.
        tower = TowerProfile(
            **CALGARY, band=tower.band if tower else "#c43628", glass=tower.glass if tower else "#354652"
        )
        locked = {**locked, "width": 28, "depth": 28, "storeys": 4}
    return ObservationTower.model_validate(
        {
            **locked,
            "tower": tower,
            "reference": "calgary-tower" if calgary else "concept",
            "colour": spec.volumes[0].colour if spec else "#bbb6ab",
            "form": "observation tower",
            "roof": "flat",
            "balconies": False,
            "use": "mixed use",
            "entry": "centre",
            "cladding": "smooth",
            "balconyStyle": "projecting",
            "eaves": "simple",
        }
    )
