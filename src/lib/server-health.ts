// ============================================================================
// CONTRATO, NORMALIZAÇÃO E FORMATADORES — SAÚDE DO SERVIDOR (VM LOCAWEB)
// ----------------------------------------------------------------------------
// Módulo isomórfico (sem segredos/env): pode ser importado no servidor e em
// componentes "use client".
// ============================================================================

export type ServerHealthStatus = "online" | "warning" | "critical" | "offline";

export type UsageTone = "healthy" | "warning" | "critical";

export interface ServerHealthCpu {
  usagePercent: number;
  cores: number;
  loadAvg: [number, number, number];
  model: string | null;
}

export interface ServerHealthMemory {
  usedPercent: number;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  freeBytes: number;
  totalGb: number;
  usedGb: number;
  availableGb: number;
  freeGb: number;
}

export interface ServerHealthDisk {
  mount: string;
  usedPercent: number;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  totalGb: number;
  usedGb: number;
  freeGb: number;
}

export interface ServerHealthDatabaseEntry {
  name: string;
  sizeBytes: number;
  sizePretty: string;
  percentOfTotal: number;
  activeConnections: number;
}

export interface ServerHealthPostgres {
  connected: boolean;
  status: "connected" | "error";
  latencyMs: number | null;
  activeConnections: number;
  maxConnections: number;
  connectionsPercent: number | null;
  totalSizeBytes: number;
  totalSizePretty: string;
  version: string | null;
  error: string | null;
  databases: ServerHealthDatabaseEntry[];
}

export interface ServerHealthRuntime {
  serverUptimeSeconds: number | null;
  appUptimeSeconds: number | null;
  nodeRssBytes: number | null;
  nodeRssMb: number | null;
  nodeVersion: string | null;
  platform: string | null;
  hostname: string | null;
}

export interface ServerHealthOnlineResponse {
  reachable: true;
  status: "online" | "warning" | "critical";
  checkedAt: string;
  collectedAt: string;
  roundTripMs: number;
  cpu: ServerHealthCpu;
  memory: ServerHealthMemory;
  disk: ServerHealthDisk;
  postgres: ServerHealthPostgres;
  runtime: ServerHealthRuntime;
}

export interface ServerHealthOfflineResponse {
  reachable: false;
  status: "offline";
  checkedAt: string;
  roundTripMs: number;
  error: string;
  code?: string;
  upstreamStatus?: number | null;
}

export type ServerHealthResponse =
  | ServerHealthOnlineResponse
  | ServerHealthOfflineResponse;

const KB = 1024;
const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;
const TB = 1024 * 1024 * 1024 * 1024;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(",", ".").replace(/%$/, "");
    if (!cleaned) return null;
    const parsed = Number.parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toNonEmptyString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  return null;
}

function toBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  return null;
}

function pickNumber(record: UnknownRecord | null, keys: readonly string[]): number | null {
  if (!record) return null;
  for (const key of keys) {
    if (key in record) {
      const n = toFiniteNumber(record[key]);
      if (n !== null) return n;
    }
  }
  return null;
}

function pickString(record: UnknownRecord | null, keys: readonly string[]): string | null {
  if (!record) return null;
  for (const key of keys) {
    if (key in record) {
      const s = toNonEmptyString(record[key]);
      if (s !== null) return s;
    }
  }
  return null;
}

function pickBoolean(record: UnknownRecord | null, keys: readonly string[]): boolean | null {
  if (!record) return null;
  for (const key of keys) {
    if (key in record) {
      const b = toBoolean(record[key]);
      if (b !== null) return b;
    }
  }
  return null;
}

function pickRecord(record: UnknownRecord | null, keys: readonly string[]): UnknownRecord | null {
  if (!record) return null;
  for (const key of keys) {
    const candidate = record[key];
    if (isRecord(candidate)) return candidate;
  }
  return null;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Number(value.toFixed(1))));
}

function parseHumanSizeToBytes(raw: string | null): number | null {
  if (!raw) return null;
  const match = /^([0-9]+(?:[.,][0-9]+)?)\s*(b|bytes?|kb|kib|mb|mib|gb|gib|tb|tib)?$/i.exec(
    raw.trim()
  );
  if (!match) return null;
  const numeric = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  const unit = (match[2] ?? "b").toLowerCase();
  if (unit.startsWith("t")) return Math.round(numeric * TB);
  if (unit.startsWith("g")) return Math.round(numeric * GB);
  if (unit.startsWith("m")) return Math.round(numeric * MB);
  if (unit.startsWith("k")) return Math.round(numeric * KB);
  return Math.round(numeric);
}

function resolveUnitMultiplier(
  unitHint: string | null,
  referenceTotal: number | null,
  kind: "ram" | "disk"
): number {
  if (unitHint) {
    const lower = unitHint.trim().toLowerCase();
    if (lower === "tb" || lower === "tib") return TB;
    if (lower === "gb" || lower === "gib") return GB;
    if (lower === "mb" || lower === "mib") return MB;
    if (lower === "kb" || lower === "kib") return KB;
    if (lower === "b" || lower === "byte" || lower === "bytes") return 1;
  }
  if (referenceTotal === null || referenceTotal <= 0) return 1;
  if (kind === "ram") {
    if (referenceTotal > 1_000_000) return 1; // bytes
    if (referenceTotal > 256) return MB; // MB (ex.: 4096, 8192, 16384)
    return GB; // GB (ex.: 4, 8, 16, 32)
  }
  // Disco de VM
  if (referenceTotal > 1_000_000_000) return 1; // bytes
  if (referenceTotal > 10_000_000) return KB; // KB
  if (referenceTotal > 4_096) return MB; // MB
  return GB; // GB
}

function extractByteField(
  record: UnknownRecord | null,
  variants: {
    bytes: readonly string[];
    gb: readonly string[];
    mb: readonly string[];
    kb?: readonly string[];
    plain: readonly string[];
  },
  plainMultiplier: number
): number | null {
  const bytesVal = pickNumber(record, variants.bytes);
  if (bytesVal !== null && bytesVal >= 0) return Math.round(bytesVal);

  const gbVal = pickNumber(record, variants.gb);
  if (gbVal !== null && gbVal >= 0) return Math.round(gbVal * GB);

  const mbVal = pickNumber(record, variants.mb);
  if (mbVal !== null && mbVal >= 0) return Math.round(mbVal * MB);

  if (variants.kb) {
    const kbVal = pickNumber(record, variants.kb);
    if (kbVal !== null && kbVal >= 0) return Math.round(kbVal * KB);
  }

  if (record) {
    for (const key of variants.plain) {
      if (key in record) {
        const raw = record[key];
        if (typeof raw === "string") {
          const parsedHuman = parseHumanSizeToBytes(raw);
          if (parsedHuman !== null && /[a-z]/i.test(raw)) {
            return parsedHuman;
          }
        }
        const n = toFiniteNumber(raw);
        if (n !== null && n >= 0) {
          return Math.round(n * plainMultiplier);
        }
      }
    }
  }

  return null;
}

function extractLoadAvg(
  cpuRec: UnknownRecord | null,
  root: UnknownRecord,
  systemRec: UnknownRecord | null
): [number, number, number] {
  const rawCandidate =
    cpuRec?.loadAvg ??
    cpuRec?.loadavg ??
    cpuRec?.load_avg ??
    cpuRec?.loadAverage ??
    cpuRec?.load_average ??
    systemRec?.loadAvg ??
    systemRec?.loadavg ??
    systemRec?.load_avg ??
    root.loadAvg ??
    root.loadavg ??
    root.load_avg;

  if (Array.isArray(rawCandidate)) {
    const n1 = toFiniteNumber(rawCandidate[0]) ?? 0;
    const n5 = toFiniteNumber(rawCandidate[1]) ?? 0;
    const n15 = toFiniteNumber(rawCandidate[2]) ?? 0;
    return [n1, n5, n15];
  }

  if (isRecord(rawCandidate)) {
    const n1 =
      pickNumber(rawCandidate, ["1m", "m1", "one", "min1", "load1", "1"]) ?? 0;
    const n5 =
      pickNumber(rawCandidate, ["5m", "m5", "five", "min5", "load5", "5"]) ?? 0;
    const n15 =
      pickNumber(rawCandidate, ["15m", "m15", "fifteen", "min15", "load15", "15"]) ?? 0;
    return [n1, n5, n15];
  }

  const n1 =
    pickNumber(cpuRec, ["load1m", "load_1m", "load1", "loadAvg1m"]) ??
    pickNumber(systemRec, ["load1m", "load_1m", "load1"]) ??
    0;
  const n5 =
    pickNumber(cpuRec, ["load5m", "load_5m", "load5", "loadAvg5m"]) ??
    pickNumber(systemRec, ["load5m", "load_5m", "load5"]) ??
    0;
  const n15 =
    pickNumber(cpuRec, ["load15m", "load_15m", "load15", "loadAvg15m"]) ??
    pickNumber(systemRec, ["load15m", "load_15m", "load15"]) ??
    0;

  return [n1, n5, n15];
}

function normalizeUpstreamStatusLabel(
  raw: string | null
): "online" | "warning" | "critical" | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (
    lower === "critical" ||
    lower === "critico" ||
    lower === "crítico" ||
    lower === "error" ||
    lower === "erro" ||
    lower === "down" ||
    lower === "unhealthy"
  ) {
    return "critical";
  }
  if (
    lower === "warning" ||
    lower === "degraded" ||
    lower === "attention" ||
    lower === "atencao" ||
    lower === "atenção" ||
    lower === "warn"
  ) {
    return "warning";
  }
  if (
    lower === "ok" ||
    lower === "healthy" ||
    lower === "online" ||
    lower === "up" ||
    lower === "normal"
  ) {
    return "online";
  }
  return null;
}

const STATUS_SEVERITY: Record<"online" | "warning" | "critical", number> = {
  online: 0,
  warning: 1,
  critical: 2,
};

function maxSeverity(
  a: "online" | "warning" | "critical",
  b: "online" | "warning" | "critical"
): "online" | "warning" | "critical" {
  return STATUS_SEVERITY[a] >= STATUS_SEVERITY[b] ? a : b;
}

export function getUsageTone(percent: number): UsageTone {
  if (percent > 85) return "critical";
  if (percent >= 70) return "warning";
  return "healthy";
}

export function formatBytesBR(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes >= TB) {
    return `${(bytes / TB).toFixed(2).replace(".", ",")} TB`;
  }
  if (bytes >= GB) {
    return `${(bytes / GB).toFixed(2).replace(".", ",")} GB`;
  }
  if (bytes >= MB) {
    const mb = bytes / MB;
    const digits = mb >= 100 ? 0 : 1;
    return `${mb.toFixed(digits).replace(".", ",")} MB`;
  }
  if (bytes >= KB) {
    return `${(bytes / KB).toFixed(1).replace(".", ",")} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function formatGigabytesBR(gb: number | null | undefined, digits = 2): string {
  if (gb === null || gb === undefined || !Number.isFinite(gb) || gb < 0) {
    return "—";
  }
  const effectiveDigits = gb >= 100 ? 1 : digits;
  return `${gb.toFixed(effectiveDigits).replace(".", ",")} GB`;
}

export function formatMegabytesBR(mb: number | null | undefined): string {
  if (mb === null || mb === undefined || !Number.isFinite(mb) || mb < 0) {
    return "—";
  }
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2).replace(".", ",")} GB`;
  }
  return `${mb.toFixed(mb >= 100 ? 0 : 1).replace(".", ",")} MB`;
}

export function formatUptimeDHM(seconds: number | null | undefined): string {
  if (
    seconds === null ||
    seconds === undefined ||
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return "—";
  }
  const totalMinutes = Math.floor(seconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return `${days}d ${hours}h ${minutes}m`;
}

export function formatTimeSaoPaulo(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatDecimalBR(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(digits).replace(".", ",");
}

/**
 * Normaliza o retorno de `GET /api/internal/server-health` da FRdoc-Plataforma
 * em um DTO canônico fortemente tipado, tolerando variações camelCase/snake_case
 * e unidades (bytes/MB/GB).
 */
export function normalizeServerHealthPayload(
  raw: unknown,
  meta: { roundTripMs: number; checkedAt: string }
): ServerHealthOnlineResponse {
  const outer = isRecord(raw) ? raw : {};
  const innerCandidate = pickRecord(outer, ["data", "health", "metrics", "result"]);
  const root: UnknownRecord =
    innerCandidate &&
    ("cpu" in innerCandidate ||
      "memory" in innerCandidate ||
      "ram" in innerCandidate ||
      "memoria" in innerCandidate ||
      "disk" in innerCandidate ||
      "disco" in innerCandidate ||
      "postgres" in innerCandidate ||
      "postgresql" in innerCandidate)
      ? innerCandidate
      : outer;

  const systemRec = pickRecord(root, ["system", "os", "host", "server", "servidor"]);
  const runtimeRec = pickRecord(root, ["runtime"]);
  const processRec = pickRecord(root, ["process", "processo", "node", "app"]);
  const uptimeRec = pickRecord(root, ["uptime"]);

  // 1. CPU
  const cpuRec =
    pickRecord(root, ["cpu", "processor"]) ??
    pickRecord(systemRec, ["cpu"]) ??
    null;

  let cores =
    pickNumber(cpuRec, [
      "cores",
      "vcpus",
      "vCpus",
      "vcpu",
      "vcpuCount",
      "vcpu_count",
      "count",
      "cpuCount",
      "cpu_count",
      "numCpus",
      "nucleos",
    ]) ??
    pickNumber(systemRec, ["cores", "vcpus", "cpus", "cpuCount"]) ??
    0;

  if (cores === 0 && cpuRec && Array.isArray(cpuRec.cpus)) {
    cores = cpuRec.cpus.length;
  }
  cores = Math.max(0, Math.round(cores));

  const loadAvg = extractLoadAvg(cpuRec, root, systemRec);

  const rawCpuUsage = pickNumber(cpuRec, [
    "usagePercent",
    "usage_percent",
    "usagePct",
    "usage_pct",
    "usedPercent",
    "used_percent",
    "percent",
    "usage",
    "usoPercent",
    "uso_percent",
    "usoPercentual",
    "uso_percentual",
    "loadPercent",
    "load_percent",
  ]);
  const cpuUsagePercent = clampPercent(
    rawCpuUsage !== null
      ? rawCpuUsage
      : cores > 0 && loadAvg[0] > 0
        ? (loadAvg[0] / cores) * 100
        : 0
  );

  const cpu: ServerHealthCpu = {
    usagePercent: cpuUsagePercent,
    cores,
    loadAvg,
    model: pickString(cpuRec, ["model", "name"]),
  };

  // 2. Memória RAM
  const memRec =
    pickRecord(root, ["memory", "ram", "mem", "memoria"]) ??
    pickRecord(systemRec, ["memory", "ram", "mem"]) ??
    null;

  const memPlainTotal = pickNumber(memRec, ["total"]);
  const memUnitHint = pickString(memRec, ["unit", "unidade"]);
  const memPlainMult = resolveUnitMultiplier(memUnitHint, memPlainTotal, "ram");

  const memTotalBytes =
    extractByteField(
      memRec,
      {
        bytes: ["totalBytes", "total_bytes"],
        gb: ["totalGb", "totalGB", "total_gb"],
        mb: ["totalMb", "totalMB", "total_mb"],
        kb: ["totalKb", "totalKB", "total_kb"],
        plain: ["total"],
      },
      memPlainMult
    ) ?? 0;

  let memUsedBytes = extractByteField(
    memRec,
    {
      bytes: ["usedBytes", "used_bytes", "usadoBytes", "usado_bytes"],
      gb: ["usedGb", "usedGB", "used_gb", "usadoGb", "usadoGB", "usado_gb"],
      mb: ["usedMb", "usedMB", "used_mb", "usadoMb", "usadoMB", "usado_mb"],
      kb: ["usedKb", "usedKB", "used_kb"],
      plain: ["used", "usado"],
    },
    memPlainMult
  );

  let memAvailableBytes = extractByteField(
    memRec,
    {
      bytes: ["availableBytes", "available_bytes", "disponivelBytes", "disponivel_bytes"],
      gb: [
        "availableGb",
        "availableGB",
        "available_gb",
        "disponivelGb",
        "disponivelGB",
        "disponivel_gb",
      ],
      mb: [
        "availableMb",
        "availableMB",
        "available_mb",
        "disponivelMb",
        "disponivelMB",
        "disponivel_mb",
      ],
      kb: ["availableKb", "availableKB", "available_kb"],
      plain: ["available", "disponivel"],
    },
    memPlainMult
  );

  let memFreeBytes = extractByteField(
    memRec,
    {
      bytes: ["freeBytes", "free_bytes", "livreBytes", "livre_bytes"],
      gb: ["freeGb", "freeGB", "free_gb", "livreGb", "livreGB", "livre_gb"],
      mb: ["freeMb", "freeMB", "free_mb", "livreMb", "livreMB", "livre_mb"],
      kb: ["freeKb", "freeKB", "free_kb"],
      plain: ["free", "livre"],
    },
    memPlainMult
  );

  if (memUsedBytes === null && memTotalBytes > 0) {
    if (memAvailableBytes !== null) {
      memUsedBytes = Math.max(0, memTotalBytes - memAvailableBytes);
    } else if (memFreeBytes !== null) {
      memUsedBytes = Math.max(0, memTotalBytes - memFreeBytes);
    }
  }
  const safeMemUsedBytes = memUsedBytes ?? 0;
  if (memAvailableBytes === null) {
    memAvailableBytes =
      memFreeBytes !== null
        ? memFreeBytes
        : Math.max(0, memTotalBytes - safeMemUsedBytes);
  }
  if (memFreeBytes === null) {
    memFreeBytes = memAvailableBytes;
  }

  const rawMemPercent = pickNumber(memRec, [
    "usedPercent",
    "used_percent",
    "usagePercent",
    "usage_percent",
    "usedPct",
    "used_pct",
    "percent",
    "usoPercent",
    "uso_percent",
    "usoPercentual",
    "uso_percentual",
  ]);

  const memory: ServerHealthMemory = {
    usedPercent: clampPercent(
      rawMemPercent !== null
        ? rawMemPercent
        : memTotalBytes > 0
          ? (safeMemUsedBytes / memTotalBytes) * 100
          : 0
    ),
    totalBytes: memTotalBytes,
    usedBytes: safeMemUsedBytes,
    availableBytes: memAvailableBytes,
    freeBytes: memFreeBytes,
    totalGb: Number((memTotalBytes / GB).toFixed(2)),
    usedGb: Number((safeMemUsedBytes / GB).toFixed(2)),
    availableGb: Number((memAvailableBytes / GB).toFixed(2)),
    freeGb: Number((memFreeBytes / GB).toFixed(2)),
  };

  // 3. Disco (VM)
  let diskRec =
    pickRecord(root, ["disk", "disco", "storage", "filesystem"]) ??
    pickRecord(systemRec, ["disk", "disco", "storage"]) ??
    null;

  if (!diskRec && Array.isArray(root.disks) && root.disks.length > 0) {
    const rootMount = root.disks.find(
      (d) =>
        isRecord(d) &&
        (d.mount === "/" || d.mountPoint === "/" || d.path === "/")
    );
    const chosen = rootMount ?? root.disks[0];
    if (isRecord(chosen)) diskRec = chosen;
  }

  const diskPlainTotal = pickNumber(diskRec, ["total", "size"]);
  const diskUnitHint = pickString(diskRec, ["unit", "unidade"]);
  const diskPlainMult = resolveUnitMultiplier(diskUnitHint, diskPlainTotal, "disk");

  const diskTotalBytes =
    extractByteField(
      diskRec,
      {
        bytes: ["totalBytes", "total_bytes", "sizeBytes", "size_bytes"],
        gb: ["totalGb", "totalGB", "total_gb", "sizeGb", "sizeGB"],
        mb: ["totalMb", "totalMB", "total_mb"],
        kb: ["totalKb", "totalKB", "total_kb"],
        plain: ["total", "size"],
      },
      diskPlainMult
    ) ?? 0;

  let diskUsedBytes = extractByteField(
    diskRec,
    {
      bytes: ["usedBytes", "used_bytes", "usadoBytes", "usado_bytes"],
      gb: ["usedGb", "usedGB", "used_gb", "usadoGb", "usadoGB", "usado_gb"],
      mb: ["usedMb", "usedMB", "used_mb", "usadoMb", "usadoMB", "usado_mb"],
      kb: ["usedKb", "usedKB", "used_kb"],
      plain: ["used", "usado"],
    },
    diskPlainMult
  );

  let diskFreeBytes = extractByteField(
    diskRec,
    {
      bytes: [
        "freeBytes",
        "free_bytes",
        "availableBytes",
        "available_bytes",
        "livreBytes",
        "livre_bytes",
      ],
      gb: [
        "freeGb",
        "freeGB",
        "free_gb",
        "availableGb",
        "availableGB",
        "available_gb",
        "livreGb",
        "livreGB",
        "livre_gb",
      ],
      mb: [
        "freeMb",
        "freeMB",
        "free_mb",
        "availableMb",
        "availableMB",
        "available_mb",
        "livreMb",
        "livreMB",
        "livre_mb",
      ],
      kb: ["freeKb", "freeKB", "free_kb", "availableKb"],
      plain: ["free", "available", "livre", "disponivel"],
    },
    diskPlainMult
  );

  if (diskUsedBytes === null && diskTotalBytes > 0 && diskFreeBytes !== null) {
    diskUsedBytes = Math.max(0, diskTotalBytes - diskFreeBytes);
  }
  const safeDiskUsedBytes = diskUsedBytes ?? 0;
  if (diskFreeBytes === null) {
    diskFreeBytes = Math.max(0, diskTotalBytes - safeDiskUsedBytes);
  }

  const rawDiskPercent = pickNumber(diskRec, [
    "usedPercent",
    "used_percent",
    "usagePercent",
    "usage_percent",
    "usedPct",
    "used_pct",
    "percent",
    "usoPercent",
    "uso_percent",
    "usoPercentual",
    "uso_percentual",
  ]);

  const disk: ServerHealthDisk = {
    mount:
      pickString(diskRec, ["mount", "mountPoint", "mount_point", "path", "filesystem"]) ??
      "/",
    usedPercent: clampPercent(
      rawDiskPercent !== null
        ? rawDiskPercent
        : diskTotalBytes > 0
          ? (safeDiskUsedBytes / diskTotalBytes) * 100
          : 0
    ),
    totalBytes: diskTotalBytes,
    usedBytes: safeDiskUsedBytes,
    freeBytes: diskFreeBytes,
    totalGb: Number((diskTotalBytes / GB).toFixed(2)),
    usedGb: Number((safeDiskUsedBytes / GB).toFixed(2)),
    freeGb: Number((diskFreeBytes / GB).toFixed(2)),
  };

  // 4. PostgreSQL + Bancos das Clínicas
  const pgRec =
    pickRecord(root, ["postgres", "postgresql", "pg", "database", "db"]) ?? null;
  const pgConnRec = pickRecord(pgRec, ["connections", "conexoes"]);

  const pgLatencyMs = pickNumber(pgRec, [
    "latencyMs",
    "latency_ms",
    "pingMs",
    "ping_ms",
    "responseTimeMs",
    "response_time_ms",
    "latency",
    "latenciaMs",
    "latencia_ms",
  ]);

  const pgActiveConnections = Math.max(
    0,
    Math.round(
      pickNumber(pgConnRec, ["active", "current", "used", "total", "ativas"]) ??
        pickNumber(pgRec, [
          "activeConnections",
          "active_connections",
          "connectionsActive",
          "connections_active",
          "conexoesAtivas",
          "conexoes_ativas",
          "totalConnections",
          "total_connections",
        ]) ??
        0
    )
  );

  const pgMaxConnections = Math.max(
    0,
    Math.round(
      pickNumber(pgConnRec, ["max", "limit", "maxConnections", "maximo"]) ??
        pickNumber(pgRec, [
          "maxConnections",
          "max_connections",
          "connectionsMax",
          "connections_max",
          "maxConexoes",
          "max_conexoes",
        ]) ??
        0
    )
  );

  const rawDatabases =
    (Array.isArray(pgRec?.databases) ? pgRec.databases : null) ??
    (Array.isArray(pgRec?.bancos) ? pgRec.bancos : null) ??
    (Array.isArray(pgRec?.dbs) ? pgRec.dbs : null) ??
    (Array.isArray(root.databases) ? root.databases : null) ??
    (Array.isArray(root.bancos) ? root.bancos : null) ??
    [];

  interface RawDbNormalized {
    name: string;
    sizeBytes: number;
    sizePrettyRaw: string | null;
    explicitPercent: number | null;
    activeConnections: number;
  }

  const parsedDbs: RawDbNormalized[] = rawDatabases
    .filter(isRecord)
    .map((item) => {
      const name =
        pickString(item, ["name", "datname", "db_name", "dbName", "database", "banco"]) ??
        "desconhecido";
      const sizePrettyRaw = pickString(item, [
        "sizePretty",
        "size_pretty",
        "sizeFormatted",
        "size_formatted",
        "tamanhoFormatado",
        "tamanho_formatado",
      ]);

      let sizeBytes = extractByteField(
        item,
        {
          bytes: ["sizeBytes", "size_bytes", "bytes", "tamanhoBytes", "tamanho_bytes"],
          gb: ["sizeGb", "sizeGB", "size_gb", "tamanhoGb", "tamanho_gb"],
          mb: ["sizeMb", "sizeMB", "size_mb", "tamanhoMb", "tamanho_mb"],
          kb: ["sizeKb", "sizeKB", "size_kb"],
          plain: ["size", "tamanho"],
        },
        1
      );

      if (sizeBytes === null && sizePrettyRaw) {
        sizeBytes = parseHumanSizeToBytes(sizePrettyRaw);
      }

      const explicitPercent = pickNumber(item, [
        "percentOfTotal",
        "percent_of_total",
        "sharePercent",
        "share_percent",
        "percent",
        "pct",
        "participacao",
        "participacaoPercent",
      ]);

      const activeConnections = Math.max(
        0,
        Math.round(
          pickNumber(item, [
            "activeConnections",
            "active_connections",
            "connections",
            "numbackends",
            "conexoesAtivas",
            "conexoes_ativas",
            "conexoes",
          ]) ?? 0
        )
      );

      return {
        name,
        sizeBytes: sizeBytes ?? 0,
        sizePrettyRaw,
        explicitPercent,
        activeConnections,
      };
    });

  const sumDbBytes = parsedDbs.reduce((acc, db) => acc + db.sizeBytes, 0);
  const reportedTotalPgBytes =
    extractByteField(
      pgRec,
      {
        bytes: ["totalSizeBytes", "total_size_bytes", "sizeBytes", "size_bytes"],
        gb: ["totalSizeGb", "totalSizeGB", "total_size_gb"],
        mb: ["totalSizeMb", "totalSizeMB", "total_size_mb"],
        plain: ["totalSize"],
      },
      1
    ) ?? 0;

  const pgTotalSizeBytes = Math.max(reportedTotalPgBytes, sumDbBytes);

  const databases: ServerHealthDatabaseEntry[] = parsedDbs
    .map((db) => {
      const percentOfTotal =
        db.explicitPercent !== null && db.explicitPercent >= 0
          ? Number(db.explicitPercent.toFixed(1))
          : pgTotalSizeBytes > 0
            ? Number(((db.sizeBytes / pgTotalSizeBytes) * 100).toFixed(1))
            : 0;

      const sizePretty =
        db.sizeBytes > 0
          ? formatBytesBR(db.sizeBytes)
          : db.sizePrettyRaw || "0 MB";

      return {
        name: db.name,
        sizeBytes: db.sizeBytes,
        sizePretty,
        percentOfTotal,
        activeConnections: db.activeConnections,
      };
    })
    .sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name));

  const pgError = pickString(pgRec, ["error", "erro", "errorMessage", "message"]);
  const pgConnectedBool = pickBoolean(pgRec, [
    "connected",
    "conectado",
    "ok",
    "healthy",
    "online",
    "reachable",
    "up",
  ]);
  const pgStatusRaw = pickString(pgRec, ["status", "state"]);
  let pgConnected: boolean;
  if (pgConnectedBool !== null) {
    pgConnected = pgConnectedBool;
  } else if (pgStatusRaw) {
    const lower = pgStatusRaw.toLowerCase();
    pgConnected =
      lower === "ok" ||
      lower === "connected" ||
      lower === "conectado" ||
      lower === "healthy" ||
      lower === "online" ||
      lower === "up";
  } else if (pgError) {
    pgConnected = false;
  } else {
    pgConnected =
      pgLatencyMs !== null || pgMaxConnections > 0 || databases.length > 0;
  }

  const pgConnectionsPercent =
    pgMaxConnections > 0
      ? clampPercent((pgActiveConnections / pgMaxConnections) * 100)
      : null;

  const postgres: ServerHealthPostgres = {
    connected: pgConnected,
    status: pgConnected ? "connected" : "error",
    latencyMs: pgLatencyMs !== null ? Math.max(0, Math.round(pgLatencyMs)) : null,
    activeConnections: pgActiveConnections,
    maxConnections: pgMaxConnections,
    connectionsPercent: pgConnectionsPercent,
    totalSizeBytes: pgTotalSizeBytes,
    totalSizePretty:
      pgTotalSizeBytes > 0
        ? formatBytesBR(pgTotalSizeBytes)
        : pickString(pgRec, ["totalSizePretty", "total_size_pretty"]) ?? "—",
    version: pickString(pgRec, ["version", "serverVersion", "versao"]),
    error: pgConnected ? null : pgError ?? "Falha de conexão com o PostgreSQL.",
    databases,
  };

  // 5. Resumo do Runtime
  const serverUptimeSeconds =
    pickNumber(runtimeRec, [
      "serverUptimeSeconds",
      "server_uptime_seconds",
      "osUptimeSeconds",
      "os_uptime_seconds",
      "systemUptimeSeconds",
      "system_uptime_seconds",
      "hostUptimeSeconds",
    ]) ??
    pickNumber(uptimeRec, [
      "serverSeconds",
      "server_seconds",
      "server",
      "systemSeconds",
      "system_seconds",
      "system",
      "osSeconds",
      "os_seconds",
      "os",
    ]) ??
    pickNumber(systemRec, ["uptimeSeconds", "uptime_seconds", "uptime"]) ??
    pickNumber(root, [
      "serverUptimeSeconds",
      "server_uptime_seconds",
      "osUptimeSeconds",
      "systemUptimeSeconds",
      "uptimeSeconds",
      "uptime_seconds",
    ]);

  const appUptimeSeconds =
    pickNumber(runtimeRec, [
      "appUptimeSeconds",
      "app_uptime_seconds",
      "processUptimeSeconds",
      "process_uptime_seconds",
    ]) ??
    pickNumber(uptimeRec, [
      "appSeconds",
      "app_seconds",
      "app",
      "processSeconds",
      "process_seconds",
      "process",
      "nodeSeconds",
      "node",
    ]) ??
    pickNumber(processRec, ["uptimeSeconds", "uptime_seconds", "uptime"]) ??
    pickNumber(root, [
      "appUptimeSeconds",
      "app_uptime_seconds",
      "processUptimeSeconds",
      "process_uptime_seconds",
    ]);

  const procMemRec =
    pickRecord(processRec, ["memory", "memoryUsage", "memoria"]) ??
    pickRecord(runtimeRec, ["memory", "memoryUsage"]) ??
    null;

  let nodeRssBytes =
    extractByteField(
      runtimeRec,
      {
        bytes: ["nodeRssBytes", "node_rss_bytes", "rssBytes", "rss_bytes"],
        gb: ["nodeRssGb", "rssGb", "rssGB"],
        mb: ["nodeRssMb", "nodeRssMB", "node_rss_mb", "rssMb", "rssMB", "rss_mb"],
        plain: ["rss"],
      },
      1
    ) ??
    extractByteField(
      processRec,
      {
        bytes: ["rssBytes", "rss_bytes"],
        gb: ["rssGb", "rssGB"],
        mb: ["rssMb", "rssMB", "rss_mb"],
        plain: ["rss"],
      },
      1
    ) ??
    extractByteField(
      procMemRec,
      {
        bytes: ["rssBytes", "rss_bytes"],
        gb: ["rssGb", "rssGB"],
        mb: ["rssMb", "rssMB", "rss_mb"],
        plain: ["rss"],
      },
      1
    ) ??
    extractByteField(
      root,
      {
        bytes: ["nodeRssBytes", "node_rss_bytes", "rssBytes", "rss_bytes"],
        gb: ["nodeRssGb", "rssGb"],
        mb: ["nodeRssMb", "nodeRssMB", "node_rss_mb", "rssMb", "rssMB", "rss_mb"],
        plain: ["nodeRss", "rss"],
      },
      1
    );

  // Se veio um valor unitless pequeno em `rss` (ex.: 184 representando 184 MB), converte para bytes
  if (nodeRssBytes !== null && nodeRssBytes > 0 && nodeRssBytes < 100_000) {
    nodeRssBytes = Math.round(nodeRssBytes * MB);
  }

  const nodeRssMb =
    nodeRssBytes !== null ? Number((nodeRssBytes / MB).toFixed(1)) : null;

  const runtime: ServerHealthRuntime = {
    serverUptimeSeconds:
      serverUptimeSeconds !== null ? Math.max(0, Math.floor(serverUptimeSeconds)) : null,
    appUptimeSeconds:
      appUptimeSeconds !== null ? Math.max(0, Math.floor(appUptimeSeconds)) : null,
    nodeRssBytes,
    nodeRssMb,
    nodeVersion:
      pickString(runtimeRec, ["nodeVersion", "node_version"]) ??
      pickString(processRec, ["nodeVersion", "node_version", "version"]) ??
      pickString(root, ["nodeVersion", "node_version"]),
    platform:
      pickString(runtimeRec, ["platform", "os"]) ??
      pickString(systemRec, ["platform", "distro", "os", "release"]) ??
      pickString(root, ["platform"]),
    hostname:
      pickString(runtimeRec, ["hostname", "host"]) ??
      pickString(systemRec, ["hostname", "host", "name"]) ??
      pickString(root, ["hostname", "host"]),
  };

  // 6. Status geral consolidado
  let computedStatus: "online" | "warning" | "critical" = "online";
  if (
    !postgres.connected ||
    cpu.usagePercent > 85 ||
    memory.usedPercent > 85 ||
    disk.usedPercent > 85 ||
    (postgres.connectionsPercent !== null && postgres.connectionsPercent > 85)
  ) {
    computedStatus = "critical";
  } else if (
    cpu.usagePercent >= 70 ||
    memory.usedPercent >= 70 ||
    disk.usedPercent >= 70 ||
    (postgres.connectionsPercent !== null && postgres.connectionsPercent >= 70)
  ) {
    computedStatus = "warning";
  }

  const upstreamStatus = normalizeUpstreamStatusLabel(
    pickString(root, ["status"]) ?? pickString(outer, ["status"])
  );
  const finalStatus = upstreamStatus
    ? maxSeverity(computedStatus, upstreamStatus)
    : computedStatus;

  const collectedAt =
    pickString(root, ["collectedAt", "checkedAt", "timestamp", "gerado_em"]) ??
    pickString(outer, ["collectedAt", "checkedAt", "timestamp", "gerado_em"]) ??
    meta.checkedAt;

  return {
    reachable: true,
    status: finalStatus,
    checkedAt: meta.checkedAt,
    collectedAt,
    roundTripMs: Math.max(0, Math.round(meta.roundTripMs)),
    cpu,
    memory,
    disk,
    postgres,
    runtime,
  };
}
