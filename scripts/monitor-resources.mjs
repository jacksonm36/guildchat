import { execSync } from "node:child_process";

function run(cmd) {
  return execSync(cmd, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

function sleep(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // short busy wait
  }
}

function getSystemRam() {
  const out = run("wmic OS get FreePhysicalMemory,TotalVisibleMemorySize /value");
  const total = Number(out.match(/TotalVisibleMemorySize=(\d+)/)?.[1] ?? 0);
  const free = Number(out.match(/FreePhysicalMemory=(\d+)/)?.[1] ?? 0);
  const usedPct = total ? Math.round(((total - free) / total) * 1000) / 10 : 0;
  return { totalKb: total, usedPct };
}

function getCpuPct() {
  return Number(
    run(
      'powershell.exe -NoProfile -Command "(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average"',
    ),
  );
}

function getProjectCpuPct(sampleMs = 1000) {
  const script = [
    "$procs = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*discord-build*' }",
    "if (-not $procs) { Write-Output 0; exit 0 }",
    "$ids = @($procs | ForEach-Object { $_.ProcessId })",
    "$cpu1 = @{}",
    "foreach ($p in (Get-Process -Id $ids -ErrorAction SilentlyContinue)) { $cpu1[$p.Id] = $p.CPU }",
    "Start-Sleep -Milliseconds " + sampleMs,
    "$delta = 0",
    "foreach ($p in (Get-Process -Id $ids -ErrorAction SilentlyContinue)) {",
    "  if ($cpu1.ContainsKey($p.Id)) { $delta += ($p.CPU - $cpu1[$p.Id]) }",
    "}",
    "$cores = (Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors",
    "$intervalSec = " + sampleMs + " / 1000",
    "[math]::Round(($delta / $intervalSec / $cores) * 100, 1)",
  ].join("; ");

  return Number(run(`powershell.exe -NoProfile -Command "${script}"`));
}

function getDiscordBuildStats(totalKb) {
  const lines = run(
    'wmic process where "name=\'node.exe\'" get workingsetsize,commandline 2>nul',
  )
    .split(/\r?\n/)
    .slice(1)
    .filter((line) => line.includes("discord-build"));

  let ramBytes = 0;
  let count = 0;
  for (const line of lines) {
    const match = line.match(/(\d+)\s*$/);
    if (match) {
      ramBytes += Number(match[1]);
      count++;
    }
  }

  const ramMb = Math.round((ramBytes / 1024 / 1024) * 10) / 10;
  const ramPct = totalKb
    ? Math.round((ramBytes / (totalKb * 1024)) * 1000) / 10
    : 0;

  return { count, ramMb, ramPct };
}

console.log("Waiting 45s for dev servers to settle...");
sleep(45000);

const samples = [];

for (let i = 0; i < 12; i++) {
  const { totalKb, usedPct } = getSystemRam();
  const project = getDiscordBuildStats(totalKb);
  samples.push({
    systemRamPct: usedPct,
    projectRamPct: project.ramPct,
    systemCpuPct: getCpuPct(),
    projectCpuPct: getProjectCpuPct(1000),
    nodes: project.count,
    projectRamMb: project.ramMb,
  });
  if (i < 11) sleep(5000);
}

const max = {
  systemRamPct: Math.max(...samples.map((s) => s.systemRamPct)),
  projectRamPct: Math.max(...samples.map((s) => s.projectRamPct)),
  systemCpuPct: Math.max(...samples.map((s) => s.systemCpuPct)),
  projectCpuPct: Math.max(...samples.map((s) => s.projectCpuPct)),
  nodes: Math.max(...samples.map((s) => s.nodes)),
  projectRamMb: Math.max(...samples.map((s) => s.projectRamMb)),
};

const avgProjectCpu =
  Math.round(
    (samples.reduce((sum, s) => sum + s.projectCpuPct, 0) / samples.length) * 10,
  ) / 10;

const pass =
  max.projectRamPct <= 40 &&
  max.projectCpuPct <= 40 &&
  max.nodes <= 20;

console.log(JSON.stringify({ pass, samples, max, avgProjectCpu }, null, 2));
