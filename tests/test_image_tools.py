"""Contract tests for Seedream image tools."""

import tools.image_tools  # noqa: F401
from core.server import mcp


def test_image_tool_size_schemas_describe_model_specific_sizes() -> None:
    """Generate and edit tools accept presets plus explicit pixel dimensions."""
    for tool_name in ("seedream_generate_image", "seedream_edit_image"):
        tool = mcp._tool_manager._tools[tool_name]
        size_schema = tool.parameters["properties"]["size"]
        description = size_schema["description"]

        assert "1.5K" in description
        assert "2K/3K/4K" in description
        assert "dimensions" in description
        assert "adaptive" not in description.lower()


def test_image_tool_schemas_explain_reference_cost_and_output_estimates() -> None:
    edit = mcp._tool_manager._tools["seedream_edit_image"].parameters["properties"]
    assert "0.035 Credits" in edit["image"]["description"]
    assert "once per request" in edit["image"]["description"]
    assert "5.5 charges 0.087 Credits per input reference" in edit["image"]["description"]
    assert "not per output" in edit["image"]["description"]
    assert "5.0 Flash input references are free" in edit["image"]["description"]
    for name in ("seedream_generate_image", "seedream_edit_image"):
        options = mcp._tool_manager._tools[name].parameters["properties"][
            "sequential_image_generation_options"
        ]
        assert "cannot exceed 15" in options["description"]
        assert "actual successful outputs" in options["description"]


async def test_model_reference_describes_current_billing() -> None:
    from tools.info_tools import seedream_list_models

    result = await seedream_list_models()
    billing = result.split("## Billing and estimates\n", 1)[1]

    assert "5.5 costs 0.226 Credits per successful output at or below 2,610,000 pixels" in billing
    assert "0.400 Credits above that threshold within supported sizes" in billing
    assert "Each input reference costs 0.087 Credits once per request, not per output" in billing
    assert (
        "5.0 Flash costs 0.209 Credits per successful output; input references are free" in billing
    )
    assert "5.5 and 5.0 Flash decomposition is billed for actual successful outputs" in billing
    assert "including the base image" in billing
    assert "5.0 Pro ordinary output costs 0.53 Credits" in billing
    assert "1.06 Credits above that threshold within supported sizes" in billing
    assert "layers cost 0.265 / 0.53 Credits at the corresponding pixel tier" in billing
    assert "each additional reference costs 0.035 Credits once per request" in billing
    assert "https://platform.acedata.cloud/services/seedream?tab=pricing" in billing
    for retired_price in (
        "0.34 Credits",
        "0.59 Credits",
        "0.13 Credits",
        "0.31 Credits",
        "0.51 / 1.02 Credits",
        "0.03 Credits",
    ):
        assert retired_price not in billing


def test_decomposition_tool_exposes_pro_contract() -> None:
    tool = mcp._tool_manager._tools["seedream_decompose_image"]
    properties = tool.parameters["properties"]

    assert properties["image"]["type"] == "string"
    assert properties["size"]["default"] == "auto"
    assert properties["output_format"]["default"] == "jpeg"
    assert "stream" not in properties


def test_async_image_tools_do_not_advertise_stream() -> None:
    for tool_name in ("seedream_generate_image", "seedream_edit_image", "seedream_decompose_image"):
        assert "stream" not in mcp._tool_manager._tools[tool_name].parameters["properties"]


async def test_decomposition_tool_builds_official_payload(monkeypatch) -> None:
    from unittest.mock import AsyncMock

    from tools.image_tools import seedream_decompose_image

    request = AsyncMock(return_value={"task_id": "layer-task"})
    monkeypatch.setattr("tools.image_tools.client.edit_image", request)

    await seedream_decompose_image(image="https://cdn.example/poster.png")

    request.assert_awaited_once_with(
        model="doubao-seedream-5-0-pro-260628",
        image="https://cdn.example/poster.png",
        layer_decomposition=True,
        size="auto",
        output_format="jpeg",
        watermark=True,
    )


async def test_seedream_55_decomposition_forwards_ocr_and_output_limit(monkeypatch) -> None:
    from unittest.mock import AsyncMock

    from tools.image_tools import seedream_decompose_image

    request = AsyncMock(return_value={"task_id": "layer-task"})
    monkeypatch.setattr("tools.image_tools.client.edit_image", request)
    await seedream_decompose_image(
        image="https://cdn.example/poster.png",
        model="doubao-seedream-5-5-261028",
        max_images=8,
        text_recognition=True,
    )
    assert request.await_args.kwargs["layer_decomposition_options"] == {
        "max_images": 8,
        "text_recognition": True,
    }
