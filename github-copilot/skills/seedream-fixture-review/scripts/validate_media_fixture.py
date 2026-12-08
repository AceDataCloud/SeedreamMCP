#!/usr/bin/env python3
"""Check a saved media task record without a service account or a network call."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

FIELDS = {"veo": "video_url", "seedream": "image_url", "wan": "video_url"}
FINISHED = {"completed", "succeeded", "success"}


def validate_record(service, task_id, record):
    if not task_id or not isinstance(record, dict):
        raise ValueError("The saved record does not match the original task ID.")
    direct_seedream = service == "seedream" and "response" not in record and "id" not in record
    result_id = record.get("task_id") if direct_seedream else record.get("id")
    if result_id != task_id:
        raise ValueError("The saved record does not match the original task ID.")
    response = record if direct_seedream else record.get("response")
    if not isinstance(response, dict) or response.get("task_id", task_id) != task_id:
        raise ValueError("The saved response is missing or belongs to another task.")
    if response.get("success") is False:
        raise ValueError("The saved task response reports failure.")
    for envelope in (record, response):
        if any(
            state is not None and str(state).lower() not in FINISHED
            for state in (envelope.get("state"), envelope.get("status"))
        ):
            raise ValueError("The saved response has not finished successfully.")

    rows = [response] if service == "wan" else response.get("data")
    if service == "seedream" and isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list) or not rows:
        raise ValueError("The saved response has no finished media entries.")
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Invalid media entry in the saved response.")
        state = row.get("state", row.get("status"))
        if state is not None and str(state).lower() not in FINISHED:
            raise ValueError("The saved response includes unfinished or failed media.")
        if state is None and response.get("success") is not True:
            raise ValueError("A successful result state is required.")
        value = row.get(FIELDS[service])
        uri = urlsplit(value) if isinstance(value, str) else None
        if not uri or uri.scheme != "https" or not uri.hostname or uri.username or uri.password:
            raise ValueError("Each finished media entry must have a valid HTTPS link.")
    return {"service": service, "status": "ready", "media_count": len(rows)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("service", choices=tuple(FIELDS))
    parser.add_argument("original_task_id")
    parser.add_argument("fixture", type=Path)
    args = parser.parse_args()
    try:
        record = json.loads(args.fixture.read_text())
        print(json.dumps(validate_record(args.service, args.original_task_id, record)))
    except (OSError, ValueError) as error:
        parser.exit(1, f"Fixture check failed: {error}\n")


if __name__ == "__main__":
    main()
