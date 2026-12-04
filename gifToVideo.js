'use strict';

const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const { filepathTemp } = require('./common');

const TIMEOUT = 30_000;

/**
 * يحوّل بفر GIF (أو أي فيديو قصير) إلى MP4 بدون صوت، جاهز للإرسال
 * كملصق متحرك عبر { video, gifPlayback: true }.
 */
async function gifBufferToVideoBuffer(buffer) {
  const input = filepathTemp('reaction_in', '.gif');
  const output = filepathTemp('reaction_out', '.mp4');
  fs.writeFileSync(input, buffer);
  try {
    await new Promise((resolve, reject) => {
      const cmd = ffmpeg(input).outputOptions([
        '-movflags', 'faststart', '-pix_fmt', 'yuv420p',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-an',
      ]).toFormat('mp4');
      let timer = setTimeout(() => {
        reject(new Error('استغرق تحويل الصورة المتحركة وقتًا طويلًا.'));
        cmd.kill('SIGKILL');
      }, TIMEOUT);
      const done = (fn) => (arg) => { clearTimeout(timer); fn(arg); };
      cmd.on('end', done(resolve)).on('error', done(reject)).save(output);
    });
    return fs.readFileSync(output);
  } finally {
    fs.rm(input, { force: true }, () => {});
    fs.rm(output, { force: true }, () => {});
  }
}

module.exports = { gifBufferToVideoBuffer };
