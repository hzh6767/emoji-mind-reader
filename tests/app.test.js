const { analyze, emojis, explainGuess, rankGuesses } = require('../app.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    console.error(err.message);
    process.exit(1);
  }
}

test('analyze returns valid emoji index', () => {
  const result = analyze('开心哈哈');
  assert(result >= 0 && result < emojis.length, 'Index out of range');
});

test('analyze matches 开心 emoji for happy keywords', () => {
  const result = analyze('哈哈真开心');
  const emoji = emojis[result];
  assert(emoji.name === '开心', `Expected 开心, got ${emoji.name}`);
});

test('analyze matches 困倦 emoji for tired keywords', () => {
  const result = analyze('好累好困想睡觉');
  const emoji = emojis[result];
  assert(emoji.name === '困倦', `Expected 困倦, got ${emoji.name}`);
});

test('analyze matches 烦躁 emoji for annoyed keywords', () => {
  const result = analyze('真烦真生气');
  const emoji = emojis[result];
  assert(emoji.name === '烦躁', `Expected 烦躁, got ${emoji.name}`);
});

test('analyze returns a deterministic fallback index for an empty clue', () => {
  const result = analyze('');
  assert(result >= 0 && result < emojis.length, 'Index out of range');
});

test('analyze returns a deterministic fallback index for a short clue', () => {
  const result = analyze('x');
  assert(result >= 0 && result < emojis.length, 'Index out of range');
});

test('analyze returns a deterministic fallback index for no matching keywords', () => {
  const result = analyze('这是一段没有情绪词的普通文字');
  assert(result >= 0 && result < emojis.length, 'Index out of range');
});

test('analyze matches single-character keyword 累', () => {
  const result = analyze('累');
  assert(emojis[result].name === '困倦', `Expected 困倦, got ${emojis[result].name}`);
});

test('analyze prefers longer keyword 想念 over substring 想', () => {
  const result = analyze('想念');
  assert(emojis[result].name === '委屈', `Expected 委屈, got ${emojis[result].name}`);
});

test('analyze prefers longer keyword 没想到 over substring 想', () => {
  const result = analyze('没想到');
  assert(emojis[result].name === '震惊', `Expected 震惊, got ${emojis[result].name}`);
});

test('emojis array has 8 entries', () => {
  assert(emojis.length === 8, `Expected 8 emojis, got ${emojis.length}`);
});

test('each emoji has required fields', () => {
  emojis.forEach((emoji, i) => {
    assert(emoji.char, `Emoji ${i} missing char`);
    assert(emoji.name, `Emoji ${i} missing name`);
    assert(Array.isArray(emoji.words), `Emoji ${i} missing words array`);
    assert(emoji.words.length > 0, `Emoji ${i} has empty words array`);
  });
});

test('analyze is deterministic (no random fallback)', () => {
  assert.strictEqual(analyze(''), 0, 'empty clue should fall back to index 0');
  for (let i = 0; i < 50; i++) {
    assert.strictEqual(analyze(''), 0, 'empty clue result drifted between calls');
    assert.strictEqual(analyze('这是一段没有情绪词的普通文字'), 0, 'no-match clue result drifted between calls');
  }
});

test('overlapping keywords do not double-count (气 within 生气)', () => {
  // 开心(哈哈=2) must tie-beat 烦躁, whose 生气(2)+气(1) overlap on one character.
  const result = analyze('哈哈生气');
  assert(emojis[result].name === '开心', `Expected 开心, got ${emojis[result].name}`);
});

test('explainGuess shows only the matching terms and counts each position once', () => {
  const guess = explainGuess('生气生气');
  assert.deepStrictEqual(guess, {index: 4, score: 4, keywords: ['生气', '气'], tied: false});
  assert.strictEqual(guess.index, analyze('生气生气'));
  assert.deepStrictEqual(explainGuess('哈哈生气'), {index: 0, score: 2, keywords: ['哈哈'], tied: true});
  assert.deepStrictEqual(explainGuess(''), {index: 0, score: 0, keywords: [], tied: false});
});

test('ordinary phrases do not leak isolated emotion words into scores', () => {
  for (const clue of ['天气和空气', '勇气与运气', '气温很低', '语气客气', '气象人气', '氧气与力气',
    '累计积累', '累积', '不累也不困', '困难与困境', '牛奶蜗牛', '奶牛牛肉', '棒棒糖和棒球',
    '要求和需求', '求职请求', '不生气', '没有生气', '没生气', '不烦', '麻烦你']) {
    assert.strictEqual(explainGuess(clue).score, 0, clue);
  }
});

test('qualifiers affect only their own occurrence in the clue', () => {
  assert.deepStrictEqual(rankGuesses('天气真热，我好生气')[0].ranges, [[7, 9]]);
  assert.strictEqual(explainGuess('不累，后来又累了').score, 1);
  assert.strictEqual(explainGuess('不开心').index, 5);
  assert.strictEqual(explainGuess('想哭').index, 5);
  assert.strictEqual(explainGuess('想睡').index, 2);
  assert.strictEqual(explainGuess('困惑').index, 3);
  assert.strictEqual(explainGuess('棒棒糖真棒').score, 1);
});

test('rankings account for all ties and keep UTF-16 offsets for rendering', () => {
  const clue = '🧑🏽‍🎨哈哈\n生气';
  const rows = rankGuesses(clue);
  assert.strictEqual(rows.length, emojis.length);
  assert.deepStrictEqual(rows.slice(0, 2).map(row => row.index), [0, 4]);
  assert.strictEqual(clue.slice(...rows[0].ranges[0]), '哈哈');
  assert.strictEqual(clue.slice(...rows[1].ranges[0]), '生气');
  assert.deepStrictEqual(rankGuesses('哈哈哈🦉哈哈')[0].ranges, [[0, 3], [5, 7]]);
  assert.deepStrictEqual(rankGuesses('')[0].ranges, []);
});

test('all keyword pairs produce consistent sorted scores and disjoint highlights', () => {
  const terms = emojis.flatMap(e => e.words);
  for (const a of terms) for (const b of terms) {
    const clue = a + '🪴' + b;
    const rows = rankGuesses(clue);
    assert.strictEqual(rows[0].index, analyze(clue));
    rows.forEach((row, i) => {
      if (i) {
        const prev = rows[i - 1];
        assert(prev.score > row.score || (prev.score === row.score && prev.index < row.index));
      }
      let end = -1;
      let size = 0;
      for (const [start, stop] of row.ranges) {
        assert(start > end && stop > start && stop <= clue.length);
        assert(!clue.slice(start, stop).includes('🪴'));
        size += stop - start;
        end = stop;
      }
      assert.strictEqual(size, row.score);
    });
  }
});

test('README documents the test command', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  assert(readme.includes('npm test'), 'README does not mention `npm test`');
});
console.log('\nAll tests passed!');
