const $ = (selector) => {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);
  return el;
};

const emojis = [
  {char: '😀', name: '开心', words: ['哈哈', '开心', '棒', '成功', '笑', '爽', '终于', '好耶']},
  {char: '🥳', name: '庆祝', words: ['庆祝', '生日', '派对', '礼物', '赢', '惊喜']},
  {char: '😴', name: '困倦', words: ['困', '睡', '熬夜', '疲惫', '累', '床', '想睡', '打瞌睡']},
  {char: '🤔', name: '思考', words: ['想', '决定', '问题', '纠结', '研究', '为什么', '困惑']},
  {char: '😤', name: '烦躁', words: ['烦', '生气', '气', '无语', '堵', '讨厌']},
  {char: '🥺', name: '委屈', words: ['难过', '委屈', '哭', '求', '可怜', '想念', '想哭', '不开心']},
  {char: '😎', name: '酷', words: ['酷', '帅', '搞定', '简单', '牛', '潇洒']},
  {char: '🤯', name: '震惊', words: ['震惊', '天啊', '居然', '没想到', '爆炸', '离谱']}
];

// Ignore only the matching occurrence inside a known expression.
// A later "生气" in "天气真热，我好生气" still counts.
const ignored = new Map(Object.entries({
  '气': ['天气', '空气', '气温', '气象', '气候', '语气', '气氛', '运气', '勇气', '人气', '氧气', '力气', '客气', '没生气', '不生气', '没有生气'],
  '生气': ['没生气', '不生气', '没有生气'],
  '累': ['累计', '累积', '积累', '不累', '没那么累'],
  '困': ['困难', '困惑', '困境', '贫困', '不困'],
  '牛': ['牛奶', '牛肉', '奶牛', '蜗牛', '牛仔'],
  '求': ['需求', '要求', '求职', '求和', '请求', '追求'],
  '棒': ['棒球', '棒棒糖'],
  '开心': ['不开心', '没那么开心'],
  '烦': ['不烦', '麻烦你']
}));

function ignoredAt(clue, word, pos) {
  const contexts = ignored.get(word);
  if (!contexts) return false;
  return contexts.some(context => {
    // Repeated characters, for example both occurrences of 棒 in 棒棒糖.
    for (let off = context.indexOf(word); off >= 0; off = context.indexOf(word, off + 1)) {
      if (pos >= off && clue.startsWith(context, pos - off)) return true;
    }
    return false;
  });
}

function rankGuesses(clue) {
  // Each keyword consists of BMP characters. Keep the original UTF-16 offsets
  // for slicing the clue, including when it contains emoji or combining marks.
  return emojis.map((emoji, index) => {
    const matched = new Set();
    const keywords = [];
    for (const word of emoji.words) {
      let found = false;
      for (let pos = clue.indexOf(word); pos >= 0; pos = clue.indexOf(word, pos + 1)) {
        if (ignoredAt(clue, word, pos)) continue;
        found = true;
        for (let i = pos; i < pos + word.length; i++) matched.add(i);
      }
      if (found) keywords.push(word);
    }
    const ranges = [];
    for (const i of [...matched].sort((a, b) => a - b)) {
      const last = ranges[ranges.length - 1];
      if (last && last[1] === i) last[1]++;
      else ranges.push([i, i + 1]);
    }
    return { index, score: matched.size, keywords, ranges };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
}

function explainGuess(clue) {
  const [first, second] = rankGuesses(clue);
  const { index, score, keywords } = first;
  return { index, score, keywords, tied: score > 0 && second.score === score };
}

function analyze(clue) {
  return explainGuess(clue).index;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { analyze, emojis, explainGuess, rankGuesses };
}

let selected = null;
let rounds = 0;
let wins = 0;

if (typeof document !== 'undefined') {
  const grid = $('#emojiGrid');
  const readButton = $('#read');
  const clue = $('#clue');
  const reason = $('#reason');
  const evidence = $('#evidence');
  const highlight = $('#highlight');
  const ranking = $('#ranking');
  let lastRound = null;
  let matchedRounds = 0;
  let matchedWins = 0;

  function clearGuess() {
    $('#guess').textContent = '？';
    reason.textContent = '';
    evidence.hidden = true;
    evidence.open = false;
    highlight.replaceChildren();
    ranking.replaceChildren();
  }

  function sameRound() {
    return lastRound !== null && selected === lastRound.selected && clue.value.trim() === lastRound.clue;
  }

  function prepareRound() {
    if (selected === null) return;
    if (sameRound()) {
      if (!readButton.disabled) showGuess(lastRound);
      return;
    }
    clearGuess();
    $('#message').textContent = '秘密已锁定，可以开始读心了。';
    readButton.disabled = false;
  }
  clue.addEventListener('input', prepareRound);
  clue.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    readButton.click();
  });

  emojis.forEach((emoji, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'emoji-choice';
    button.textContent = emoji.char;
    button.title = emoji.name;
    button.setAttribute('aria-label', emoji.name);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      if (selected === index) return;
      selected = index;
      document.querySelectorAll('.emoji-choice').forEach((item, i) => {
        const on = i === index;
        item.classList.toggle('selected', on);
        item.setAttribute('aria-pressed', String(on));
      });
      prepareRound();
    });
    grid.append(button);
  });

  function updateScore() {
    $('#score').textContent = `${wins} / ${rounds}`;
    $('#matched-score').textContent = rounds
      ? `有关键词的轮次猜中 ${matchedWins} / ${matchedRounds} · 默认猜测 ${rounds - matchedRounds} 次`
      : '';
  }

  function showGuess(round) {
    const [best, second] = round.ranking;
    const { index, score, keywords, ranges } = best;
    const tied = score > 0 && score === second.score;
    const hit = index === selected;
    readButton.disabled = true;
    $('#guess').textContent = emojis[index].char;
    $('#message').textContent = hit ? `猜中了！你现在的气场确实是「${emojis[selected].name}」。` : `差一点！你心里的答案是 ${emojis[selected].char}「${emojis[selected].name}」。`;
    reason.textContent = score
      ? `命中「${keywords.join('」「')}」，共覆盖 ${score} 个字。${tied ? '得分相同，按表情顺序选择。' : ''}`
      : '没有匹配的关键词，默认猜第一个表情。';
    evidence.hidden = score === 0;
    highlight.replaceChildren();
    ranking.replaceChildren();
    if (!score) return;
    let pos = 0;
    for (const [start, end] of ranges) {
      const mark = document.createElement('mark');
      mark.textContent = round.clue.slice(start, end);
      highlight.append(round.clue.slice(pos, start), mark);
      pos = end;
    }
    highlight.append(round.clue.slice(pos));
    for (const item of round.ranking) {
      if (!item.score) break;
      const emoji = emojis[item.index];
      const row = document.createElement('li');
      const label = tied && item.score === score ? '并列 · ' : '';
      row.textContent = `${label}${emoji.char} ${emoji.name} · ${item.score} 字 · ${item.keywords.join('、')}`;
      ranking.append(row);
    }
  }

  readButton.addEventListener('click', () => {
    if (readButton.disabled || selected === null || sameRound()) return;
    const text = clue.value.trim();
    lastRound = { selected, clue: text, ranking: rankGuesses(text) };
    const best = lastRound.ranking[0];
    rounds++;
    if (best.index === selected) wins++;
    if (best.score) {
      matchedRounds++;
      if (best.index === selected) matchedWins++;
    }
    showGuess(lastRound);
    updateScore();
  });

  $('#reset').addEventListener('click', () => {
    selected = null;
    rounds = 0;
    wins = 0;
    document.querySelectorAll('.emoji-choice').forEach((item) => {
      item.classList.remove('selected');
      item.setAttribute('aria-pressed', 'false');
    });
    readButton.disabled = true;
    lastRound = null;
    matchedWins = matchedRounds = 0;
    clearGuess();
    $('#message').textContent = '先选择一个秘密表情，读心雷达才会启动。';
    clue.value = '';
    updateScore();
    grid.firstElementChild.focus();
  });
}
