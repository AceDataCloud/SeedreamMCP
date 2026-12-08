---
name: seedream-fixture-review
description: Generate or edit Seedream images and check existing image outputs for visual regression fixtures. Use when the user asks for a Seedream workflow.
---

# Seedream

Check model sizes before generating or editing. For a visual fixture, compare the completed image count and dimensions with the test expectation. Prefer checking an existing task or saved response when reviewing a fixture.

Start with `seedream_list_sizes` for service options. Use the actual schema of the selected tool for its inputs. Media processing uses the user's Ace account when requested. For asynchronous operations, return the original task ID, query that task for completion and use the final result link. Retain upstream failures and pending states.

For a saved receipt, run the [fixture checker](scripts/validate_media_fixture.py) from this skill directory. The [example](examples/finished.json) contains a synthetic completed record.

```sh
python3 scripts/validate_media_fixture.py seedream example-task examples/finished.json
```

## Available tools

- `seedream_list_sizes`
- `seedream_list_models`
- `seedream_generate_image`
- `seedream_edit_image`
- `seedream_get_task`
