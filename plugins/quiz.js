// لعبة تخمين الدولة من علمها: #علم يعرض علمًا، #جواب <الاسم> للإجابة.
// الحالة محفوظة في الذاكرة لكل محادثة على حدة (تُفقد عند إعادة تشغيل البوت).

const FLAGS = [
  { flag: '🇺🇸', country: 'الولايات المتحدة' },
  { flag: '🇬🇧', country: 'المملكة المتحدة' },
  { flag: '🇫🇷', country: 'فرنسا' },
  { flag: '🇩🇪', country: 'المانيا' },
  { flag: '🇨🇦', country: 'كندا' },
  { flag: '🇦🇺', country: 'استراليا' },
  { flag: '🇯🇵', country: 'اليابان' },
  { flag: '🇮🇳', country: 'الهند' },
  { flag: '🇮🇹', country: 'ايطاليا' },
  { flag: '🇪🇸', country: 'اسبانيا' },
  { flag: '🇷🇺', country: 'روسيا' },
  { flag: '🇧🇷', country: 'البرازيل' },
  { flag: '🇨🇳', country: 'الصين' },
  { flag: '🇲🇽', country: 'المكسيك' },
  { flag: '🇿🇦', country: 'جنوب افريقيا' },
  { flag: '🇰🇷', country: 'كوريا' },
  { flag: '🇸🇦', country: 'السعودية' },
  { flag: '🇸🇬', country: 'سنغافورة' },
  { flag: '🇸🇪', country: 'السويد' },
  { flag: '🇨🇭', country: 'سويسرا' },
  { flag: '🇦🇷', country: 'الارجنتين' },
  { flag: '🇪🇬', country: 'مصر' },
  { flag: '🇵🇸', country: 'فلسطين' },
  { flag: '🇯🇴', country: 'الاردن' },
  { flag: '🇱🇧', country: 'لبنان' },
  { flag: '🇲🇦', country: 'المغرب' },
  { flag: '🇹🇷', country: 'تركيا' },
  { flag: '🇸🇩', country: 'السودان' },
  { flag: '🇸🇾', country: 'سوريا' },
  { flag: '🇹🇳', country: 'تونس' },
  { flag: '🇦🇪', country: 'الامارات' },
  { flag: '🇾🇪', country: 'اليمن' },
  { flag: '🇮🇶', country: 'العراق' },
  { flag: '🇰🇼', country: 'الكويت' },
  { flag: '🇱🇾', country: 'ليبيا' },
];

const sessions = new Map(); // chatId -> { index, score }

function shuffled() {
  const arr = [...FLAGS];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

module.exports = {
  command: '#علم',
  aliases: ['#كويز', '#جواب'],
  handler: async (message, sock, reply, isGroup, body) => {
    const chatId = message.key.remoteJid;
    const cmd = body.split(/\s+/, 1)[0].toLowerCase();

    if (cmd === '#جواب') {
      const session = sessions.get(chatId);
      if (!session) return reply('لا توجد لعبة تخمين علم تعمل حاليًا. ابدأ بـ #علم');
      const answer = body.slice(cmd.length).trim();
      const current = session.order[session.index];
      const correct = answer && answer.replace(/^ال/, '') === current.country.replace(/^ال/, '');
      if (correct) {
        session.score++;
        await reply(`إجابتك "${answer}" صحيحة! 🎉`);
      } else {
        await reply(`الإجابة "${answer || ''}" خطأ، الصحيح هو: ${current.country}`);
      }
      session.index++;
      if (session.index >= session.order.length) {
        await reply(`انتهت اللعبة، درجاتك النهائية: ${session.score}/${session.order.length}`);
        sessions.delete(chatId);
        return;
      }
      const next = session.order[session.index];
      return reply(`لأي دولة هذا العلم؟ ${next.flag}`);
    }

    // #علم: يبدأ لعبة جديدة لهذه المحادثة
    const order = shuffled();
    sessions.set(chatId, { order, index: 0, score: 0 });
    return reply(`لأي دولة هذا العلم؟ ${order[0].flag}\n(أجب بـ: #جواب اسم الدولة)`);
  },
};
