// DOM heads-up display of the race: lap, chrono, best lap, score, time left, the start countdown,
// the wrong-way arrow, toasts and the end-of-race panel. Text comes from strings.js; the
// elements are styled in index.html.
import { t, formatTime } from './strings.js';
import { isPreview, previewLabel } from '/vendor/gb-style.js';

/** "Label : value" (a plain symbol replaces emoji and word in the preview clips, which show no text). */
const chip = (emoji, key, value, labelKey = key) =>
  isPreview()
    ? `${previewLabel(key, '')} ${value}`.trim()
    : `${emoji} ${t(labelKey)} : ${value}`.trim();

export class Hud {
  constructor(root, onRestart) {
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-chip" data-el="lap"></div>
        <div class="hud-chip" data-el="chrono"></div>
        <div class="hud-chip" data-el="best"></div>
        <div class="hud-chip" data-el="score"></div>
        <div class="hud-chip" data-el="time"></div>
      </div>
      <div class="hud-countdown" data-el="countdown"></div>
      <div class="hud-wrong" data-el="wrong" hidden>⟲</div>
      <div class="hud-toast" data-el="toast"></div>
      <div class="hud-hint" data-el="hint"></div>
      <div class="hud-end" data-el="end" hidden>
        <div class="hud-end-card">
          <h2 data-el="endTitle"></h2>
          <p data-el="endText"></p>
          <p class="hud-record" data-el="endRecord" hidden></p>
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
  update({ values, race, score, timeLeft }) {
    const show = (el, on, text) => {
      el.style.display = on ? '' : 'none';
      if (on && el.textContent !== text) el.textContent = text;
    };
    show(
      this.el.lap,
      true,
      isPreview() ? `${race.lap}/${race.laps}` : `🏁 ${t('hud.lap')} ${race.lap}/${race.laps}`,
    );
    show(this.el.chrono, !isPreview(), chip('⏱️', 'hud.time', formatTime(race.totalTime)));
    show(
      this.el.best,
      !isPreview() && race.bestLap !== null,
      chip('🏆', 'hud.best', formatTime(race.bestLap)),
    );
    show(this.el.score, values.showScore, chip('⭐', 'hud.score', score));
    show(
      this.el.time,
      values.useTimer,
      chip('⏳', 'hud.time', Math.ceil(timeLeft), 'hud.timeLeft'),
    );
    this.el.time.classList.toggle('danger', values.useTimer && timeLeft <= 10);
    this.el.wrong.hidden = !race.wrongWay;
  }

  /** The big 3, 2, 1, GO (an empty text hides it). */
  countdown(text) {
    if (this.el.countdown.textContent !== text) this.el.countdown.textContent = text;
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

  showEnd(title, text, record = '') {
    if (isPreview()) return;
    this.el.endTitle.textContent = title;
    this.el.endText.textContent = text;
    this.el.endRecord.textContent = record;
    this.el.endRecord.hidden = !record;
    this.el.end.hidden = false;
  }

  hideEnd() {
    this.el.end.hidden = true;
  }
}
