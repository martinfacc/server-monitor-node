import si from "systeminformation";
import type { Config } from "../config.js";
import type { SystemSample } from "../domain/types.js";
import { collectNvidia } from "./nvidia.js";
import { collectLlama } from "./llama.js";

export async function collectSystem(config: Config): Promise<SystemSample> {
  const [
    os,
    cpu,
    currentLoad,
    temp,
    mem,
    fs,
    disks,
    network,
    processes,
    gpus,
    llama,
  ] = await Promise.all([
    si.osInfo(),
    si.cpu(),
    si.currentLoad(),
    si.cpuTemperature(),
    si.mem(),
    si.fsSize(),
    si.disksIO(),
    si.networkStats(),
    si.processes(),
    collectNvidia(),
    collectLlama(config.llamaBaseUrl),
  ]);
  const uptime = si.time().uptime;
  const llamaProcesses = processes.list.filter((process) =>
    config.llamaProcessNames.some((name) =>
      normalizeProcessName(process.name).includes(normalizeProcessName(name)),
    ),
  );
  return {
    recordedAt: new Date().toISOString(),
    host: {
      name: os.hostname,
      platform: os.platform,
      distro: os.distro,
      release: os.release,
      uptimeSeconds: uptime,
    },
    cpu: {
      manufacturer: cpu.manufacturer,
      brand: cpu.brand,
      cores: cpu.cores,
      physicalCores: cpu.physicalCores,
      percent: currentLoad.currentLoad,
      temperatureC: Number.isFinite(temp.main) ? temp.main : null,
      speedGHz: Number.isFinite(cpu.speed) ? cpu.speed : null,
    },
    memory: {
      usedBytes: mem.active,
      totalBytes: mem.total,
      availableBytes: mem.available,
      percent: mem.total ? (mem.active / mem.total) * 100 : 0,
      swapUsedBytes: mem.swapused,
      swapTotalBytes: mem.swaptotal,
      swapPercent: mem.swaptotal ? (mem.swapused / mem.swaptotal) * 100 : 0,
    },
    disks: fs.map((x) => ({
      filesystem: x.fs,
      mount: x.mount,
      type: x.type,
      usedBytes: x.used,
      totalBytes: x.size,
      availableBytes: x.available,
      percent: x.use,
    })),
    diskIo: {
      readBytesPerSecond: disks?.rIO_sec ?? 0,
      writeBytesPerSecond: disks?.wIO_sec ?? 0,
    },
    network: network.map((x) => ({
      interface: x.iface,
      receivedBytesPerSecond: x.rx_sec,
      sentBytesPerSecond: x.tx_sec,
      errors: x.rx_errors + x.tx_errors,
      drops: x.rx_dropped + x.tx_dropped,
    })),
    gpus,
    processes: processes.list
      .sort((a, b) => {
        const aLlama = llamaProcesses.includes(a);
        const bLlama = llamaProcesses.includes(b);
        return (
          Number(bLlama) - Number(aLlama) || b.cpu + b.mem - (a.cpu + a.mem)
        );
      })
      .slice(0, 12)
      .map((x) => ({
        pid: x.pid,
        name: x.name,
        cpuPercent: x.cpu,
        memoryPercent: x.mem,
        // Los argumentos suelen contener claves o tokens; nunca se persisten.
        command: x.name,
      })),
    llama: {
      ...llama,
      processRunning: llamaProcesses.length > 0,
      processPids: llamaProcesses.map((process) => process.pid),
    },
  };
}

function normalizeProcessName(value: string): string {
  return value.toLowerCase().replace(/\.exe$/, "");
}
