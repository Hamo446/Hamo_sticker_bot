module.exports = {
  command: '#ping',
  aliases: ['#سرعة', '#بينج', '#بينغ'],
  handler: async (message, sock, reply) => {
    const start = Date.now();
    await reply('جارٍ قياس السرعة...');
    const ms = Date.now() - start;
    await reply(`السرعة: ${ms} ملّي ثانية`);
  },
};
