// 留图：只在玩家点按钮时拿这一帧。关掉预览就放开 PNG，不缓存整局截图。
import { LAYOUT, POT, PLATS, RICE, GOAL, SECTIONS, sectionAt } from './layout.js';

const DISH = {
  eggtart: ['蛋挞', 'egg tarts'], dumpling: ['饺子', 'dumplings'], sesameball: ['麻球', 'sesame balls'],
  springroll: ['春卷', 'spring rolls'], dongpo: ['东坡肉', 'Dongpo pork'], prawn: ['大虾', 'prawns'],
  abalone: ['鲍鱼', 'abalone'], zongzi: ['粽子', 'rice dumplings'], pumpkin: ['南瓜', 'pumpkin'],
  pomegranate: ['石榴', 'pomegranates'], phoenix: ['凤凰拼盘', 'phoenix platter'], hawthorn: ['糖葫芦', 'candied hawthorn'],
  lotus: ['藕片', 'lotus root'], tofu: ['豆腐', 'tofu'], mushroom: ['香菇', 'shiitake'], crab: ['螃蟹', 'crab'],
  peachbun: ['寿桃', 'peach buns'], lobster: ['龙虾', 'lobster'], fish: ['鱼', 'fish'], duck: ['烤鸭', 'roast duck'],
  broccoli: ['西兰花', 'broccoli'], hargow: ['虾饺', 'shrimp dumplings'], shumai: ['烧卖', 'siu mai'],
  xiaolongbao: ['小笼包', 'soup dumplings'], charsiubao: ['叉烧包', 'BBQ pork buns'], rice: ['米饭', 'rice'],
  hotpot: ['火锅', 'Hotpot'],
};

// 按桌上的实际菜块量到边缘，超过 15.5 厘米用关名。杯碟和空笼不算。
function nearDish({ x, z, sec }) {
  let gap = 1.55, place;
  const check = ({ x: a, z: b, s, k, r = s / 2 }) => {
    const d = Math.hypot(x - a, z - b) - r;
    if (d < gap && DISH[k]) { gap = d; place = DISH[k]; }
  };
  for (const set of [LAYOUT.foods, LAYOUT.trees, PLATS]) for (const food of set) check(food);
  for (const v of LAYOUT.vessels) if (v.t === 'ricebowl') check({ ...v, k: 'rice' });
  check({ ...GOAL, k: 'peachbun', r: GOAL.dish });
  check({ ...RICE, k: 'rice', r: RICE.R });
  if (place) return [place[0] + '旁', 'By the ' + place[1]];
  if (Math.hypot(x - POT.x, z - POT.z) <= POT.R + POT.lip) return DISH.hotpot;
  const s = SECTIONS[sec] || SECTIONS[sectionAt(z)];
  return [s.zh, s.en];
}

const TALE = {
  win: ['猫数星星，我抱寿桃', 'The cats saw stars. I got the peach.'],
  cat: ['猫爪一拍，我成了饼', 'One swat and I’m a pancake.'],
  trap: ['夹子说，尾巴留下', 'The trap called dibs on my tail.'],
  basket: ['笼盖一扣，我成了点心', 'Down came the lid. Now I’m dim sum.'],
  soup: ['掉进火锅，涮了自己', 'I fell into the hotpot. I’m dinner.'],
  ball: ['麻球一滚，我成了芝麻', 'One roll and I’m a sesame seed.'],
  fall: ['一脚踩空，提前下桌', 'One step too far. Off the table I went.'],
  gulp: ['掉下桌，正中猫嘴', 'Off the table. Straight into the cat’s mouth.'],
};
function caption(d) {
  const [zh, en] = TALE[d.kind === 'fall' && d.cat != null ? 'gulp' : d.kind];
  let facts;
  if (d.win) {
    const t = Math.round(d.time * 10), min = Math.floor(t / 600);
    const timer = min + ':' + ((t % 600) / 10).toFixed(1).padStart(4, '0');
    facts = timer + '   ·   还剩 ' + d.left + ' 条命   ' + d.left + (d.left === 1 ? ' life' : ' lives') + ' left';
  } else {
    const [z, e] = nearDish(d);
    facts = '第 ' + d.n + ' 局  Run ' + d.n + '   ·   ' + z + '  ' + e;
  }
  const local = true;
  const url = local ? "yian6557.github.io/the-feast"
    : location.host + location.pathname.replace(/\/index\.html$/, '/').replace(/\/$/, '');
  return { zh, en, facts, url, text: [zh, en, facts, '满汉全席 The Feast', (local ? 'https:' : location.protocol) + '//' + url].join('\n') };
}

const song = '"Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
function poster(d, words) {
  const frame = d.capture(), page = document.createElement('canvas');
  const max = d.tier === 'low' ? 960 : 1920;
  const scale = Math.min(1, max / Math.max(frame.width, frame.height));
  const w = page.width = Math.round(frame.width * scale), h = page.height = Math.round(frame.height * scale);
  const ctx = page.getContext('2d', { alpha: false });
  ctx.drawImage(frame, 0, 0, w, h);
  const wide = w >= h, u = wide ? Math.min(h, w / 1.62) : Math.min(w, h * .55);
  // 竖图放在鼠脚下方。横图只占左下角，保留中间举桃子的脸。
  const room = w * (wide ? .407 : .91);
  const urlWidth = w * (wide ? .435 : .86);
  const urlFont = (wide ? .026 : .034) * u;
  ctx.font = urlFont + 'px Georgia, serif';
  const urlSpan = Math.min(ctx.measureText(words.url).width, urlWidth);
  const wash = (x, width, height, edge, opacity) => {
    ctx.save();
    ctx.translate(x, h);
    ctx.scale(width, height);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(20,7,5,' + opacity + ')');
    g.addColorStop(edge, 'rgba(20,7,5,' + opacity * .84 + ')');
    g.addColorStop(1, 'rgba(20,7,5,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  if (wide) {
    // 留住中央的桃、脸和鞋。左下压住题字的底，右下只压住网址。
    wash(.205 * w, .262 * w, .306 * u, .63, .94);
    wash(w - urlSpan / 2 - u * .046, urlSpan * .82 + .06 * u, .199 * u, .56, .86);
  } else {
    const fade = ctx.createLinearGradient(0, h, 0, h - Math.min(.59 * u, h * Math.max(.245, .46 - .43 * w / h)));
    fade.addColorStop(0, 'rgba(20,7,5,.94)');
    fade.addColorStop(.53, 'rgba(20,7,5,.67)');
    fade.addColorStop(1, 'rgba(20,7,5,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.shadowColor = 'rgba(25,4,2,.9)';
  ctx.shadowBlur = u * .008;
  ctx.shadowOffsetY = u * .002;
  const anchor = wide ? 'left' : 'center', x = wide ? u * .065 : w * .5;
  const line = (s, y, size, type, ink, limit, align = anchor, left = x) => {
    const font = size => type.replace('@', size + 'px');
    ctx.font = font(size * u);
    const k = Math.min(1, limit / ctx.measureText(s).width);
    if (k < 1) ctx.font = font(size * u * k);
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.fillText(s, left, h - y * u);
  };
  line(words.zh, wide ? .152 : .343, wide ? .071 : .089, '900 @ ' + song, '#fff4db', room);
  line(words.en, wide ? .098 : .259, wide ? .04 : .058, 'italic @ Georgia, serif', '#ffe2ae', room);
  line(words.facts, wide ? .044 : .173, wide ? .029 : .045, '600 @ Georgia,' + song, '#ffd88f', room);
  const right = w - u * .046;
  const titleSize = wide ? .029 : .038, at = wide ? .073 : .082;
  line('The Feast', at, titleSize, 'italic @ Georgia, serif', '#ffe2ae', urlWidth, 'right', right);
  const en = ctx.measureText('The Feast').width;
  line('满汉全席', at, titleSize, '700 @ ' + song, '#ffe2ae', urlWidth, 'right', right - en - u * .015);
  line(words.url, wide ? .036 : .033, urlFont / u, '@ Georgia, serif', '#ffeed5', urlWidth, 'right', right);
  return page;
}

export function makeAlbum(root, emit) {
  const box = document.createElement('dialog');
  box.className = 'album';
  box.setAttribute('aria-label', '留图 Keepsake');
  box.innerHTML = `
    <div class="photo"><img alt=""><textarea readonly hidden aria-label="成绩文字 Result"></textarea></div>
    <div class="actions">
      <div class="options">
        <button class="btn" data-save disabled>保存<i class="en">Save</i></button>
        <button class="btn alt" data-copy disabled>复制图片<i class="en">Copy image</i></button>
        <button class="btn alt" data-text>复制文字<i class="en">Copy text</i></button>
        <button class="btn alt" data-close autofocus>返回<i class="en">Back</i></button>
      </div>
      <div role="status"></div>
    </div>`;
  root.append(box);
  const $ = s => box.querySelector(s), pic = $('img'), manual = $('textarea'), save = $('[data-save]'), copy = $('[data-copy]');
  const say = (zh, en) => { $('[role=status]').innerHTML = zh + ' <i class="en">' + en + '</i>'; };
  const hold = () => say('可长按或右键存图', 'Hold or right-click the image to save');
  let current;
  const close = () => {
    if (!current) return;
    const { src, button } = current;
    current = null;
    if (box.close) box.close();
    else box.removeAttribute('open');
    pic.removeAttribute('src'); pic.alt = manual.value = '';
    if (src) URL.revokeObjectURL(src);
    emit('sharing', false);
    button.focus({ preventScroll: true });
  };
  box.addEventListener('cancel', e => { e.preventDefault(); close(); });
  box.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' && !box.showModal) close();
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'), job = current;
    if (!b || !job) return;
    emit('ui_click');
    if (b.hasAttribute('data-close')) return close();
    if (b === save) {
      const a = document.createElement('a');
      a.download = '满汉全席_' + job.n + '.png'; a.href = job.src;
      box.append(a); a.click(); a.remove(); hold(); return;
    }
    const image = b === copy;
    try {
      if (image) await navigator.clipboard.write([new ClipboardItem({ 'image/png': job.blob })]);
      else await navigator.clipboard.writeText(job.text);
      if (current === job) say(image ? '已复制图片' : '已复制文字', image ? 'Image copied' : 'Text copied');
    } catch {
      if (current !== job) return;
      if (image) { say('请长按存图或复制文字', 'Hold to save or copy the text'); return; }
      manual.hidden = false; manual.focus(); manual.select(); manual.setSelectionRange(0, manual.value.length);
      say('请选择文字复制', 'Select the text to copy');
    }
  });
  return (data, button) => {
    if (current || !data) return;
    const words = caption(data);
    const job = current = { button, n: data.n, text: words.text };
    emit('sharing', true);
    save.disabled = copy.disabled = true;
    pic.hidden = manual.hidden = true;
    manual.value = words.text;
    say('正在留图', 'Making your picture…');
    if (box.showModal) box.showModal();
    else { box.setAttribute('open', ''); $('[data-close]').focus(); }
    const fallback = () => {
      manual.hidden = false;
      say('图片未能生成，可复制文字', 'Image unavailable. Copy the text instead');
    };
    if (!data.capture) return fallback();
    try {
      const page = poster(data, words);
      page.toBlob(blob => {
        if (current !== job) return;
        if (!blob) return fallback();
        job.blob = blob;
        job.src = pic.src = URL.createObjectURL(blob);
        pic.alt = words.text; pic.hidden = false;
        save.disabled = copy.disabled = false;
        hold();
      }, 'image/png');
    } catch { fallback(); }
  };
}
