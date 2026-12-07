// DOM heads-up display: score, coins, timer, lives, toasts and the end-of-game panel.
// Text comes from strings.js. Elements are styled in index.html.
import { t } from './strings.js';
import { isPreview, previewLabel } from '/vendor/gb-style.js';

/** "Label : value" (a plain symbol replaces emoji and word in the preview clips, which show no text). */
const chip = (emoji, key, value) =>
  isPreview() ? `${previewLabel(key, '')} ${value}`.trim() : `${emoji} ${t(key)} : ${value}`.trim();

export class Hud {
  constructor(root, onRestart) {
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-chip" data-el="score"></div>
        <div class="hud-chip" data-el="coins"></div>
        <div class="hud-chip" data-el="time"></div>
        <div class="hud-chip" data-el="lives"></div>
      </div>
      <div class="hud-toast" data-el="toast"></div>
      <div class="hud-hint" data-el="hint"></div>
      <div class="hud-end" data-el="end" hidden>
        <div class="hud-end-card">
          <h2 data-el="endTitle"></h2>
          <p data-el="endText"></p>
          <button type="button" data-el="restart"></button>
        </div>
      </div>`;
    this.el = {};
    root.querySelectorAll('[data-el]').forEach((n) => {
      this.el[n.dataset.el] = n;
    });
    this.el.restart.textContent = t('end.restart');
    this.el.restart.addEventListener('click', onRestart);
    this.toastTimer = 0;
    this.hintTimer = 0;
  }

  /** Show / hide the chips according to the rules switched on in the config. */
  update({ values, score, coins, totalCoins, timeLeft, lives }) {
    const show = (el, on, text) => {
      el.style.display = on ? '' : 'none';
      if (on && el.textContent !== text) el.textContent = text;
    };
    show(this.el.score, values.showScore, chip('⭐', 'hud.score', score));
    show(this.el.coins, values.collectCoins, chip('🪙', 'hud.coins', `${coins}/${totalCoins}`));
    show(this.el.time, values.useTimer, chip('⏱️', 'hud.time', Math.ceil(timeLeft)));
    show(
      this.el.lives,
      values.useLives,
      chip('', 'hud.lives', (isPreview() ? '♥' : '❤️').repeat(Math.max(0, lives))),
    );
    this.el.time.classList.toggle('danger', values.useTimer && timeLeft <= 10);
  }

  toast(text, seconds = 2.5) {
    if (isPreview()) return;
    this.el.toast.textContent = text;
    this.el.toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('visible'), seconds * 1000);
  }

  hint(text, seconds = 7) {
    if (isPreview()) return;
    this.el.hint.textContent = text;
    this.el.hint.classList.add('visible');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.el.hint.classList.remove('visible'), seconds * 1000);
  }

  showEnd(title, text) {
    if (isPreview()) return;
    this.el.endTitle.textContent = title;
    this.el.endText.textContent = text;
    this.el.end.hidden = false;
  }

  hideEnd() {
    this.el.end.hidden = true;
  }
}
