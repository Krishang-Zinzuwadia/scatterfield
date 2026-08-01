import assert from "node:assert/strict";
import test from "node:test";
import { buildProductionOverride } from "../scripts/build-production.mjs";

const capability = {
  identifier: "desktop",
  windows: ["main"],
  permissions: ["dialog:allow-open"],
};

test("release config pins native access to the configured HTTPS origin", () => {
  const config = buildProductionOverride(
    { CANVAS_DESKTOP_URL: "https://canvas.example.com/workspaces" },
    capability,
  );

  assert.equal(
    config.build.frontendDist,
    "https://canvas.example.com/workspaces",
  );
  assert.deepEqual(config.app.security.capabilities[0].remote.urls, [
    "https://canvas.example.com/*",
  ]);
  assert.equal(config.bundle.createUpdaterArtifacts, false);
  assert.equal(config.plugins, undefined);
});

test("release config rejects insecure or credential-bearing app URLs", () => {
  assert.throws(
    () =>
      buildProductionOverride(
        { CANVAS_DESKTOP_URL: "http://canvas.example.com" },
        capability,
      ),
    /must use HTTPS/,
  );
  assert.throws(
    () =>
      buildProductionOverride(
        { CANVAS_DESKTOP_URL: "https://user:secret@canvas.example.com" },
        capability,
      ),
    /cannot contain credentials/,
  );
});

test("updater access is enabled only with a complete signed configuration", () => {
  assert.throws(
    () =>
      buildProductionOverride(
        {
          CANVAS_DESKTOP_URL: "https://canvas.example.com",
          CANVAS_UPDATER_ENDPOINT: "https://updates.example.com/latest.json",
        },
        capability,
      ),
    /must be set together/,
  );

  const config = buildProductionOverride(
    {
      CANVAS_DESKTOP_URL: "https://canvas.example.com",
      CANVAS_UPDATER_ENDPOINT: "https://updates.example.com/latest.json",
      CANVAS_UPDATER_PUBKEY: "test-public-key",
    },
    capability,
  );

  assert.equal(config.bundle.createUpdaterArtifacts, true);
  assert.ok(
    config.app.security.capabilities[0].permissions.includes("updater:default"),
  );
  assert.equal(config.plugins.updater.dangerousInsecureTransportProtocol, false);
});

