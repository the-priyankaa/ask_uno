const fs = require('fs');
const raw = fs.readFileSync(__dirname + '/data/knowledge.txt', 'utf8');
const chunks = raw.split(/\n(?=#{2,3} |Question: )/).map(s => s.trim()).filter(s => s.includes('\n') && !s.startsWith('## Questions'));
const stop = new Set('the a an is are do does you your i we our my me can will to of for and or in on it what how with be have'.split(' '));
const words = s => (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !stop.has(w)).map(w => w.replace(/s$/, '').slice(0, 6));
const index = chunks.map(text => ({ text, head: new Set(words(text.split('\n')[0])), all: new Set(words(text)) }));
exports.retrieve = (query, n = 5) => {
  const q = [...new Set(words(query))];
  return index.map(c => ({ c, s: q.reduce((t, w) => t + (c.head.has(w) ? 3 : c.all.has(w) ? 1 : 0), 0) }))
    .filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, n).map(x => x.c.text).join('\n\n');
};
exports.answer = q => raw.split(`Question: ${q}`)[1]?.match(/Answer: (.*)/)?.[1];
