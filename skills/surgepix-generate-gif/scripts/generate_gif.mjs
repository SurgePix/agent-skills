#!/usr/bin/env node
/** 文生 GIF 或单张静态图生成 GIF，外部任务统一异步提交。 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./env.mjs";

const { uploadFile, refreshConfig: refreshUploadConfig } = await import("./file_upload.mjs");

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 600_000;
const DEFAULT_USER_AGENT =
  process.env.SURGEPIX_USER_AGENT ??
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let config = { baseUrl: "", folder: "files", apiKey: "" };

function initConfig() {
  config = loadConfig();
}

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
  console.error(`[upload] url=${result.url}`);
  return result.url;
}

const TASK_ID_PATTERN = /^task_[a-f0-9]{12}$/;
const usage = "node generate_gif.mjs --prompt <text> [--reference <file-or-url>] [--frame-count 2..16] [--frame-duration-ms 20..2000] [--duration seconds] [--size auto|WxH] [--count N] [--session-id id] [--nowait true|false]\nResume: node generate_gif.mjs --task-id <id> [--task-id <id> ...]";

function parseArgs(args) {
  const options = { count: 1, nowait: false, taskIds: [] };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key !== "--task-id" && seen.has(key)) throw new Error("Duplicate argument: " + key);
    seen.add(key);
    if (key === "--nowait" && (!args[i + 1] || args[i + 1].startsWith("--"))) {
      options.nowait = true;
      continue;
    }
    const value = args[++i];
    if (!value?.trim() || value.startsWith("--")) throw new Error("Missing value: " + key);
    switch (key) {
      case "--prompt": options.prompt = value; break;
      case "--reference": options.reference = value; break;
      case "--size": options.size = value.toLowerCase(); break;
      case "--session-id": options.sessionId = value; break;
      case "--count": options.count = Number(value); break;
      case "--duration": options.duration = Number(value); break;
      case "--frame-count": options.frameCount = Number(value); break;
      case "--frame-duration-ms": options.frameDurationMs = Number(value); break;
      case "--nowait":
        if (!["true", "false"].includes(value)) throw new Error("Use --nowait true or false");
        options.nowait = value === "true";
        break;
      case "--task-id":
        if (!TASK_ID_PATTERN.test(value)) throw new Error("Invalid task ID");
        options.taskIds.push(value);
        break;
      default: throw new Error("Unknown argument: " + key);
    }
  }
  if (options.taskIds.length) {
    if (seen.size !== 1) throw new Error("Resume with task IDs only.");
    options.taskIds = [...new Set(options.taskIds)];
    return options;
  }
  const { prompt, count, reference, sessionId, size, frameCount: n, frameDurationMs: ms, duration } = options;
  if (!prompt?.trim()) throw new Error(usage);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Use a positive integer count.");
  if (sessionId && !/^\d+$/.test(sessionId)) throw new Error("Invalid session ID");
  if (reference && !/\.(png|jpe?g|webp|svg)$/i.test(reference.split(/[?#]/)[0])) {
    throw new Error("Provide one still PNG, JPEG, WEBP or SVG.");
  }
  if (size && size !== "auto") {
    const [w, h] = size.split("x").map(Number);
    if (!/^[1-9]\d{0,3}x[1-9]\d{0,3}$/.test(size) || w % 16 || h % 16 ||
        Math.max(w, h) > Math.min(3840, 3 * Math.min(w, h)) || w * h > 8294400) {
      throw new Error("Use auto or dimensions in multiples of 16, e.g. 512x512.");
    }
  }
  if (n != null && (!Number.isInteger(n) || n < 2 || n > 16)) throw new Error("Use 2–16 frames.");
  if (ms != null && !(ms >= 20 && ms <= 2000)) throw new Error("Use 20–2000 ms per frame.");
  // 不提前填充默认值，算法需区分只指定时长和明确指定三项的请求。
  if (duration != null) {
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("Use positive seconds.");
    const target = duration * 1000;
    const candidates = [];
    for (let frames = n ?? 2; frames <= (n ?? 16); frames++) {
      const delay = Math.round((ms ?? Math.min(2000, Math.max(20, target / frames))) / 10) * 10;
      candidates.push(frames * delay);
    }
    const nearest = candidates.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    if (n && ms == null) {
      if (target / n < 20 || target / n > 2000) throw new Error("Use 20–2000 ms per frame.");
    } else if (Math.abs(nearest - target) > 1e-7) {
      throw new Error("Timing conflict. Try " + nearest / 1000 + " seconds.");
    }
  }
  return options;
}

function taskResult(data) {
  const { taskId, sessionId, progress, taskResult, error } = data;
  const download = taskResult?.download;
  if (progress === "succeeded" && !/^https?:\/\/[^?#]+\.gif(?:[?#].*)?$/i.test(download ?? "")) {
    return { taskId, sessionId, progress: "failed", download: null, error: "Missing GIF URL" };
  }
  return { taskId, sessionId, progress, error, download: progress === "succeeded" ? download : null,
    duration: taskResult?.duration };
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

async function generateGif(options) {
  const { count, nowait, taskIds, reference, ...params } = options;
  if (reference) params.reference = await resolveReference(reference);
  const tasks = taskIds.map((taskId) => ({ taskId, progress: "processing" }));
  // 单次提交一个 GIF。会话只做归档，轮询失败也不会再次提交。
  if (!taskIds.length) {
    for (let i = 0; i < count; i++) {
      try {
        const data = await apiRequest("POST", "/tasks/generate-gif", {
          body: { ...params, source: "skill", noWait: true },
        });
        if (!TASK_ID_PATTERN.test(data?.taskId ?? "")) throw new Error("Missing task ID");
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

async function main() {
  if (process.argv.includes("--help")) return console.log(usage);
  const options = parseArgs(process.argv.slice(2));
  initConfig();
  if (!config.apiKey || !config.baseUrl) throw new Error("Configure SURGEPIX_API_KEY and SURGEPIX_BASE_URL.");
  const result = await generateGif(options);
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exitCode = 1;
  });
}

export { generateGif, parseArgs, pollUntilDone };
