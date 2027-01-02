#!/usr/bin/env python3
"""Validate the shared UAE regulatory data contract without external dependencies."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "regulatory-landscape" / "data"
ALLOWED_STATUS = {"in_force", "final_not_yet_effective", "consultation", "discussion_paper"}
ALLOWED_JURISDICTIONS = {"ADGM", "DIFC", "VARA"}
ALLOWED_FACT = {"verified_fact", "analytical_interpretation", "ai_inference", "unverified"}

def load(name):
    with (BASE / name).open(encoding="utf-8") as f:
        return json.load(f)

manifest = load("manifest.v1.json")
sources_doc = load("sources.v1.json")
controls_doc = load("controls.v1.json")
errors = []

if manifest.get("schema_version") != "1.0.0":
    errors.append("Unsupported manifest schema_version")
for doc_name, doc in (("sources", sources_doc), ("controls", controls_doc)):
    if doc.get("schema_version") != manifest.get("schema_version"):
        errors.append(f"{doc_name}: schema_version mismatch")
    if doc.get("dataset_version") != manifest.get("dataset_version"):
        errors.append(f"{doc_name}: dataset_version mismatch")
    if doc.get("last_verified") != manifest.get("last_verified"):
        errors.append(f"{doc_name}: last_verified mismatch")

source_rows = sources_doc.get("sources", [])
control_rows = controls_doc.get("controls", [])
source_ids = [x.get("source_id") for x in source_rows]
control_ids = [x.get("control_id") for x in control_rows]
if len(source_ids) != len(set(source_ids)):
    errors.append("Duplicate source_id detected")
if len(control_ids) != len(set(control_ids)):
    errors.append("Duplicate control_id detected")
source_map = {x.get("source_id"): x for x in source_rows}

for src in source_rows:
    sid = src.get("source_id", "<missing>")
    if src.get("jurisdiction") not in ALLOWED_JURISDICTIONS:
        errors.append(f"{sid}: invalid jurisdiction")
    if src.get("status") is not None and src.get("status") not in ALLOWED_STATUS:
        errors.append(f"{sid}: invalid legal status")
    if src.get("status") is None and src.get("verification_state") not in manifest.get("verification_state_labels", {}):
        errors.append(f"{sid}: missing/invalid verification_state for unconfirmed status")
    if not src.get("document_title") or not src.get("source_url") or not src.get("provision_refs"):
        errors.append(f"{sid}: missing title, source_url or provision_refs")
    if not src.get("last_verified"):
        errors.append(f"{sid}: missing last_verified")
    if src.get("status") == "consultation" and not src.get("consultation_deadline") and "closed" not in src.get("verification_note", "").lower():
        errors.append(f"{sid}: consultation requires a deadline or explicit closed-state note")

for ctl in control_rows:
    cid = ctl.get("control_id", "<missing>")
    if ctl.get("jurisdiction") not in ALLOWED_JURISDICTIONS:
        errors.append(f"{cid}: invalid jurisdiction")
    if ctl.get("status") not in ALLOWED_STATUS:
        errors.append(f"{cid}: invalid legal status")
    if ctl.get("source_id") not in source_map:
        errors.append(f"{cid}: unresolved source_id {ctl.get('source_id')}")
    else:
        src = source_map[ctl["source_id"]]
        if src.get("jurisdiction") != ctl.get("jurisdiction"):
            errors.append(f"{cid}: jurisdiction differs from source record")
        if src.get("status") not in ALLOWED_STATUS:
            provision_specific_future = (
                src.get("status") is None
                and src.get("verification_state") == "commencement_unconfirmed"
                and ctl.get("status") == "final_not_yet_effective"
                and bool(ctl.get("effective_date"))
            )
            if not provision_specific_future:
                errors.append(f"{cid}: control references a source with unconfirmed legal status")
    if not ctl.get("provision_ref") or not ctl.get("requirement"):
        errors.append(f"{cid}: missing provision_ref or requirement")
    if ctl.get("fact_classification") not in ALLOWED_FACT:
        errors.append(f"{cid}: invalid fact_classification")
    if ctl.get("human_review_required") is not True:
        errors.append(f"{cid}: human_review_required must be true")
    if ctl.get("status") == "final_not_yet_effective" and not ctl.get("effective_date"):
        errors.append(f"{cid}: final_not_yet_effective requires a confirmed effective_date")
    if not isinstance(ctl.get("keywords"), list) or not ctl.get("keywords"):
        errors.append(f"{cid}: keywords must be a non-empty list")
    if not isinstance(ctl.get("evidence_required"), list):
        errors.append(f"{cid}: evidence_required must be a list")

if set(manifest.get("jurisdiction_set", [])) != ALLOWED_JURISDICTIONS:
    errors.append("Manifest jurisdiction_set must contain ADGM, DIFC and VARA exactly")

# Flag repeated source URL + provision combinations that often indicate copy/paste duplication.
seen = set()
for src in source_rows:
    for provision in src.get("provision_refs", []):
        key = (src.get("source_url"), provision.strip().lower())
        if key in seen:
            errors.append(f"Duplicate source URL/provision pair: {key}")
        seen.add(key)

if errors:
    print("UAE regulatory data validation FAILED:")
    for error in errors:
        print(f"- {error}")
    raise SystemExit(1)

print(f"UAE regulatory data validation PASSED: {len(source_rows)} sources, {len(control_rows)} controls, {len(ALLOWED_JURISDICTIONS)} jurisdictions.")
