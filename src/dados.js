// Formato do registro de treinos e a junção de alterações feitas em lugares diferentes
// (este aparelho, outro aparelho ou o widget do iPhone).

const DEFAULT_TARGET = { target: 5, effectiveFrom: '0000-01-01', lockedUntil: null };

export function normalizar(saved) {
  const source = saved && typeof saved === 'object' ? saved : {};
  const weeklyTarget = Number.isInteger(source.weeklyTarget) ? Math.min(5, Math.max(1, source.weeklyTarget)) : 5;
  const storedHistory = Array.isArray(source.weeklyTargetHistory)
    ? source.weeklyTargetHistory.filter((setting) => setting && Number.isInteger(setting.target) && typeof setting.effectiveFrom === 'string')
    : [];
  const days = (list) => (Array.isArray(list) ? [...new Set(list.filter((key) => typeof key === 'string'))].sort() : []);
  return {
    workouts: days(source.workouts),
    shieldUses: days(source.shieldUses),
    streakFreezes: days(source.streakFreezes),
    timerByDay: source.timerByDay && typeof source.timerByDay === 'object' ? source.timerByDay : {},
    activeTimer: source.activeTimer && Number.isFinite(source.activeTimer.startedAt) ? source.activeTimer : null,
    pendingTimer: Number.isFinite(source.pendingTimer) ? Math.max(0, source.pendingTimer) : 0,
    weeklyTarget,
    weeklyTargetHistory: storedHistory.length ? storedHistory : [{ ...DEFAULT_TARGET, target: weeklyTarget }],
  };
}

// Texto com as chaves em ordem: o banco devolve os campos em outra ordem.
const canonico = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonico).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonico(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};
export const iguais = (a, b) => canonico(a) === canonico(b);

const juntarDias = (base, local, remote) => {
  const result = new Set(remote);
  local.forEach((key) => { if (!base.includes(key)) result.add(key); });
  base.forEach((key) => { if (!local.includes(key)) result.delete(key); });
  return [...result].sort();
};

const juntarTempos = (base, local, remote) => {
  const result = { ...remote };
  new Set([...Object.keys(base), ...Object.keys(local)]).forEach((key) => {
    if (base[key] === local[key]) return;
    if (local[key] === undefined) delete result[key];
    else result[key] = local[key];
  });
  return result;
};

const juntarMetas = (local, remote) => {
  const known = new Map();
  [...remote, ...local].forEach((setting) => known.set(canonico(setting), setting));
  const all = [...known.values()];
  const saved = all.filter((setting) => setting.savedAt);
  const initial = remote.find((setting) => !setting.savedAt) || all.find((setting) => !setting.savedAt);
  saved.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  return [...(initial ? [initial] : []), ...saved];
};

// `base` é o último estado que este aparelho e o banco tinham em comum.
export function juntar(base, local, remote) {
  const choose = (field) => (iguais(base[field], local[field]) ? remote[field] : local[field]);
  const weeklyTargetHistory = juntarMetas(local.weeklyTargetHistory, remote.weeklyTargetHistory);
  return normalizar({
    workouts: juntarDias(base.workouts, local.workouts, remote.workouts),
    shieldUses: juntarDias(base.shieldUses, local.shieldUses, remote.shieldUses),
    streakFreezes: juntarDias(base.streakFreezes, local.streakFreezes, remote.streakFreezes),
    timerByDay: juntarTempos(base.timerByDay, local.timerByDay, remote.timerByDay),
    activeTimer: choose('activeTimer'),
    pendingTimer: choose('pendingTimer'),
    weeklyTarget: weeklyTargetHistory[weeklyTargetHistory.length - 1].target,
    weeklyTargetHistory,
  });
}
