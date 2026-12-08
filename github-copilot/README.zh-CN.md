# Seedream

![Seedream](assets/icon.png)

生成或编辑 Seedream 图片，核对视觉回归样例的尺寸和数量。 工作流内附可离线运行的原任务回执检查器。 [English](README.md)

```sh
copilot plugin marketplace add AceDataCloud/MCPs
copilot plugin install seedream@acedatacloud
```

安装 Python 3.10+ 和 [uv](https://docs.astral.sh/uv/)，在启动 Copilot 的环境中设置应用密钥 `ACEDATACLOUD_SEEDREAM_API_TOKEN`。用 `seedream_list_sizes` 查看可用操作。请求处理媒体时，所选输入会发到 Ace Data Cloud，可能消耗 Credits。[应用密钥](https://platform.acedata.cloud/console/applications) · [工具和工作流](skills/seedream-fixture-review/SKILL.md) · [正式发行](https://github.com/AceDataCloud/SeedreamMCP/releases)

用 Pillow 在本地解码图片并核对数量和尺寸。自带 PNG 是 64×48；把预期宽度改为 65 可复现失败。 [离线检查与样例](skills/seedream-fixture-review/SKILL.md#local-regression-check)

旧合集用户先用 `copilot plugin uninstall seedream-by-ace-data-cloud@ace-data-cloud` 移除旧包，再安装短 ID。原应用密钥可继续使用。
新包保留素材回执检查，并增加工作流中列出的生成工具。
