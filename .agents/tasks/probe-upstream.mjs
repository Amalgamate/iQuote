const t = Date.now();
fetch('http://ollama:11434/api/tags')
  .then((r) => r.json())
  .then((j) => console.log('ollama reachable in', Date.now() - t, 'ms; models:', (j.models || []).map((m) => m.name).join(' | ')))
  .catch((e) => console.log('ollama ERR', e.message, e.cause && e.cause.code));
