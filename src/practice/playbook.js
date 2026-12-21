(() => {
  "use strict";

  const PREFIX = "rally-club.playbook.v1.";
  const contexts = Object.keys(globalThis.PingExchange.branches);
  const historyLimit = 8;
  const shotLimit = 12;
  let sequence = 0;

  function makeId() {
    if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
    sequence += 1;
    return Date.now().toString(36) + "-" + sequence.toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function validId(value) {
    return typeof value === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(value);
  }

  function validSide(side) {
    return side === "player" || side === "cpu";
  }

  function allows(context, action) {
    const branch = globalThis.PingExchange?.branches?.[context];
    return contexts.includes(context) && Array.isArray(branch?.actions) && branch.actions.includes(action);
  }

  function readPoint(raw, playerId) {
    if (!raw || !validId(raw.id) || raw.playerId !== playerId || !validId(raw.cpuId)
      || !validSide(raw.server) || !validSide(raw.winner) || !Array.isArray(raw.shots) || !raw.shots.length) return null;
    const shots = [];
    const labels = globalThis.PingExchange?.labels;
    for (const shot of raw.shots.slice(0, shotLimit)) {
      const expectedSide = shots.length % 2 === 0 ? raw.server : (raw.server === "player" ? "cpu" : "player");
      if (!shot || shot.number !== shots.length + 1 || shot.side !== expectedSide
        || !(shot.context === null || allows(shot.context, shot.action))
        || !labels || typeof shot.action !== "string" || !Object.hasOwn(labels, shot.action)
        || !(shot.zone === null || (Number.isInteger(shot.zone) && shot.zone >= 1 && shot.zone <= 9))) return null;
      const entry={number:shot.number,side:shot.side,context:shot.context,action:shot.action,zone:shot.zone};
      if (shot.number===1 && globalThis.PingSpin?.get(shot.spinId)?.action===shot.action) entry.spinId=shot.spinId;
      shots.push(entry);
    }
    const guard = [-1, 0, 1].includes(raw.guard) ? raw.guard : null;
    return {id: raw.id, playerId, cpuId: raw.cpuId, server: raw.server, winner: raw.winner, guard, shots};
  }

  function sanitize(data, playerId) {
    const rules = {}, history = [];
    if (data?.version === 1) {
      for (const context of contexts) {
        const action = data.rules?.[context];
        if (allows(context, action)) rules[context] = action;
      }
      if (Array.isArray(data.history)) {
        const ids = new Set();
        for (const row of data.history) {
          const point = readPoint(row, playerId);
          if (!point || ids.has(point.id)) continue;
          history.push(point);
          ids.add(point.id);
          if (history.length === historyLimit) break;
        }
      }
    }
    return {version: 1, rules, history};
  }

  function browserStorage() {
    try { return globalThis.localStorage; } catch { return null; }
  }

  function create(storage = browserStorage()) {
    const memory = new Map();
    if (typeof storage?.getItem !== "function" || typeof storage?.setItem !== "function") storage = null;
    if (storage && typeof storage.removeItem === "function") {
      const probe = PREFIX + "test." + makeId();
      try {
        storage.setItem(probe, "1");
        storage.removeItem(probe);
      } catch { storage = null; }
    }

    function load(playerId) {
      if (!validId(playerId)) return sanitize(null, playerId);
      if (storage) {
        let value;
        try { value = storage.getItem(PREFIX + playerId); } catch { storage = null; }
        if (storage) {
          let parsed;
          try { parsed = JSON.parse(value); } catch { parsed = null; }
          const data = sanitize(parsed, playerId);
          memory.set(playerId, data);
          return data;
        }
      }
      return memory.get(playerId) || sanitize(null, playerId);
    }

    function save(playerId, data) {
      memory.set(playerId, data);
      if (storage) {
        try { storage.setItem(PREFIX + playerId, JSON.stringify(data)); }
        catch { storage = null; }
      }
    }

    function get(playerId) {
      const result = load(playerId);
      // Return detached snapshots so readers cannot change memory-mode history or rules.
      const {rules, history} = sanitize(result, playerId);
      return {rules, history, storageMode: storage ? "local" : "memory"};
    }

    function setRules(playerId, patch) {
      if (!validId(playerId) || !patch || typeof patch !== "object" || Array.isArray(patch)) return false;
      const entries = Object.entries(patch);
      if (!entries.length || !entries.every(([context, action]) =>
        contexts.includes(context) && (action === null || allows(context, action)))) return false;
      const data = load(playerId);
      for (const [context, action] of entries) {
        if (action === null) delete data.rules[context];
        else data.rules[context] = action;
      }
      save(playerId, data);
      return true;
    }

    function setRule(playerId, context, action) {
      return typeof context === "string" && setRules(playerId, {[context]: action});
    }

    function record(playerId, entry) {
      if (!validId(playerId) || !entry) return false;
      const point = readPoint({...entry, id: makeId()}, playerId);
      if (!point) return false;
      const data = load(playerId);
      data.history.unshift(point);
      data.history.length = Math.min(data.history.length, historyLimit);
      save(playerId, data);
      return true;
    }

    return {get, setRule, setRules, record};
  }

  globalThis.PingPlaybook = { create };
})();
