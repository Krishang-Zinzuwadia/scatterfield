import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const tauriDirectory = path.resolve(scriptDirectory, "..");
const generatedDirectory = path.join(tauriDirectory, ".generated");
const generatedConfigPath = path.join(
  generatedDirectory,
  "tauri.production.conf.json",
);

function requiredHttpsUrl(value, name) {
  if (!value) throw new Error(`${name} must be set.`);

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid absolute URL.`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`${name} must use HTTPS for a release build.`);
  }
  if (parsed.username || parsed.password || parsed.hash) {
    throw new Error(`${name} cannot contain credentials or a fragment.`);
  }
  return parsed;
}

export function buildProductionOverride(environment, baseCapability) {
  const applicationUrl = requiredHttpsUrl(
    environment.CANVAS_DESKTOP_URL,
    "CANVAS_DESKTOP_URL",
  );
  const updaterEndpoint = environment.CANVAS_UPDATER_ENDPOINT;
  const updaterPublicKey = environment.CANVAS_UPDATER_PUBKEY;

  if (Boolean(updaterEndpoint) !== Boolean(updaterPublicKey)) {
    throw new Error(
      "CANVAS_UPDATER_ENDPOINT and CANVAS_UPDATER_PUBKEY must be set together.",
    );
  }

  const updaterEnabled = Boolean(updaterEndpoint && updaterPublicKey);
  const permissions = [...baseCapability.permissions];
  if (updaterEnabled) permissions.push("updater:default");

  const productionCapability = {
    ...baseCapability,
    identifier: "desktop-production",
    description:
      "Least-privilege native APIs exposed only to the configured Scatterfield production origin.",
    remote: { urls: [`${applicationUrl.origin}/*`] },
    permissions,
  };

  const override = {
    build: { frontendDist: applicationUrl.toString() },
    app: { security: { capabilities: [productionCapability] } },
    bundle: { createUpdaterArtifacts: updaterEnabled },
  };

  if (updaterEnabled) {
    override.plugins = {
      updater: {
        endpoints: [
          requiredHttpsUrl(updaterEndpoint, "CANVAS_UPDATER_ENDPOINT").toString(),
        ],
        pubkey: updaterPublicKey,
        dangerousInsecureTransportProtocol: false,
        windows: { installMode: "passive" },
      },
    };
  }

  return override;
}

async function run() {
  const baseCapability = JSON.parse(
    await readFile(path.join(tauriDirectory, "capabilities", "desktop.json"), "utf8"),
  );
  const override = buildProductionOverride(process.env, baseCapability);
  const updaterEnabled = Boolean(override.plugins?.updater);

  if (updaterEnabled && !process.env.TAURI_SIGNING_PRIVATE_KEY) {
    throw new Error(
      "TAURI_SIGNING_PRIVATE_KEY is required when desktop updater artifacts are enabled.",
    );
  }

  await mkdir(generatedDirectory, { recursive: true });
  await writeFile(generatedConfigPath, `${JSON.stringify(override, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });

  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const forwardedArguments = process.argv.slice(2);
  const child = spawn(
    npx,
    [
      "--no-install",
      "tauri",
      "build",
      "--config",
      generatedConfigPath,
      ...forwardedArguments,
    ],
    { cwd: path.resolve(tauriDirectory, ".."), env: process.env, stdio: "inherit" },
  );

  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });

  if (exitCode !== 0) process.exitCode = exitCode;
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  try {
    await run();
  } finally {
    await rm(generatedConfigPath, { force: true });
  }
}
