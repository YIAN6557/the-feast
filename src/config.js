// 几样可以关掉的东西。网址里加 tmp=audio 就临时关掉声音（检查用），intro、touch、perf 也一样。
const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search), off = new Set((q?.get('tmp') || '').split(','));
export const real = k => !off.has(k);
