// Character-set config: resolve the active set, sheet layout, and sprite URLs.
// Adding a folder under /static/characters/<name>/ plus a config entry is enough to swap sets.

export const DEFAULT_CHARACTERS = {
  characterSet: "default",
  sheet: {
    frameWidth: 320,
    frameHeight: 416,
    columns: 3,
    rows: 2,
    poses: { idle: 0, side: 1, walk1: 2, walk2: 3, jump: 4, peek: 5 },
    layout: [["idle", "side", "walk1"], ["walk2", "jump", "peek"]],
  },
  characters: {
    a: { id: "red-m", label: "Red M" },
    b: { id: "green-l", label: "Green L" },
  },
  sets: {
    default: {
      base: "/static/characters/default/",
      a: "red-m.png",
      b: "green-l.png",
    },
  },
};

const POSE_ORDER = ["idle", "side", "walk1", "walk2", "jump", "peek"];

function joinUrl(base, file) {
  const b = String(base || "").replace(/\/?$/, "/");
  return b + String(file || "").replace(/^\//, "");
}

export function resolveCharacters(cfg = DEFAULT_CHARACTERS) {
  const src = cfg && typeof cfg === "object" ? cfg : DEFAULT_CHARACTERS;
  const sets = src.sets && typeof src.sets === "object" ? src.sets : DEFAULT_CHARACTERS.sets;
  const setName = (src.characterSet && sets[src.characterSet]) ? src.characterSet
    : (sets.default ? "default" : Object.keys(sets)[0]);
  const set = sets[setName] || DEFAULT_CHARACTERS.sets.default;
  const sheet = { ...DEFAULT_CHARACTERS.sheet, ...(src.sheet || {}), ...(set.sheet || {}) };
  const poses = { ...DEFAULT_CHARACTERS.sheet.poses, ...(sheet.poses || {}) };
  const labels = {
    a: (src.characters && src.characters.a && src.characters.a.label) || "Red M",
    b: (src.characters && src.characters.b && src.characters.b.label) || "Green L",
  };
  return {
    setName,
    sheet: { ...sheet, poses },
    labels,
    sheets: {
      a: joinUrl(set.base, set.a || "red-m.png"),
      b: joinUrl(set.base, set.b || "green-l.png"),
    },
  };
}

export function poseIndex(chars, pose) {
  const poses = (chars && chars.sheet && chars.sheet.poses) || DEFAULT_CHARACTERS.sheet.poses;
  if (typeof poses[pose] === "number") return poses[pose];
  const fallback = POSE_ORDER.indexOf(pose);
  return fallback < 0 ? 0 : fallback;
}

export function spriteStyle(chars, who, pose) {
  const sheet = chars.sheet;
  const idx = poseIndex(chars, pose);
  const cols = sheet.columns || 3;
  const rows = sheet.rows || 2;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const url = chars.sheets[who];
  return `--sheet:url('${url}');--col:${col};--row:${row};--cols:${cols};--rows:${rows}`;
}
