#!/usr/bin/env node
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./env.mjs";

const { uploadFile, refreshConfig: refreshUploadConfig } = await import("./file_upload.mjs");

// 轮询间隔与单个任务的等待上限，单位为毫秒。超过上限后仍可用原任务编号查询。
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 600_000;
const DEFAULT_USER_AGENT =
  process.env.SURGEPIX_USER_AGENT ??
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let config = { baseUrl: "", folder: "files", apiKey: "" };

/** 每次生成或恢复任务前读取接口地址和凭据，上传模块单独刷新配置。 */
function initConfig() {
  config = loadConfig();
}

/** 为任务提交和查询构建通用请求头，只有发送 JSON 时才补充内容类型。 */
function buildHeaders() {
  const headers = {
    "User-Agent": DEFAULT_USER_AGENT,
    Accept: "application/json",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (config.apiKey) {
    headers.Authorization = config.apiKey;
  }
  return headers;
}

/** 检查 HTTP 状态和业务返回码，成功时只返回任务数据。timeout 限制单次请求的等待时间。 */
async function apiRequest(method, urlPath, { body, timeout = 120_000 } = {}) {
  const url = `${config.baseUrl}${urlPath}`;
  const headers = { ...buildHeaders() };
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  const resp = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`HTTP ${resp.status} ${urlPath}: ${text}`);
  }
  const payload = await resp.json();
  if (payload.code !== 0) {
    throw new Error(`API error ${urlPath}: ${JSON.stringify(payload)}`);
  }
  return payload.data;
}

/** 远程地址直接使用，本地图片在提交前上传一次，整批任务复用返回的 URL。 */
async function resolveReference(ref) {
  if (ref.startsWith("http://") || ref.startsWith("https://")) {
    return ref;
  }
  const resolved = path.resolve(ref);
  if (!existsSync(resolved)) {
    throw new Error(`参考图文件不存在: ${resolved}`);
  }
  refreshUploadConfig();
  console.error(`[upload] uploading reference ${resolved}`);
  const result = await uploadFile(resolved);
  if (!result.url) {
    throw new Error(`上传成功但未返回 url: ${JSON.stringify(result)}`);
  }
  return result.url;
}

// 续查只接受后端返回的单个任务编号，多项按输入顺序合并查询。
const TASK_ID_PATTERN = /^task_[a-f0-9]{12}$/;
const usage = "node scripts/image_expander.mjs --reference path-or-url [--prompt text] [--session-id ID] [--nowait] | --task-id ID ...";

// 每个源图单独提交。保留原始描述中的尺寸、比例和方向，只拆分明确要求的成品数。
function outputs(text = "") {
  const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const counts = new Set();
  const prompt = text
    .replace(/(生成|输出|制作|扩出|给我|需要|要|做|出|^)\s*(\d+|[一二两三四五六七八九十])\s*(张|个版本|份|版)/g, (_, verb, n, unit) => {
      counts.add(Number.isNaN(+n) ? "零一二三四五六七八九十".indexOf(n.replace("两","二")) : +n);
      return verb + "一" + unit;
    })
    .replace(/\b(generate|create|make|return|deliver|produce|give me|output|render|^)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:different |separate )?(versions?|images?|outputs?|variations?|photos?|pictures?)\b/gi, (_, verb, n, unit) => {
      counts.add(Number.isNaN(+n) ? words.indexOf(n.toLowerCase()) : +n);
      return verb + " one " + unit.replace(/s$/i, "");
    });
  const [count = 1] = counts;
  if (counts.size > 1 || !Number.isSafeInteger(count) || count < 1 || count > 9) {
    throw new Error("Specify one output quantity between 1 and 9 in the prompt.");
  }
  return { prompt: prompt.trim(), count };
}

/** 校验提交和续查两种互斥模式。扩图从描述拆出成品数量，方向和画幅保留在 prompt 中。 */
export function parseArgs(args) {
  const options = { nowait: false, taskIds: [] };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key !== "--task-id" && seen.has(key)) throw new Error("Duplicate " + key);
    seen.add(key);
    if (key === "--nowait" && (!args[i + 1] || args[i + 1].startsWith("--"))) {
      options.nowait = true;
      continue;
    }
    const value = args[++i]?.trim();
    if (!value || value.startsWith("--")) throw new Error("Missing value for " + key);
    switch (key) {
      case "--prompt": options.prompt = value; break;
      case "--reference":
        if (!/^https?:\/\/[^\s/]+\/[^\s]+$/.test(value) && (!/\.(png|jpe?g|webp)$/i.test(value) || !existsSync(value))) {
          throw new Error("Provide a local PNG, JPEG, WebP or HTTP(S) image URL.");
        }
        if (/\.(gif|mp4|webm|mov)(?:[?#]|$)/i.test(value)) throw new Error("Use a static source image.");
        options.reference = value;
        break;
      case "--session-id":
        if (!/^[1-9]\d*$/.test(value)) throw new Error("Invalid session ID");
        options.sessionId = value;
        break;
      case "--nowait":
        if (!["true", "false"].includes(value)) throw new Error("Use --nowait true or false");
        options.nowait = value === "true";
        break;
      case "--task-id":
        if (!TASK_ID_PATTERN.test(value) || options.taskIds.includes(value)) throw new Error("Invalid or duplicate task ID");
        options.taskIds.push(value);
        break;
      default: throw new Error("Unknown argument. Describe expansion settings in --prompt.");
    }
  }
  if (options.taskIds.length) {
    if (seen.size !== 1) throw new Error("Resume with task IDs only.");
    return options;
  }
  if (!options.reference) throw new Error(usage);
  return { ...options, ...outputs(options.prompt) };
}

/** 统一提交和轮询的返回结构，只有成功且下载地址指向 PNG 的任务才可交付。 */
function taskResult(data) {
  const { taskId, sessionId, progress, taskResult, error } = data;
  if (progress === "succeeded" && /^https?:\/\/[^?#]+\.png(?:[?#].*)?$/i.test(taskResult?.download ?? "")) {
    return { taskId, sessionId, progress, download: taskResult.download };
  }
  if (progress === "processing") return { taskId, sessionId, progress, download: null };
  return { taskId, sessionId, progress: "failed", download: null, error: error || "Missing expanded image" };
}

// 单任务和多个任务共用查询入口。按原顺序传入编号，最终下载地址由服务端提供。
async function pollUntilDone(taskId) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const data = await apiRequest("GET", "/tasks/" + taskId);
    if (data?.taskId !== taskId) throw new Error("Mismatched task ID");
    if (data.progress === "succeeded" || data.progress === "failed") return data;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error("Polling timed out. Resume with --task-id.");
}

/** 逐张提交或恢复历史任务，按原顺序收集结果。单张返回图片地址，多张在全部结束后打包。 */
export async function expandImage(options) {
  initConfig();
  if (!config.apiKey || !config.baseUrl) throw new Error("Configure SURGEPIX_API_KEY and SURGEPIX_BASE_URL.");
  // 这三个选项由 CLI 控制。服务端始终异步接收单图请求，nowait 只决定本次是否等待。
  const { count, nowait, taskIds, ...params } = options;
  if (!taskIds.length) params.reference = await resolveReference(params.reference);
  const tasks = taskIds.map((taskId) => ({ taskId, progress: "processing", download: null }));
  if (!taskIds.length) {
    for (let i = 0; i < count; i++) {
      try {
        const data = await apiRequest("POST", "/tasks/image-expander", {
          body: { ...params, source: "skill", noWait: true },
        });
        if (!TASK_ID_PATTERN.test(data?.taskId ?? "")) throw new Error("Missing task ID");
        // 没有指定会话时复用首次返回的会话编号，将同批任务归档到一起。
        params.sessionId ??= data.sessionId;
        tasks.push(taskResult(data));
      } catch (err) {
        tasks.push({ progress: "failed", error: err.message });
      }
    }
  }
  // 保留提交失败的条目，续查只用已提交的编号，绝不重新生成。
  const ids = tasks.filter((task) => task.taskId).map((task) => task.taskId);
  let download = null;
  let error;
  if (!nowait && ids.length && (ids.length > 1 || tasks.some((task) => task.progress === "processing"))) {
    try {
      const data = await pollUntilDone(ids.join(","));
      const items = ids.length === 1 ? [data] : data.tasks;
      if (items?.length !== ids.length || items.some((item, i) => item.taskId !== ids[i])) {
        throw new Error("Mismatched task results");
      }
      const results = new Map(items.map((item) => [item.taskId, taskResult(item)]));
      for (const [i, task] of tasks.entries()) {
        if (task.taskId) tasks[i] = results.get(task.taskId);
      }
      if (data.progress === "succeeded") download = data.taskResult?.download ?? null;
    } catch (err) {
      error = err.message;
    }
  }
  // 分别统计失败、成功和待完成项。部分失败仍可交付已有结果，全部失败不返回下载地址。
  const failed = tasks.filter((task) => task.progress === "failed").length;
  const succeeded = tasks.filter((task) => task.progress === "succeeded").length;
  const pending = tasks.length - failed - succeeded;
  if (tasks.length === 1) {
    return { ok: !failed && !error, ...tasks[0], ...(error && { error }) };
  }
  if (succeeded === 1 && !pending && !error) download = tasks.find((t) => t.progress === "succeeded").download;
  if (succeeded > 1 && !pending && !nowait && !error && !/^https?:\/\/[^?#]+\.zip(?:[?#].*)?$/i.test(download ?? "")) {
    error = "Missing ZIP URL";
  }
  return { ok: !error && !failed && (nowait || !pending), tasks, succeeded, failed, pending,
    download: error || pending || !succeeded ? null : download, ...(error && { error }) };
}

// 直接运行时输出结构化 JSON，模块被导入时只提供参数解析和调用函数。
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes("--help")) console.log(usage);
    else {
      const result = await expandImage(parseArgs(process.argv.slice(2)));
      console.log(JSON.stringify(result));
      if (!result.ok) process.exitCode = 1;
    }
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exitCode = 1;
  }
}
