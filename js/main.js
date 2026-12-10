// Bootstrap.
import { Game } from './game.js';

function boot() {
  const canvas = document.getElementById('game');
  const bootEl = document.getElementById('boot');
  try {
    const game = new Game(canvas);
    window.OD = game;
    setTimeout(() => {
      bootEl.classList.add('done');
      setTimeout(() => bootEl.remove(), 700);
    }, 260);
  } catch (err) {
    console.error(err);
    const msg = document.getElementById('boot-error');
    msg.textContent = `啟動失敗：${err?.message || err}（需要支援 WebGL 的瀏覽器）`;
    msg.classList.remove('hidden');
    bootEl.classList.add('error');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
