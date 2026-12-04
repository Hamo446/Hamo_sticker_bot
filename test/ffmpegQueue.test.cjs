
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');

// Simula FFmpeg sin ejecutar procesos reales.
const originalExecFile = childProcess.execFile;
const pending = [];

childProcess.execFile = (file, args, options, callback) => {
  pending.push({ file, args, callback });
  return { kill() {} };
};

const queue = require('../utils/ffmpegQueue');
const state = global.__ffmpegQueue;

test('الطابور يحدّ العمليات ويعطي الأولوية للمهام العاجلة ويرفض الزائد', async () => {
  state.active = 0;
  state.waiting.length = 0;

  const results = [];
  const launch = (name, urgent = false) => {
    const run = () => queue.execFfmpeg('fake-ffmpeg', [name], (err) => {
      results.push({ name, error: err || null });
    });

    if (urgent) queue.runWithPriority(run);
    else run();
  };

  try {
    // Ocupa los 3 puestos activos.
    launch('activo-1');
    launch('activo-2');
    launch('activo-3');

    await new Promise(setImmediate);
    assert.equal(pending.length, 3);
    assert.equal(state.active, 3);

    // Llena los 30 puestos de espera.
    for (let i = 0; i < 30; i++) {
      launch(`normal-${i}`);
    }

    // Un trabajo urgente también debe respetar el límite.
    launch('urgente', true);

    await new Promise(setImmediate);

    assert.equal(state.waiting.length, 30);
    assert.equal(results.length, 1);
    assert.equal(results[0].name, 'urgente');
    assert.ok(results[0].error);

    // Libera un proceso y comprueba que el urgente va primero.
    pending[0].callback(null, '', '');
    await new Promise(setImmediate);

    assert.equal(pending.length, 4);
    assert.equal(pending[3].args[0], 'normal-0');

    // Libera los procesos restantes para evitar dejar la cola ocupada.
    while (pending.length) {
      const item = pending.shift();
      item.callback(null, '', '');
      await new Promise(setImmediate);
    }

    assert.equal(state.active, 0);
    assert.equal(state.waiting.length, 0);
  } finally {
    childProcess.execFile = originalExecFile;
  }
});
