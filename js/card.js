// 판결문 이미지 그리기와 저장(PLAN.md 8번). Canvas 2D로 1080×1350 PNG를 만든다. 외부 라이브러리는 쓰지 않는다.
//
// view(화면의 판결문과 같은 글):
//   { verdict, caseNo, appeal, title, price, conversions[], order, reason, note, closing, date, stamp, postscript }
//   appeal: 항소심이면 사건번호 옆에 딱지를 붙인다 / postscript: 추신(없으면 빈 글)

const WIDTH = 1080;
const HEIGHT = 1350;
const CARD = { x: 54, y: 54, w: 972, h: 1242 };
const BAND = 26; // 카드 위쪽의 판결별 색 띠
const CONTENT = { x: CARD.x + 74, w: CARD.w - 148 }; // 글이 놓이는 폭
const FOOT_H = 236; // 맺음 멘트 · 선고일 · 도장이 놓이는 아래쪽 자리
const BOTTOM_H = 64; // 맨 아랫줄
const PS_H = 50; // 추신 한 줄(있을 때만 아래쪽 자리가 그만큼 올라간다)
const FLOW_TOP = CARD.y + BAND + 36;
// 아래쪽 자리가 시작되는 높이
const footTop = (view) => CARD.y + CARD.h - BOTTOM_H - FOOT_H - (view.postscript ? PS_H : 0);
const MIN_SCALE = 0.6;
const FLEX_MAX = 60; // 자리가 남을 때 "주문"·"이유" 앞 간격을 이만큼까지 넓힌다

const PAPER = '#F6F1E7';
const INK = '#1F1B16';
const STAMP = '#C8372D';
const WOOD = '#6B4A2E';
const NAVY = '#22304A';
const INK_SOFT = 'rgba(31, 27, 22, 0.72)';
const INK_LINE = 'rgba(31, 27, 22, 0.2)';
const SERIF = '"Noto Serif KR", "AppleMyungjo", "Batang", serif';

// 판결별 분위기: 카드 색과 도장 모양(화면의 판결문과 같다)
const MOODS = {
  allow: { color: NAVY, tilt: -10, size: 210, alpha: 0.92 },
  hold: { color: WOOD, tilt: -18, size: 210, alpha: 0.82 },
  reject: { color: STAMP, tilt: 8, size: 228, alpha: 0.92 },
};

const font = (weight, size) => `${weight} ${size}px ${SERIF}`;

function measure(ctx, text, fontSpec) {
  ctx.font = fontSpec;
  return ctx.measureText(text).width;
}

function write(ctx, text, x, y, fontSpec, color, align = 'left') {
  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

// 낱말 단위로 줄을 나눈다. 한 낱말이 한 줄보다 길면 글자 단위로 끊는다.
// firstIndent: 첫 줄 앞에 다른 글이 놓일 때 그만큼 좁게 잡는다.
function wrap(ctx, text, maxWidth, fontSpec, firstIndent = 0) {
  ctx.font = fontSpec;
  const fits = (value, limit) => ctx.measureText(value).width <= limit;
  const lines = [];
  let line = '';
  let limit = maxWidth - firstIndent;

  const pushLine = () => {
    lines.push(line);
    line = '';
    limit = maxWidth;
  };

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined, limit)) {
      line = joined;
      continue;
    }
    if (line) pushLine();
    let rest = [...word];
    while (rest.length > 1 && !fits(rest.join(''), limit)) {
      let count = rest.length - 1;
      while (count > 1 && !fits(rest.slice(0, count).join(''), limit)) count -= 1;
      line = rest.slice(0, count).join('');
      rest = rest.slice(count);
      pushLine();
    }
    line = rest.join('');
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

// 청구 금액 표시: 허가는 동그라미, 보류는 점선 밑줄, 기각은 줄 긋기
function markPrice(ctx, verdict, x, y, width, size) {
  const centerX = x + width / 2;
  ctx.save();
  ctx.lineCap = 'round';
  if (verdict === 'allow') {
    ctx.translate(centerX, y);
    ctx.rotate((-3 * Math.PI) / 180);
    ctx.strokeStyle = STAMP;
    ctx.lineWidth = size * 0.13;
    ctx.beginPath();
    ctx.ellipse(0, 0, width / 2 + size * 0.8, size * 0.74, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (verdict === 'hold') {
    ctx.strokeStyle = WOOD;
    ctx.lineWidth = size * 0.13;
    ctx.setLineDash([size * 0.34, size * 0.3]);
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.66);
    ctx.lineTo(x + width, y + size * 0.66);
    ctx.stroke();
  } else {
    ctx.translate(centerX, y);
    ctx.rotate((-4 * Math.PI) / 180);
    ctx.strokeStyle = STAMP;
    ctx.lineWidth = size * 0.16;
    ctx.beginPath();
    ctx.moveTo(-width / 2 - size * 0.35, 0);
    ctx.lineTo(width / 2 + size * 0.35, 0);
    ctx.stroke();
  }
  ctx.restore();
}

// 도장: 보류는 안쪽 테두리가 점선, 기각은 두 번 찍힌 자국이 있다
function drawStamp(ctx, verdict, label, centerX, centerY) {
  const { tilt, size, alpha } = MOODS[verdict];
  const radius = size / 2;
  const ring = (r, width) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.strokeStyle = STAMP;

  if (verdict === 'reject') {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.translate(size * 0.06, size * 0.04);
    ring(radius * 1.05, size * 0.03);
    ctx.restore();
  }

  ctx.globalAlpha = alpha;
  ring(radius - size * 0.025, size * 0.05);
  if (verdict === 'hold') ctx.setLineDash([size * 0.05, size * 0.04]);
  ring(radius - size * 0.105, size * 0.018);
  ctx.setLineDash([]);
  write(ctx, label, 0, size * 0.02, font(900, Math.round(size * 0.33)), STAMP, 'center');
  ctx.restore();
}

// 사건번호 옆의 "항소심" 딱지: 빨간 테두리 안에 빨간 글씨
function drawBadge(ctx, text, x, middle, size) {
  const badgeFont = font(700, size);
  const padX = size * 0.4;
  const width = measure(ctx, text, badgeFont) + padX * 2;
  const height = size * 1.55;
  ctx.strokeStyle = STAMP;
  ctx.lineWidth = Math.max(2, size * 0.1);
  ctx.strokeRect(x, middle - height / 2, width, height);
  write(ctx, text, x + padX, middle + size * 0.04, badgeFont, STAMP);
}

// 위에서 아래로 쌓이는 부분(머리 ~ 특기 사항)을 배율 k로 짠다.
// 돌려주는 값은 { h, draw(y) } 또는 { h, flex }(간격)의 목록이다.
function buildFlow(ctx, view, k) {
  const s = (n) => Math.round(n * k);
  const { x, w } = CONTENT;
  const centerX = x + w / 2;
  const mood = MOODS[view.verdict].color;
  const items = [];
  const block = (h, draw) => items.push({ h, draw });
  const gap = (h, flex = false) => items.push({ h: s(h), flex });

  // 머리와 판결 색의 두 줄 밑줄
  const headFont = font(700, s(56));
  block(s(84), (y) => write(ctx, '살까 말까 재판소 판결', centerX, y + s(42), headFont, INK, 'center'));
  gap(8);
  block(9, (y) => {
    ctx.fillStyle = mood;
    ctx.fillRect(x, y, w, 3);
    ctx.fillRect(x, y + 6, w, 3);
  });
  gap(30);

  // 사건번호 · 사건명 · 청구 금액 · 환산
  const labelFont = font(700, s(31));
  const valueFont = font(600, s(38));
  const rowH = s(60);
  const labelW = s(170);
  const rows = [
    ['사건번호', [view.caseNo]],
    ['사건명', wrap(ctx, view.title, w - labelW, valueFont)],
    ['청구 금액', [view.price], true],
    ['환산', view.conversions],
  ];
  for (const [label, lines, isPrice] of rows) {
    block(rowH * lines.length, (y) => {
      write(ctx, label, x, y + rowH / 2, labelFont, WOOD);
      lines.forEach((line, i) => write(ctx, line, x + labelW, y + rowH * (i + 0.5), valueFont, INK));
      if (isPrice) {
        markPrice(ctx, view.verdict, x + labelW, y + rowH / 2, measure(ctx, lines[0], valueFont), s(38));
      }
      if (label === '사건번호' && view.appeal) {
        drawBadge(ctx, '항소심', x + labelW + measure(ctx, lines[0], valueFont) + s(20), y + rowH / 2, s(28));
      }
    });
  }

  // "주 문" / "이 유": 글자를 벌려 놓고 양옆에 가는 줄을 긋는다
  const titleFont = font(700, s(36));
  const sectionTitle = (first, second) => {
    block(s(50), (y) => {
      const middle = y + s(25);
      const spread = s(38);
      const reach = spread * 2.3;
      write(ctx, first, centerX - spread, middle, titleFont, INK, 'center');
      write(ctx, second, centerX + spread, middle, titleFont, INK, 'center');
      ctx.fillStyle = INK_LINE;
      ctx.fillRect(x, middle - 1, centerX - reach - x, 2);
      ctx.fillRect(centerX + reach, middle - 1, x + w - (centerX + reach), 2);
    });
  };

  gap(40, true);
  sectionTitle('주', '문');
  gap(16);
  const orderFont = font(700, s(54));
  const orderH = s(78);
  const orderLines = wrap(ctx, view.order, w, orderFont);
  block(orderH * orderLines.length, (y) => {
    orderLines.forEach((line, i) => write(ctx, line, centerX, y + orderH * (i + 0.5), orderFont, INK, 'center'));
  });

  gap(40, true);
  sectionTitle('이', '유');
  gap(12);
  const reasonFont = font(500, s(39));
  const reasonH = s(66);
  const reasonLines = wrap(ctx, view.reason, w, reasonFont);
  block(reasonH * reasonLines.length, (y) => {
    reasonLines.forEach((line, i) => write(ctx, line, x, y + reasonH * (i + 0.5), reasonFont, INK));
  });

  // 특기 사항: 돌발 상황이 있었던 재판에만
  if (view.note) {
    const noteFont = font(500, s(31));
    const noteLabelFont = font(700, s(31));
    const noteH = s(48);
    const padX = s(24);
    const padY = s(16);
    const bar = 6;
    const noteLabel = '특기 사항';
    const noteLabelW = measure(ctx, noteLabel, noteLabelFont) + s(16);
    const noteLines = wrap(ctx, view.note, w - bar - padX * 2, noteFont, noteLabelW);
    const boxH = padY * 2 + noteH * noteLines.length;
    gap(22);
    block(boxH, (y) => {
      ctx.fillStyle = 'rgba(107, 74, 46, 0.08)';
      ctx.fillRect(x, y, w, boxH);
      ctx.fillStyle = WOOD;
      ctx.fillRect(x, y, bar, boxH);
      const left = x + bar + padX;
      write(ctx, noteLabel, left, y + padY + noteH / 2, noteLabelFont, WOOD);
      noteLines.forEach((line, i) => {
        write(ctx, line, left + (i === 0 ? noteLabelW : 0), y + padY + noteH * (i + 0.5), noteFont, INK_SOFT);
      });
    });
  }

  return items;
}

const totalHeight = (items) => items.reduce((sum, item) => sum + item.h, 0);

// 아래쪽에 붙박인 부분: 맺음 멘트와 선고일(왼편), 도장(오른편), 추신(있을 때만), 맨 아랫줄
function drawFoot(ctx, view) {
  const { x, w } = CONTENT;
  const { size } = MOODS[view.verdict];
  const top = footTop(view);

  ctx.fillStyle = INK_LINE;
  ctx.fillRect(x, top, w, 2);

  const closingFont = font(700, 40);
  const closingH = 58;
  const closingLines = wrap(ctx, view.closing, w - size - 36, closingFont);
  closingLines.forEach((line, i) => write(ctx, line, x, top + 36 + closingH * (i + 0.5), closingFont, INK));

  const dateY = top + FOOT_H - 30;
  const dateLabelFont = font(700, 31);
  const date = view.date;
  write(ctx, '선고일', x, dateY, dateLabelFont, WOOD);
  write(
    ctx,
    `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`,
    x + measure(ctx, '선고일', dateLabelFont) + 18,
    dateY,
    font(500, 38),
    INK,
  );

  drawStamp(ctx, view.verdict, view.stamp, x + w - size / 2 - 8, top + FOOT_H / 2 + 8);

  if (view.postscript) write(ctx, view.postscript, x, top + FOOT_H + PS_H / 2 - 2, font(600, 32), INK);

  write(
    ctx,
    '살까 말까 재판소 · 환산은 재판소 기준가',
    x + w / 2,
    CARD.y + CARD.h - BOTTOM_H / 2 - 10,
    font(500, 26),
    INK_SOFT,
    'center',
  );
}

/** 판결문을 캔버스에 그린다. 캔버스 크기는 1080×1350으로 맞춘다. */
export function drawCard(canvas, view) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const mood = MOODS[view.verdict].color;

  // 남색 바탕, 카드 그림자, 종이색 카드
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = 'rgba(31, 27, 22, 0.4)';
  ctx.fillRect(CARD.x + 14, CARD.y + 14, CARD.w, CARD.h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(CARD.x, CARD.y, CARD.w, CARD.h);
  ctx.fillStyle = mood;
  ctx.fillRect(CARD.x, CARD.y, CARD.w, BAND);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(CARD.x, CARD.y, CARD.w, CARD.h);
  ctx.lineWidth = 2; // 이중 테두리
  ctx.strokeRect(CARD.x + 16, CARD.y + BAND + 14, CARD.w - 32, CARD.h - BAND - 30);

  // 글이 길어 한 장에 다 들어가지 않으면 글자와 간격을 함께 줄인다.
  const room = footTop(view) - 22 - FLOW_TOP;
  let scale = 1;
  let items = buildFlow(ctx, view, scale);
  while (totalHeight(items) > room && scale > MIN_SCALE) {
    scale = Math.max(MIN_SCALE, scale - 0.02);
    items = buildFlow(ctx, view, scale);
  }

  // 자리가 남으면 "주문"과 "이유" 앞의 간격을 넓힌다.
  const flexCount = items.filter((item) => item.flex).length;
  const spare = Math.max(0, room - totalHeight(items));
  const extra = flexCount ? Math.min(FLEX_MAX, Math.floor(spare / flexCount)) : 0;

  let y = FLOW_TOP;
  for (const item of items) {
    if (item.draw) item.draw(y);
    y += item.h + (item.flex ? extra : 0);
  }

  drawFoot(ctx, view);
  return { scale, bottom: y };
}

/**
 * 판결문 PNG를 만든다.
 * 기다리는 틈 없이 바로 만든다. 버튼을 누른 직후가 아니면 공유 시트가 막히는 기기가 있기 때문이다.
 */
export function makeCardImage(view) {
  const canvas = document.createElement('canvas');
  drawCard(canvas, view);
  const data = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  if (data.length === 0) throw new Error('이미지를 만들지 못했다');
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) bytes[i] = data.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

/**
 * 이미지를 기기에 넘긴다(PLAN.md 8번의 저장 순서).
 * 1. 파일 공유가 되면 공유 시트 → 'shared'(그냥 닫으면 'cancelled')
 * 2. 안 되면 다운로드 링크 → 'downloaded'
 * 3. 그것도 안 되면 'unsupported'(부르는 쪽이 이미지를 화면에 띄운다)
 */
export async function deliverImage(blob, fileName) {
  if (typeof File === 'function' && navigator.canShare && navigator.share) {
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] }); // 파일만 넘겨야 "이미지 저장"이 뜨는 기기가 있다
        return 'shared';
      } catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
        // 그 밖의 실패는 다음 방법으로 넘어간다.
      }
    }
  }

  const link = document.createElement('a');
  if ('download' in link) {
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = fileName;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return 'downloaded';
  }

  return 'unsupported';
}
