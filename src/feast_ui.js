// 12 道菜按 MENU 的顺序排列。图集由桌上的精细档模型一次烘出，4 列 3 行。
import { MENU } from './snacks.js';

const LESSON = { steal: 1, throw: 2, bank: 4 };
const PLATE = `<svg viewBox="0 0 40 32" aria-hidden="true">
  <path fill="#bb6f22" stroke="#ffdb84" stroke-width="1.4" d="M2 17Q3 24 15 26L15 28Q20 30 25 28L25 26Q37 24 38 17Z"/>
  <ellipse cx="20" cy="17" rx="18" ry="5.2" fill="#fff4c5"/>
  <ellipse cx="20" cy="17.5" rx="13.8" ry="3.3" fill="#e6a335"/>
  <path fill="#ffe6a4" d="M23 14Q16 11 22 6Q24 4 21 1Q28 4 23 9Q20 11 23 14M15 14Q9 12 14 8L15 5Q18 7 15 10Q13 12 15 14"/>
  <path fill="#fffbd9" d="M32 1Q32 7 38 8Q32 9 32 15Q31 9 26 8Q31 7 32 1"/>
</svg>`;
const PRINT = `<svg viewBox="0 0 28 28" aria-hidden="true">
  <rect x="1" y="1" width="26" height="26" rx="5" fill="#d42915" stroke="#ffda83" stroke-width="1.5"/>
  <g fill="#fff2c2"><ellipse cx="6" cy="12" rx="1.8" ry="2.7"/><ellipse cx="11" cy="8" rx="2" ry="3"/>
  <ellipse cx="17" cy="8" rx="2" ry="3"/><ellipse cx="22" cy="12" rx="1.8" ry="2.7"/>
  <path d="M14 12C11 12 6 18 7 21S11 22 14 22S20 24 21 21S17 12 14 12"/></g>
</svg>`;
const STAR = `<svg viewBox="0 0 48 46" aria-hidden="true">
  <path d="M24 3 31 16 45 18 35 29 37 43 24 36 11 43 13 29 3 18 17 16Z" stroke-width="3.3" stroke-linejoin="round"/>
  <path d="M24 3V25L17 16ZM3 18 24 25 13 29ZM24 25 31 16 45 18Z" fill="#fff3b1"/>
  <path d="M24 25 37 43 24 36ZM24 25 11 43 13 29ZM24 25 45 18 35 29Z" fill="#f39519"/>
</svg>`;

export function makeFeast(el, keep, teach) {
  const $ = s => el.querySelector(s);
  $('.lives').insertAdjacentHTML('afterend', `<div class="tally" role="status">${PLATE}<span></span></div>`);
  $('.road').insertAdjacentHTML('afterend', `<div class="saved">
    <span>菜单 <i class="en">Menu</i> <em></em></span>
    <div aria-hidden="true">${'<i></i>'.repeat(MENU.length)}</div>
    </div>`);
  $('.win .got').insertAdjacentHTML('beforebegin', `<div class="stars" role="img">${STAR.repeat(3)}</div>`);
  $('.win').insertAdjacentHTML('beforeend', `<div class="menu">
    <div class="menu-title"><span>菜单 <i class="en">Menu</i></span><strong></strong></div>
    <div class="dishes">${MENU.map(({ zh, en }, i) => `<button type="button" data-dish="${i}"
      aria-label="${zh} ${en}" style="--x:${i % 4 * 100 / 3}%;--y:${Math.floor(i / 4) * 50}%">
      <span class="saucer"><i></i>${PRINT}</span><span class="nameplate">${zh}<i class="en">${en}</i></span>
    </button>`).join('')}</div>
  </div>`);
  const tally = $('.tally'), stars = $('.stars'), slots = [...$('.dishes').children], dots = $('.saved div').children;
  const caption = $('.menu-title span'), title = caption.innerHTML;
  const showName = b => {
    const m = b && MENU[b.dataset.dish];
    caption.innerHTML = m ? `${m.zh} <i class="en">${m.en}</i>` : title;
  };
  // 小屏不挤两行菜名，轻触或聚焦，在匾上看名字。
  for (const b of slots) {
    b.addEventListener('focus', () => showName(b));
    b.addEventListener('click', () => showName(b));
    b.addEventListener('blur', () => showName());
  }
  const query = new URLSearchParams(location.search);
  let mask = -1, count = 0, score = 0, gold = 0, shown = 0, active = '', left = 0;
  try { shown = Number(localStorage.getItem('feast.snackTips')) & 7; } catch { }
  function step(g, album, dt) {
    score = g.snacks.score;
    gold = g.snacks.gold || 0;
    if (album !== mask) {
      count = 0;
      for (let n = album; n; n &= n - 1) count++;
      tally.lastChild.textContent = count + '/' + MENU.length;
      tally.setAttribute('aria-label', `菜单 ${count} 道，共 ${MENU.length} 道。Menu ${count} of ${MENU.length}`);
      if (mask >= 0 && (album & ~mask)) {
        tally.classList.add('new');
        tally.onanimationend = () => tally.classList.remove('new');
      }
      mask = album;
    }
    // E 真能执行时才教。离开、操作完成或猫已锁定，立刻收，免得按成另一个动作。
    if (shown === 7 && !active) return;
    const a = g.action;
    const locked = a === 'throw' && g.cats.some(c => c.st === 'aim' || c.st === 'slap');
    const hidden = g.over || g.win || locked || el.classList.contains('lost');
    if (active && (hidden || a !== active || (left -= dt) <= 0)) {
      active = '';
      teach('');
    }
    if (hidden || active || !LESSON[a] || (shown & LESSON[a])) return;
    if (a === 'throw' && !g.cats.some(c => c.st === 'look' && c.can)) return;
    active = a; left = 2; shown |= LESSON[a];
    teach(active);
    if (!query.has('bot') && !query.has('still')) keep('snackTips', shown);
  }
  function result(win,receipt) {
    if (receipt) {
      ({mask,score,gold}=receipt);
      count=0;
      for(let bits=mask;bits;bits&=bits-1)count++;
      // 返程背包的数字与本局菜数共用角标，下一局先还原角标。
      tally.lastChild.textContent=count+'/'+MENU.length;
    }
    const total = count + '/' + MENU.length;
    if (!win) {
      $('.saved em').textContent = total;
      for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('lit', i < count);
      return;
    }
    showName();
    $('.menu-title strong').textContent = total;
    $('.win .score').textContent = score;
    const n = count === MENU.length ? 3 : count >= 6 ? 2 : 1;
    stars.setAttribute('aria-label', `${n} 星 ${n} ${n === 1 ? 'star' : 'stars'}`);
    [...stars.children].forEach((s, i) => s.classList.toggle('lit', i < n));
    slots.forEach((b, i) => {
      b.disabled = !(mask & 1 << i) || mask < 0;
      b.classList.toggle('gold', !b.disabled && !!(gold & 1 << i));
      b.setAttribute('aria-label', b.disabled ? '未收集 Missing' : MENU[i].zh + ' ' + MENU[i].en);
    });
  }
  return { step, result, get active() { return active; } };
}
