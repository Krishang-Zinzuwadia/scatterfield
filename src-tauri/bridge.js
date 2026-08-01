(() => {
  if (globalThis.__CANVAS_DESKTOP_BRIDGE__) return;

  const listeners = new Map();
  const pending = new Map();
  const MAX_PENDING_PER_EVENT = 20;

  function plugin(name) {
    const value = globalThis.__TAURI__?.[name];
    if (!value) {
      throw new Error(`Scatterfield desktop plugin “${name}” is unavailable.`);
    }
    return value;
  }

  function dispatch(type, detail) {
    const subscribers = listeners.get(type);
    if (subscribers?.size) {
      for (const subscriber of subscribers) subscriber(detail);
    } else {
      const entries = pending.get(type) ?? [];
      entries.push(detail);
      pending.set(type, entries.slice(-MAX_PENDING_PER_EVENT));
    }

    globalThis.dispatchEvent(
      new CustomEvent(`canvas:desktop:${type}`, { detail }),
    );
  }

  function on(type, subscriber) {
    if (typeof subscriber !== "function") {
      throw new TypeError("A desktop event subscriber must be a function.");
    }

    const subscribers = listeners.get(type) ?? new Set();
    subscribers.add(subscriber);
    listeners.set(type, subscribers);

    const queued = pending.get(type) ?? [];
    pending.delete(type);
    for (const detail of queued) subscriber(detail);

    return () => {
      subscribers.delete(subscriber);
      if (!subscribers.size) listeners.delete(type);
    };
  }

  const publicApi = Object.freeze({
    version: 1,
    isDesktop: true,
    events: Object.freeze({ on }),

    pickFiles(options = {}) {
      return plugin("dialog").open({ multiple: true, ...options });
    },
    pickDirectory(options = {}) {
      return plugin("dialog").open({
        multiple: false,
        directory: true,
        ...options,
      });
    },
    chooseSavePath(options = {}) {
      return plugin("dialog").save(options);
    },
    readFile(path) {
      return plugin("fs").readFile(path);
    },
    writeFile(path, contents) {
      return plugin("fs").writeFile(path, contents);
    },
    openExternal(url) {
      return plugin("opener").openUrl(url);
    },
    openPath(path) {
      return plugin("opener").openPath(path);
    },
    revealPath(path) {
      return plugin("opener").revealItemInDir(path);
    },
    notificationPermission() {
      return plugin("notification").isPermissionGranted();
    },
    requestNotificationPermission() {
      return plugin("notification").requestPermission();
    },
    notify(options) {
      return plugin("notification").sendNotification(options);
    },
    checkForUpdates() {
      return plugin("updater").check();
    },
  });

  Object.defineProperty(globalThis, "canvasDesktop", {
    configurable: false,
    enumerable: false,
    writable: false,
    value: publicApi,
  });

  Object.defineProperty(globalThis, "__CANVAS_DESKTOP_BRIDGE__", {
    configurable: false,
    enumerable: false,
    writable: false,
    value: Object.freeze({ dispatch }),
  });
})();
