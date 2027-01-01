import {
  createToolHandler,
  defineToolSet,
  type InputSchemaMetaType,
  type OutputSchemaMetaType,
  type SecretSchemaMetaType
} from '@fastgpt-plugin/sdk-factory';
import z from 'zod';

import {
  submitDecomposition, submitEdit, submitGeneration, retrieveTask, retrieveTasks, seedreamModels, splitModels
} from './src/client.ts';

const secretSchema = z.object({
  apiKey: z.string().min(1).meta({
    title: 'Ace Data Cloud API key',
    description: 'Create an application API key at platform.acedata.cloud. Do not include Bearer.',
    isSecret: true
  } satisfies SecretSchemaMetaType)
});

const outputSchema = z.object({
  taskId: z.string().meta({ title: 'Task ID' } satisfies OutputSchemaMetaType),
  traceId: z.string().meta({ title: 'Trace ID' } satisfies OutputSchemaMetaType),
  status: z.enum(['pending', 'succeeded', 'failed']).meta({ title: 'Task status' } satisfies OutputSchemaMetaType),
  success: z.boolean().meta({ title: 'Succeeded' } satisfies OutputSchemaMetaType),
  mediaUrls: z.array(z.string()).meta({ title: 'Media URLs' } satisfies OutputSchemaMetaType),
  costCredits: z.number().nullable().meta({ title: 'Reported Credits' } satisfies OutputSchemaMetaType),
  errorCode: z.literal('missing_image').optional().meta({ title: 'Result error' } satisfies OutputSchemaMetaType),
  base64Images: z.array(z.string()).optional().meta({ title: 'Base64 images' } satisfies OutputSchemaMetaType),
  layers: z.array(z.object({
    zIndex: z.number().int().nonnegative(),
    imageUrl: z.string().optional(),
    base64Image: z.string().optional(),
    name: z.string().optional(),
    description: z.string().optional(),
    boundingBox: z.object({
      absolute: z.array(z.number().int()).length(4).optional(),
      normalized: z.array(z.number().int()).length(4).optional(),
    }).optional(),
    recognizedText: z.string().optional(),
  })).optional().meta({ title: 'Image layers' } satisfies OutputSchemaMetaType)
});

const imageModel = z.string().trim().min(1).max(256).default(seedreamModels.lite).meta({
  title: 'Model',
  description: 'Published models: ' + Object.values(seedreamModels).join(', '),
} satisfies InputSchemaMetaType);

const generateInput = z.object({
  prompt: z.string().trim().min(1).max(10000).meta({ title: 'Prompt', isToolParam: true } satisfies InputSchemaMetaType),
  model: imageModel,
  size: z.string().trim().min(1).max(256).default('2K').meta({ title: 'Size' } satisfies InputSchemaMetaType),
  watermark: z.boolean().default(false).meta({ title: 'Watermark' } satisfies InputSchemaMetaType),
});

const generateHandler = createToolHandler({
  inputSchema: generateInput,
  outputSchema,
  secretSchema,
  // FastGPT may invoke handlers without applying the declared schema defaults.
  handler: async (input, ctx) => submitGeneration(generateInput.parse(input), ctx.secrets?.apiKey ?? '')
});

const editInput = z.object({
  prompt: z.string().trim().min(1).max(10000).meta({ title: 'Edit prompt', isToolParam: true } satisfies InputSchemaMetaType),
  imageUrl: z.string().url().startsWith('https://').meta({ format: 'uri' }).meta({ title: 'Reference image URL' } satisfies InputSchemaMetaType),
  model: imageModel,
  size: z.string().trim().min(1).max(256).default('2K').meta({ title: 'Size' } satisfies InputSchemaMetaType),
  watermark: z.boolean().default(false).meta({ title: 'Watermark' } satisfies InputSchemaMetaType),
});

const editHandler = createToolHandler({
  inputSchema: editInput,
  outputSchema,
  secretSchema,
  handler: async (input, ctx) => submitEdit(editInput.parse(input), ctx.secrets?.apiKey ?? '')
});

const decomposeInput = z.object({
  imageUrl: z.string().url().startsWith('https://').meta({
    title: 'Reference PNG or JPEG URL', format: 'uri', isToolParam: true,
  } satisfies InputSchemaMetaType),
  model: z.enum(splitModels).default(seedreamModels.pro).meta({ title: 'Layer model' } satisfies InputSchemaMetaType),
  size: z.enum(['auto', '1K', '1.5K', '2K']).default('auto').meta({ title: 'Size' } satisfies InputSchemaMetaType),
  watermark: z.boolean().default(false).meta({ title: 'Watermark' } satisfies InputSchemaMetaType),
  prompt: z.string().trim().max(10000).optional().meta({
    title: 'Optional elements', description: 'Describe which elements to split, or leave blank for automatic decomposition.',
    isToolParam: true,
  } satisfies InputSchemaMetaType),
  maxImages: z.number().int().min(2).max(100).optional().meta({
    title: 'Maximum images', description: 'Seedream 5.5. The count includes the base image.',
  } satisfies InputSchemaMetaType),
  textRecognition: z.boolean().optional().meta({
    title: 'Recognize text', description: 'Seedream 5.5.',
  } satisfies InputSchemaMetaType),
});
const decomposeHandler = createToolHandler({
  inputSchema: decomposeInput,
  outputSchema,
  secretSchema,
  handler: async (input, ctx) => submitDecomposition(decomposeInput.parse(input), ctx.secrets?.apiKey ?? '')
});

const retrieveInput = z.object({
  taskId: z.string().trim().min(1).meta({
    title: 'Task ID',
    description: 'Bind to Generate → Task ID. Querying this ID does not generate again.',
    isToolParam: true
  } satisfies InputSchemaMetaType)
});

const retrieveHandler = createToolHandler({
  inputSchema: retrieveInput,
  outputSchema,
  secretSchema,
  handler: async (input, ctx) => retrieveTask(retrieveInput.parse(input).taskId, ctx.secrets?.apiKey ?? '')
});

const batchOutputSchema = z.object({
  status: z.enum(['pending', 'succeeded', 'failed']).meta({ title: 'Batch status' } satisfies OutputSchemaMetaType),
  success: z.boolean().meta({ title: 'All succeeded' } satisfies OutputSchemaMetaType),
  taskIds: z.array(z.string()).meta({ title: 'Requested task IDs' } satisfies OutputSchemaMetaType),
  mediaUrls: z.array(z.string()).meta({ title: 'Completed media URLs' } satisfies OutputSchemaMetaType),
  items: z.array(outputSchema).meta({ title: 'Tasks' } satisfies OutputSchemaMetaType)
});

const batchInput = z.object({
  taskIds: z.array(z.string().trim().min(1)).min(1).max(20).meta({
    title: 'Task IDs',
    description: 'Existing task IDs only. Batch retrieval never submits a new generation.'
  } satisfies InputSchemaMetaType)
});

const batchHandler = createToolHandler({
  inputSchema: batchInput,
  outputSchema: batchOutputSchema,
  secretSchema,
  handler: async (input, ctx) => retrieveTasks(batchInput.parse(input).taskIds, ctx.secrets?.apiKey ?? '')
});

export default defineToolSet({
  manifest: {
    pluginId: 'acedataSeedream',
    version: '0.2.8',
    name: { en: 'Ace Data Cloud Seedream', 'zh-CN': 'Ace Data Cloud Seedream 图像' },
    description: {
      en: 'Generate image with Seedream through Ace Data Cloud and retrieve the same task.',
      'zh-CN': '通过 Ace Data Cloud Seedream 图像生成并查询同一任务。'
    },
    versionDescription: { en: 'Illustrated installation, API key setup and first workflow in English and Chinese', 'zh-CN': '中英文图文指南：安装、配置应用密钥及运行第一个工作流' },
    author: 'Ace Data Cloud',
    repoUrl: 'https://github.com/AceDataCloud/MCPs/tree/main/seedream/fastgpt',
    tutorialUrl: 'https://github.com/AceDataCloud/MCPs/tree/main/seedream/fastgpt#quick-start',
    tags: ['multimodal'],
    permission: []
  },
  secretSchema,
  children: [
    {
      id: 'generate',
      name: { en: 'Generate image', 'zh-CN': '生成Seedream 图像' },
      description: { en: 'Submit one Seedream generation and return its task ID.', 'zh-CN': '提交一次Seedream 图像生成并返回任务 ID。' },
      toolDescription: 'Submit once. Do not call again to check a pending task.',
      handler: generateHandler
    },
    {
      id: 'editImage',
      name: { en: 'Edit image', 'zh-CN': '编辑图像' },
      description: { en: 'Edit one authorized image and return its task ID.', 'zh-CN': '编辑一张经授权的图片并返回任务 ID。' },
      toolDescription: 'Submit one edit. Use Retrieve task to check its ID without editing again.',
      handler: editHandler
    },
    {
      id: 'decomposeImage',
      name: { en: 'Decompose Seedream image', 'zh-CN': '拆分 Seedream 图层' },
      description: {
        en: 'Split one image into a base image and editable layers.',
        'zh-CN': '将一张图拆成底图和可编辑图层。'
      },
      toolDescription: 'Submit one decomposition and query the same task ID for layers, positions and recognized text.',
      handler: decomposeHandler
    },
    {
      id: 'retrieveTasks',
      name: { en: 'Retrieve tasks', 'zh-CN': '批量查询任务' },
      description: { en: 'Read existing task IDs without submitting a generation.', 'zh-CN': '只读查询已有任务 ID，不重新生成。' },
      toolDescription: 'Use only existing task IDs. Each item retains its own pending, failed, or succeeded state.',
      handler: batchHandler
    },
    {
      id: 'retrieveTask',
      name: { en: 'Retrieve task', 'zh-CN': '查询任务' },
      description: { en: 'Read the status and result of an existing Seedream task.', 'zh-CN': '读取已有Seedream 图像任务的状态和结果。' },
      toolDescription: 'Read an existing task by ID without submitting a new generation.',
      handler: retrieveHandler
    }
  ]
});
