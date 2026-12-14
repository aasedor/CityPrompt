"""Match the frozen release to the exact variants the picker and API serve."""

import hashlib
import json


PICKER_FIELDS = ("domain", "archetypeId", "variantId", "placementId", "revision", "method")
NATIVE_FIELDS = ("domain", "archetypeId", "variantId", "representation", "revision")
RECEIPT_SCHEMA = "cityprompt.classroom-preflight@2"


def binding_errors(expected, live, fields, source):
    errors = []
    for entry in expected:
        variant = entry["variantId"]
        matches = [row for row in live if row.get("variantId") == variant]
        if len(matches) != 1:
            errors.append(f"{source}: {variant} has {len(matches)} live bindings (expected one)")
            continue
        differences = [key for key in fields if matches[0].get(key) != entry[key]]
        if differences:
            errors.append(f"{source}: {variant} differs from its frozen {', '.join(differences)}")
    return errors


def picker_binding_errors(roster, bindings):
    return binding_errors(roster["entries"], bindings, PICKER_FIELDS, "Production picker")


def api_native_evidence(roster, allowlist, recipes):
    """The backend serves native recipes only when the variant and revision match its allowlist."""
    expected = [row for row in roster["entries"] if row["representation"] == "native-modules"]
    errors = binding_errors(expected, allowlist, NATIVE_FIELDS, "API native street roster")
    selected = {row["variantId"] for row in expected}
    rows = sorted((row for row in recipes if row["id"] in selected), key=lambda row: row["id"])
    identities = [
        {"variantId": row["id"], "archetypeId": row["sourceArchetypeId"], "revision": row["sourceRecipeSha256"]}
        for row in rows
    ]
    errors.extend(binding_errors(expected, identities, ("archetypeId", "revision"), "API native street recipe"))
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    return errors, digest
