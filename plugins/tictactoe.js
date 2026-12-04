// لعبة إكس-أو: #اكس يبدأ/ينضم إلى جولة في هذه المحادثة، #1 إلى #9 لوضع العلامة
// في الخانة المقابلة، #مغادره لإلغاء جولة جارية.
// حالة كل جولة محفوظة في الذاكرة لكل محادثة على حدة (تُفقد عند إعادة تشغيل البوت).

const WINS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const MARK = { X: '❌', O: '⭕' };
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

const games = new Map(); // chatId -> { board, playerX, playerO, turn, state }

function render(board) {
  const cells = board.map((v, i) => (v ? MARK[v] : NUM[i]));
  return [cells.slice(0, 3).join(' '), cells.slice(3, 6).join(' '), cells.slice(6).join(' ')].join('\n');
}

function winner(board) {
  for (const [a, b, c] of WINS) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'tie' : null;
}

module.exports = {
  command: '#اكس',
  aliases: ['#مغادره', '#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8', '#9'],
  handler: async (message, sock, reply, isGroup, body) => {
    const chatId = message.key.remoteJid;
    const senderId = (message.key.participant || chatId).replace(/:\d+@/, '@');
    const cmd = body.split(/\s+/, 1)[0].toLowerCase();
    const game = games.get(chatId);

    if (cmd === '#مغادره') {
      if (!game) return reply('لا توجد جولة جارية لإلغائها.');
      if (![game.playerX, game.playerO].includes(senderId)) {
        return reply('فقط أحد اللاعبين يستطيع إلغاء هذه الجولة.');
      }
      games.delete(chatId);
      return reply('تم إلغاء الجولة.');
    }

    if (cmd === '#اكس') {
      if (game && [game.playerX, game.playerO].includes(senderId)) {
        return reply('أنت تلعب جولة بالفعل في هذه المحادثة.');
      }
      if (game && game.state === 'WAITING') {
        game.playerO = senderId;
        game.state = 'PLAYING';
        return sock.sendMessage(chatId, {
          text: `بدأت الجولة!\nدور: @${game.turn === 'X' ? game.playerX.split('@')[0] : game.playerO.split('@')[0]}\n${render(game.board)}`,
          mentions: [game.playerX, game.playerO],
        });
      }
      games.set(chatId, { board: Array(9).fill(null), playerX: senderId, playerO: null, turn: 'X', state: 'WAITING' });
      return reply('بانتظار لاعب آخر، اكتب #اكس للمشاركة.');
    }

    // حركة برقم 1-9
    const n = Number(cmd.slice(1));
    if (!Number.isInteger(n) || n < 1 || n > 9) return; // ليس أمرًا تابعًا لهذا الملف
    if (!game || game.state !== 'PLAYING') return reply('لا توجد جولة جارية، ابدأ بـ #اكس');
    const mySymbol = senderId === game.playerX ? 'X' : senderId === game.playerO ? 'O' : null;
    if (!mySymbol) return; // ليس أحد اللاعبين، تجاهل
    if (mySymbol !== game.turn) return reply('ليس دورك الآن.');
    const idx = n - 1;
    if (game.board[idx]) return reply('هذه الخانة محجوزة بالفعل.');

    game.board[idx] = mySymbol;
    const result = winner(game.board);
    if (result === 'tie') {
      games.delete(chatId);
      return sock.sendMessage(chatId, {
        text: `تعادل!\n${render(game.board)}`,
        mentions: [game.playerX, game.playerO],
      });
    }
    if (result) {
      const winnerId = result === 'X' ? game.playerX : game.playerO;
      games.delete(chatId);
      return sock.sendMessage(chatId, {
        text: `فاز @${winnerId.split('@')[0]} 🎖️\n${render(game.board)}`,
        mentions: [game.playerX, game.playerO],
      });
    }
    game.turn = game.turn === 'X' ? 'O' : 'X';
    const nextId = game.turn === 'X' ? game.playerX : game.playerO;
    return sock.sendMessage(chatId, {
      text: `دور: @${nextId.split('@')[0]}\n${render(game.board)}`,
      mentions: [game.playerX, game.playerO],
    });
  },
};
