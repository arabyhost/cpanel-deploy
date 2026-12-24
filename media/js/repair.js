/**
 * @copyright  (C) 2026 ArabyHost <https://arabyhost.com>
 * @license    GNU General Public License version 2 or later; see LICENSE
 */

const page = document.getElementById('ahtr');
const SHOWN = 200;
const AT_ONCE = 50;

const say = (key, ...values) => values.reduce((text, value) => text.replace(/%[sd]/, value), Joomla.Text._(`COM_ARABYHOSTTEXTREPAIR_${key}`));

const ask = async (task, data = {}) => {
  const body = new FormData();
  Object.entries({ task: `repair.${task}`, [Joomla.getOptions('csrf.token')]: 1, ...data }).forEach(([name, value]) => body.append(name, value));
  const response = await fetch('index.php?option=com_arabyhosttextrepair&format=json', { method: 'POST', body });
  const answer = await response.json().catch(() => null);
  if (!answer?.success) throw new Error(answer?.message || `HTTP ${response.status}`);
  return answer.data;
};

if (page?.querySelector('[data-do=scan]')) {
  const state = page.querySelector('.ahtr-state');
  const work = page.querySelector('.ahtr-work');
  const bar = page.querySelector('progress');
  const result = page.querySelector('.ahtr-found');
  const rows = result.querySelector('tbody');
  const rest = result.querySelector('.ahtr-rest');
  const missed = result.querySelector('.ahtr-missed');
  const all = result.querySelector('[data-do=all]');
  let found = [];

  const busy = (on) => {
    page.querySelectorAll('button, input').forEach((control) => { control.disabled = on; });
    work.hidden = !on;
    bar.value = 0;
  };

  /** One thing at a time, and a failure is said on the page. */
  const during = async (job) => {
    busy(true);
    try {
      await job();
    } catch (error) {
      state.textContent = say('FAILED', error.message);
    } finally {
      busy(false);
    }
  };

  const element = (name, text = '', attributes = {}) => {
    const made = document.createElement(name);
    made.textContent = text;
    Object.entries(attributes).forEach(([key, value]) => made.setAttribute(key, value));
    return made;
  };

  const row = (item, i) => {
    const line = element('tr');
    const place = element('th', '', { scope: 'row' });
    const box = element('input', '', { type: 'checkbox', class: 'form-check-input', 'data-item': i, 'aria-label': say('CHOOSE', item.title || item.table) });
    box.checked = item.sure;
    const choice = element('td');
    choice.append(box);
    place.append(element('bdi', item.title), element('small', `${item.table} ${Object.values(item.key).join('-')}, ${item.field}`, { dir: 'ltr' }));
    if (!item.sure) place.append(element('span', say('SURE_NOT'), { class: 'badge bg-warning text-dark ahtr-doubt' }));
    const before = element('td');
    before.append(element('bdi', item.before, { class: 'ahtr-before' }));
    const after = element('td');
    after.append(element('bdi', item.after));
    line.append(choice, place, before, after);
    return line;
  };

  const show = () => {
    rows.replaceChildren(...found.slice(0, SHOWN).map(row));
    missed.replaceChildren();
    all.checked = found.every((item) => item.sure);
    rest.hidden = found.length <= SHOWN;
    rest.textContent = say('FOUND_MORE', SHOWN, found.length);
    result.hidden = !found.length;
  };

  const scan = async () => {
    found = [];
    state.textContent = say('LOOKING');
    for (let at = { table: 0, row: 0, done: false }; !at.done;) {
      at = await ask('scan', { table: at.table, row: at.row });
      found.push(...at.found);
      bar.value = at.table / at.tables;
    }
    show();
    state.textContent = found.length ? say('FOUND', found.length) : say('ALL_GOOD');
  };

  const repair = async () => {
    const shown = new Set([...rows.querySelectorAll('[data-item]:checked')].map((box) => Number(box.dataset.item)));
    const chosen = found.filter((item, i) => (i < SHOWN ? shown.has(i) : item.sure));
    if (!chosen.length) {
      state.textContent = say('NONE_CHOSEN');
      return;
    }
    let batch = '';
    let done = 0;
    const problems = [];
    state.textContent = say('REPAIRING');
    for (let i = 0; i < chosen.length; i += AT_ONCE) {
      const items = chosen.slice(i, i + AT_ONCE).map(({ table, key, field, hash }) => ({ table, key, field, hash }));
      const answer = await ask('save', { batch, items: JSON.stringify(items) });
      batch = answer.batch;
      done += answer.done;
      problems.push(...answer.missed);
      bar.value = (i + items.length) / chosen.length;
    }
    await ask('finish');
    await scan();
    state.textContent = say('REPAIRED', done) + (found.length ? ` ${say('FOUND', found.length)}` : '');
    missed.replaceChildren(...problems.slice(0, 20).map((text) => element('li', text)));
    if (problems.length) {
      result.hidden = false;
      state.textContent += ` ${say('MISSED', problems.length)}`;
    }
  };

  const undo = async (line) => {
    if (!window.confirm(say('UNDO_ASK'))) return;
    let done = 0;
    let kept = 0;
    for (let more = true; more;) {
      const answer = await ask('undo', { batch: line.dataset.batch });
      done += answer.done;
      kept += answer.kept;
      more = answer.more;
    }
    await ask('finish');
    line.querySelector('[data-do=undo]').remove();
    result.hidden = true;
    state.textContent = say('UNDONE', done) + (kept ? ` ${say('UNDONE_KEPT', kept)}` : '');
  };

  const forget = async (line) => {
    if (!window.confirm(say('FORGET_ASK'))) return;
    await ask('forget', { batch: line.dataset.batch });
    line.remove();
  };

  page.addEventListener('click', ({ target }) => {
    const button = target.closest('button[data-do]');
    if (!button) return;
    const job = { scan, repair, undo, forget }[button.dataset.do];
    during(() => job(button.closest('[data-batch]')));
  });
  all.addEventListener('change', () => rows.querySelectorAll('[data-item]').forEach((box) => { box.checked = all.checked; }));
}
