// Legge da stdin i lavori di un'esecuzione di mac.yml e decide se l'app si può pubblicare.
import { pathToFileURL } from 'node:url';

export function verdict(jobs) {
  const find = (os) => jobs.find((job) => job.name === `update (${os})`);
  const intel = find('macos-15-intel');
  const apple = find('macos-latest');
  if (intel?.conclusion !== 'success') return { ok: false, message: 'La prova su Mac Intel non è riuscita.' };
  if (apple?.conclusion === 'success') return { ok: true, message: 'Provata su Mac Intel e Apple.' };
  const neverStarted = apple?.conclusion === 'cancelled' && !apple.runner_name && !apple.steps?.length;
  if (neverStarted) return { ok: true, warning: true, message: 'Provata solo su Mac Intel: GitHub non aveva Mac Apple liberi.' };
  return { ok: false, message: 'La prova su Mac Apple non è riuscita.' };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  const { ok, warning, message } = verdict(JSON.parse(text).jobs);
  console.log(`${ok ? (warning ? '::warning::' : '') : '::error::'}${message}`);
  process.exit(ok ? 0 : 1);
}
