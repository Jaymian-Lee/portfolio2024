// Input module lives outside the public source tree. No answer strings are shipped.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { groups } = await import(pathToFileURL(process.argv[2]));
const compiled = groups.map((group) =>
  group.map(({ id, title, sub, tag, answers }) => {
    const names = new Map();
    const digests = {};
    for (const [key, { name, detail, tier }] of answers) {
      const digest = createHash('sha256')
        .update(id + ':' + key)
        .digest('base64url');
      if (!names.has(name)) names.set(name, names.size);
      const fact = detail.match(/^(?:[0-9.]+ inwoners|Nummer [0-9]+ in 2025)/)?.[0] || '';
      digests[digest] = [tier, names.get(name), fact];
    }
    return { id, title, sub, tag, digests };
  }),
);
writeFileSync('backend/polderhop/questions.json', JSON.stringify(compiled));
