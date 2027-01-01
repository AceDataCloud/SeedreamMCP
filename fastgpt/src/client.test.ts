import { afterEach, expect, test, vi } from 'vitest';
import { normalizeTask, retrieveTask, submitEdit, submitGeneration, retrieveTasks } from './client.js';

afterEach(() => vi.unstubAllGlobals());

test('submits one generation to the fixed service endpoint', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ task_id: 'task-1', status: 'pending' }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const result = await submitGeneration({"prompt": "A single blue paper sphere on a cream background, studio product photograph, no text.", "model": "doubao-seedream-5-0-lite-260128", "size": "2K", "watermark": false}, 'test-key');
  expect(result).toMatchObject({ taskId: 'task-1', status: 'pending', success: false });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/images');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({"prompt": "A single blue paper sphere on a cream background, studio product photograph, no text.", "model": "doubao-seedream-5-0-lite-260128", "size": "2K", "watermark": false});
});

test('retrieves the same task and its terminal media URL without generating', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    id: 'task-1', finished_at: 123,
    response: { success: true, data: [{ image_url: 'https://cdn.example/result.png' }], cost: { amount: 0.099 } }
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const result = await retrieveTask('task-1', 'test-key');
  expect(result).toMatchObject({ taskId: 'task-1', status: 'succeeded', success: true, costCredits: 0.099 });
  expect(result.mediaUrls).toEqual(['https://cdn.example/result.png']);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/tasks');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'retrieve', id: 'task-1' });
});

test('unfinished task is pending even when a partial response exists', () => {
  expect(normalizeTask({ id: 'task-1', finished_at: null, response: { success: true } }).status).toBe('pending');
});

test('HTTP errors and validation never expose secrets', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'private upstream secret' } }), { status: 403 })));
  await expect(retrieveTask('task-1', 'private-key')).rejects.toThrow('HTTP 403');
  await expect(retrieveTask('task-1', 'Bearer private-key')).rejects.toThrow('without the Bearer prefix');
});

test('pending envelope remains pending even with nested success and media', () => {
  const task = normalizeTask({
    task_id: 'task-pending', status: 'processing',
    response: { success: true, data: [{ url: 'https://cdn.example/partial.png' }] }
  });
  expect(task.status).toBe('pending');
  expect(task.success).toBe(false);
  expect(task.mediaUrls).toEqual([]);
});

test('explicit nested failure takes precedence over an unfinished timestamp', () => {
  const task = normalizeTask({
    task_id: 'task-failed', finished_at: null,
    response: { status: 'failed', error: { message: 'private upstream' } }
  });
  expect(task.status).toBe('failed');
  expect(task.success).toBe(false);
  expect(task.mediaUrls).toEqual([]);
});

test('outer pending status wins over nested failure details', () => {
  const task = normalizeTask({
    task_id: 'task-pending-error', status: 'processing', finished_at: null,
    response: { success: false, error: { message: 'partial failure' } }
  });
  expect(task.status).toBe('pending');
  expect(task.success).toBe(false);
});

test('nested task state remains pending despite a partial media URL', () => {
  const task = normalizeTask({
    task: { id: 'task-nested', state: 'queued' },
    response: { data: [{ url: 'https://cdn.example/partial.png' }] }
  });
  expect(task.status).toBe('pending');
  expect(task.mediaUrls).toEqual([]);
});

test('completed task extracts media from a JSON-string response', () => {
  const task = normalizeTask({
    id: 'task-complete', finished_at: 123,
    response: JSON.stringify({ success: true, data: [{ url: 'https://cdn.example/final.png' }] })
  });
  expect(task.status).toBe('succeeded');
  expect(task.mediaUrls).toEqual(['https://cdn.example/final.png']);
});

test('edit submits once to the fixed service endpoint', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ task_id: 'edit-task', status: 'pending' }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const result = await submitEdit({ prompt: 'Make it blue', imageUrl: 'https://cdn.example/source.png', model: 'doubao-seedream-5-0-lite-260128', size: '2K', watermark: false }, 'test-key');
  expect(result).toMatchObject({ taskId: 'edit-task', status: 'pending', success: false });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/images');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ image: 'https://cdn.example/source.png', async: true, response_format: 'url' });
});

test('batch retrieval sends one read-only query and keeps per-task status', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [
    { id: 'task-1', finished_at: 123, response: { success: true, data: [{ url: 'https://cdn.example/final.png' }] } },
    { id: 'task-2', status: 'processing', finished_at: null }
  ] }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const result = await retrieveTasks(['task-1', 'task-2'], 'test-key');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('https://api.acedata.cloud/seedream/tasks');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'retrieve_batch', ids: ['task-1', 'task-2'] });
  expect(result).toMatchObject({ status: 'pending', success: false, taskIds: ['task-1', 'task-2'] });
  expect(result.items.map((item) => item.status)).toEqual(['succeeded', 'pending']);
  expect(result.mediaUrls).toEqual([]);
});

test('valid URL and Base64 layers preserve compositing and OCR fields', () => {
  const data = [
    {
      z_index:1,b64_json:'aW1hZ2U=',name:'Headline',description:'Text layer',
      bounding_box:{absolute:[8,12,80,30],normalized:[8,12,80,30]},
      text_recognition:{text:'Hello'},
    },
    {z_index:0,image_url:'https://cdn.example/base.png'},
    {z_index:2,image_url:'https://cdn.example/failed-preview.png',error:{message:'failure'}},
  ];
  const result=normalizeTask({id:'original',finished_at:2,response:{task_id:'original',success:true,data}},{lookup:true});
  expect(result).toMatchObject({status:'succeeded',mediaUrls:['https://cdn.example/base.png'],base64Images:['aW1hZ2U='],
    layers:[
      {zIndex:0,imageUrl:'https://cdn.example/base.png'},
      {zIndex:1,base64Image:'aW1hZ2U=',name:'Headline',description:'Text layer',
        boundingBox:{absolute:[8,12,80,30],normalized:[8,12,80,30]},recognizedText:'Hello'},
    ]});
  expect(result.layers?.map((layer)=>layer.zIndex)).toEqual([0,1]);
});

test('finished Base64-only task is usable but empty or unfinished content is not delivered', () => {
  const row=(data:unknown,finished_at:number|null) => ({id:'original',finished_at,response:{task_id:'original',success:true,data}});
  expect(normalizeTask(row([{b64_json:'aW1hZ2U='}],2),{lookup:true})).toMatchObject({
    status:'succeeded',mediaUrls:[],base64Images:['aW1hZ2U='],
  });
  expect(normalizeTask(row([{b64_json:''}],2),{lookup:true})).toMatchObject({status:'failed',errorCode:'missing_image'});
  const pending=normalizeTask(row([{b64_json:'aW1hZ2U='}],null),{lookup:true});
  expect(pending).toMatchObject({status:'pending',mediaUrls:[]});
  expect(pending.base64Images).toBeUndefined();
});

test('lookup rejects foreign IDs and traces, and withholds previews without a finish', async () => {
  const fetch=vi.fn()
    .mockResolvedValueOnce(Response.json({id:'different',finished_at:2}))
    .mockResolvedValueOnce(Response.json({id:'original',trace_id:'a',finished_at:2,response:{trace_id:'b'}}))
    .mockResolvedValueOnce(Response.json({id:'original',created_at:1,response:{
      task_id:'original',success:true,data:[{image_url:'https://cdn.example/preview.png'}]
    }}));
  vi.stubGlobal('fetch',fetch);
  await expect(retrieveTask('original','fixture-key')).rejects.toThrow('original task');
  await expect(retrieveTask('original','fixture-key')).rejects.toThrow('original task trace');
  expect(await retrieveTask('original','fixture-key')).toMatchObject({status:'pending',mediaUrls:[]});
});
