export function validateOutputFilename(name: string, defaultName = 'export'): string {
  const trimmed = name.trim().replace(/[^A-Za-z0-9._ -]/g, '_').replace(/^[. ]+|[. ]+$/g, '');
  if (!trimmed || trimmed === '.' || trimmed === '..') return defaultName;
  return trimmed.slice(0, 181);
}
