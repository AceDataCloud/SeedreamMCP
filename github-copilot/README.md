# Seedream

![Seedream](assets/icon.png)

Generate or edit Seedream images and check existing image outputs for visual regression fixtures. [简体中文](README.zh-CN.md)

## Install

```sh
copilot plugin marketplace add AceDataCloud/MCPs
copilot plugin install seedream@acedatacloud
```

Install Python 3.10+ and [uv](https://docs.astral.sh/uv/). Set your application key as `ACEDATACLOUD_SEEDREAM_API_TOKEN` in the shell that starts Copilot. The plugin runs the published `mcp-seedream-pro==2026.12.7.0` MCP with a service-specific tool list. The metadata tool `seedream_list_sizes` displays options. Requested processing sends the selected input to Ace Data Cloud and may spend credits. [Application keys](https://platform.acedata.cloud/console/applications) · [Pricing](https://platform.acedata.cloud/models) · [Privacy](https://platform.acedata.cloud/privacy)

## Use in Copilot

Check model sizes before generating or editing. For a visual fixture, compare the completed image count and dimensions with the test expectation. Prefer checking an existing task or saved response when reviewing a fixture. [Skill and tools](skills/seedream-fixture-review/SKILL.md)

## Test a local fixture

The included tile is a synthetic 64×48 PNG. Change the required width to 65 to reproduce a failing layout fixture. Use the checker on downloaded assets before committing generated visuals. The [runnable check and requirements](skills/seedream-fixture-review/SKILL.md#local-regression-check) work without an API key.

## Existing installations

Run `copilot plugin uninstall seedream-by-ace-data-cloud@ace-data-cloud` before installing this version. The service-specific environment key remains the same. Check `copilot mcp list` for one `ace-seedream` connection.
The old fixture plugin exposed lookup and metadata only. The new package also exposes the generation tools listed in the skill.

Maintained by Ace Data Cloud. [Releases](https://github.com/AceDataCloud/SeedreamMCP/releases) · [Support](mailto:support@acedata.cloud)
