export type ImageLayer = {
  zIndex: number;
  imageUrl?: string;
  base64Image?: string;
  name?: string;
  description?: string;
  boundingBox?: { absolute?: number[]; normalized?: number[] };
  recognizedText?: string;
};

export type TaskResult = {
  taskId: string;
  traceId: string;
  status: 'pending' | 'succeeded' | 'failed';
  success: boolean;
  mediaUrls: string[];
  costCredits: number | null;
  errorCode?: 'missing_image';
  base64Images?: string[];
  layers?: ImageLayer[];
};

export type GenerateInput = {
  prompt: string;
  model: string;
  size: string;
  watermark: boolean;
};

export type EditInput = GenerateInput & { imageUrl: string };


export const seedreamModels = {
  seedream55: 'doubao-seedream-5-5-261028',
  flash: 'doubao-seedream-5-0-flash-260915',
  pro: 'doubao-seedream-5-0-pro-260628',
  lite: 'doubao-seedream-5-0-lite-260128',
  seedream45: 'doubao-seedream-4-5-251128',
  seedream40: 'doubao-seedream-4-0-250828',
} as const;
export const splitModels = [seedreamModels.pro, seedreamModels.seedream55, seedreamModels.flash] as const;

export type DecomposeInput = {
  imageUrl: string;
  model: typeof splitModels[number];
  size: 'auto' | '1K' | '1.5K' | '2K';
  watermark: boolean;
  prompt?: string | undefined;
  maxImages?: number | undefined;
  textRecognition?: boolean | undefined;
};

const GENERATE_PATH = '/seedream/images';
const TASK_PATH = '/seedream/tasks';
const successful = new Set(['succeeded', 'success', 'complete', 'completed', 'finished']);
const failed = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled', 'rejected']);
const pending = new Set(['pending', 'queued', 'processing', 'running', 'in_progress', 'accepted', 'submitted', 'waiting']);
const imageKeys = new Set(['image_url', 'url', 'file_url', 'media_url']);

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function id(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function taskKey(value: string): string {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) ? value.toLowerCase() : value;
}

function states(data: Record<string, unknown> | null): string[] {
  return [str(data?.status).toLowerCase(), str(data?.state).toLowerCase()].filter(Boolean);
}

function imageResult(value: unknown): { urls: string[]; base64: string[]; layers: ImageLayer[] } {
  const urls = new Set<string>();
  const base64 = new Set<string>();
  const layers: ImageLayer[] = [];
  const imageUrl = (value: unknown) => /^https:\/\//.test(str(value)) ? str(value) : '';
  function addUrl(value: unknown): void {
    const url = imageUrl(value);
    if (url) urls.add(url);
  }
  function box(value: unknown): number[] | undefined {
    if (Array.isArray(value) && value.length === 4 && value.every(Number.isInteger)) return value;
    return undefined;
  }
  function visit(node: unknown): void {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const data = obj(node);
    if (!data || data.success === false || data.error || states(data).some((state) => pending.has(state) || failed.has(state))) return;
    const encoded = str(data.b64_json).trim();
    if (encoded) base64.add(encoded);
    if (typeof data.z_index === 'number' && Number.isInteger(data.z_index) && data.z_index >= 0) {
      const url = imageUrl(data.image_url) || imageUrl(data.url);
      if (url || encoded) {
        const name = str(data.name);
        const description = str(data.description);
        const rawBox = obj(data.bounding_box);
        const absolute = box(rawBox?.absolute);
        const normalized = box(rawBox?.normalized);
        const recognizedText = str(obj(data.text_recognition)?.text);
        layers.push({
          zIndex: data.z_index,
          ...(url ? { imageUrl: url } : {}),
          ...(encoded ? { base64Image: encoded } : {}),
          ...(name ? { name } : {}),
          ...(description ? { description } : {}),
          ...(absolute || normalized ? { boundingBox: {
            ...(absolute ? { absolute } : {}),
            ...(normalized ? { normalized } : {}),
          } } : {}),
          ...(recognizedText ? { recognizedText } : {}),
        });
      }
    }
    for (const [key, child] of Object.entries(data)) {
      if (imageKeys.has(key)) addUrl(child);
      else if (key === 'media_urls' && Array.isArray(child)) child.forEach(addUrl);
      else if (['data', 'content', 'result', 'output', 'images', 'items', 'task'].includes(key)) visit(child);
    }
  }
  visit(value);
  return { urls: [...urls], base64: [...base64], layers: layers.sort((a, b) => a.zIndex - b.zIndex) };
}

export function normalizeTask(body: unknown, options: { lookup?: boolean; taskId?: string } = {}): TaskResult {
  const data = obj(body);
  if (!data) throw new Error('Ace Data Cloud returned an invalid task response.');
  if (options.lookup && Object.keys(data).length === 0) {
    throw new Error('Task not found. Check the original task ID and its retention window.');
  }

  let responseValue: unknown = data.response;
  if (typeof responseValue === 'string') {
    try { responseValue = JSON.parse(responseValue); } catch { responseValue = null; }
  }
  const response = obj(responseValue);
  const task = obj(data.task);
  const ids = [data.task_id, data.id, task?.id, response?.task_id].map(id).filter(Boolean);
  const taskId = options.taskId || ids[0] || '';
  if ((options.lookup && !ids.length) || ids.some((value) => taskKey(value) !== taskKey(taskId))) {
    throw new Error('The response did not match the requested original task.');
  }
  const traces = [data.trace_id, response?.trace_id, task?.trace_id].map(str).filter(Boolean);
  const traceId = traces[0] || '';
  if (traces.some((trace) => trace !== traceId)) {
    throw new Error('The response did not match the original task trace.');
  }

  const payload = response ?? ('response' in data ? null : data);
  const { urls, base64, layers } = imageResult(payload);
  const hasImage = urls.length > 0 || base64.length > 0;
  const outerStates = [...states(data), ...states(task)];
  const allStates = [...outerStates, ...states(response)];
  const outerPending = outerStates.some((state) => pending.has(state));
  const hasFailure = allStates.some((state) => failed.has(state)) ||
    data.success === false || response?.success === false || Boolean(data.error) || Boolean(response?.error);
  const hasFinish = data.finished_at != null && data.finished_at !== '';
  const lookup = options.lookup || 'created_at' in data || 'response' in data;
  const terminal = hasFinish || outerStates.some((state) => successful.has(state)) ||
    (!lookup && data.success === true && hasImage);
  const waiting = ('finished_at' in data && !hasFinish) || allStates.some((state) => pending.has(state)) || !terminal;
  const status: TaskResult['status'] = outerPending ? 'pending' : hasFailure ? 'failed' :
    waiting ? 'pending' : hasImage ? 'succeeded' : 'failed';
  const cost = obj(response?.cost) ?? obj(data.cost);
  const amount = cost?.amount;
  return {
    taskId, traceId, status, success: status === 'succeeded',
    mediaUrls: status === 'succeeded' ? urls : [],
    costCredits: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
    ...(status === 'succeeded' && base64.length ? { base64Images: base64 } : {}),
    ...(status === 'succeeded' && layers.length ? { layers } : {}),
    ...(status === 'failed' && !hasFailure ? { errorCode: 'missing_image' as const } : {}),
  };
}

async function post(path: string, apiKey: string, payload: Record<string, unknown>, extraHeaders: Record<string, string> = {}): Promise<unknown> {
  const key = apiKey.trim();
  if (!key || /^Bearer\s/i.test(key)) throw new Error('Enter the Ace Data Cloud API key without the Bearer prefix.');
  let response: Response;
  try {
    response = await fetch('https://api.acedata.cloud' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(60000)
    });
  } catch {
    throw new Error('Connection failed. Check the original request history before submitting again.');
  }
  if (!response.ok) throw new Error('Ace Data Cloud HTTP ' + response.status + '. Check key, service access, balance, and request history.');
  try { return await response.json(); }
  catch { throw new Error('Ace Data Cloud returned invalid JSON. Check request history.'); }
}

export async function submitGeneration(input: GenerateInput, apiKey: string): Promise<TaskResult> {
  const payload: Record<string, unknown> = {
    prompt: input.prompt,
    model: input.model,
    size: input.size,
    watermark: input.watermark,
    async: true,
    response_format: 'url',
  };
  const body = await post(GENERATE_PATH, apiKey, payload);
  const result = normalizeTask(body);
  if (result.status === 'pending' && !result.taskId) throw new Error('Generation was accepted without a task ID. Check request history before retrying.');
  return result;
}

export async function submitEdit(input: EditInput, apiKey: string): Promise<TaskResult> {
  const payload: Record<string, unknown> = { prompt: input.prompt, model: input.model, size: input.size, watermark: input.watermark, image: input.imageUrl, async: true, response_format: 'url' };
  const body = await post(GENERATE_PATH, apiKey, payload);
  const result = normalizeTask(body);
  if (result.status === 'pending' && !result.taskId) throw new Error('Edit was accepted without a task ID. Check request history before retrying.');
  return result;
}


export async function submitDecomposition(input: DecomposeInput, apiKey: string): Promise<TaskResult> {
  const hasOptions = input.maxImages !== undefined || input.textRecognition !== undefined;
  if (hasOptions && input.model !== seedreamModels.seedream55) {
    throw new Error('Layer count and text recognition require Seedream 5.5.');
  }
  const body = await post(GENERATE_PATH, apiKey, {
    image: input.imageUrl,
    model: input.model,
    size: input.size,
    watermark: input.watermark,
    ...(input.prompt ? { prompt: input.prompt } : {}),
    response_format: 'url',
    layer_decomposition: true,
    ...(hasOptions ? { layer_decomposition_options: {
      ...(input.maxImages !== undefined ? { max_images: input.maxImages } : {}),
      ...(input.textRecognition !== undefined ? { text_recognition: input.textRecognition } : {}),
    } } : {}),
    async: true,
  });
  const result = normalizeTask(body);
  if (result.status === 'pending' && !result.taskId) {
    throw new Error('Decomposition returned no task ID. Check request history before submitting again.');
  }
  return result;
}

export async function retrieveTask(taskId: string, apiKey: string): Promise<TaskResult> {
  const body = await post(TASK_PATH, apiKey, { action: 'retrieve', id: taskId });
  return normalizeTask(body, { lookup: true, taskId });
}

export async function retrieveTasks(taskIds: string[], apiKey: string): Promise<{ status: 'pending' | 'succeeded' | 'failed'; success: boolean; taskIds: string[]; mediaUrls: string[]; items: TaskResult[] }> {
  if (taskIds.length === 0 || taskIds.length > 20 || taskIds.some((taskId) => !taskId.trim())) {
    throw new Error('Provide 1 to 20 existing task IDs.');
  }
  const requested = new Set(taskIds.map(taskKey));
  if (requested.size !== taskIds.length) throw new Error('Task IDs must be unique.');
  const body = await post(TASK_PATH, apiKey, { action: 'retrieve_batch', ids: taskIds });
  const envelope = obj(body);
  const rawItems = Array.isArray(body)
    ? body
    : Array.isArray(envelope?.items) ? envelope.items
    : Array.isArray(envelope?.tasks) ? envelope.tasks
    : Array.isArray(envelope?.data) ? envelope.data
    : null;
  if (!rawItems) throw new Error('The response did not contain a task list.');
  const ids = new Set<string>();
  const items = rawItems.filter((item) => item !== null).map((item) => {
    const task = normalizeTask(item, { lookup: true });
    const key = taskKey(task.taskId);
    if (!requested.has(key) || ids.has(key)) {
      throw new Error('The response did not match the requested original tasks.');
    }
    ids.add(key);
    return task;
  });
  const status = items.length !== taskIds.length || items.some((item) => item.status === 'pending')
    ? 'pending'
    : items.some((item) => item.status === 'failed') ? 'failed' : 'succeeded';
  return {
    status,
    success: status === 'succeeded',
    taskIds,
    mediaUrls: status === 'succeeded' ? [...new Set(items.flatMap((item) => item.mediaUrls))] : [],
    items
  };
}
