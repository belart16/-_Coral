/* Coral templates are the markup source; renderers only fill their content. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CoralAssembler = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var templates = {};
  function splitTemplate(raw) {
    var css = (raw.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) || []).join('\n');
    var js = (raw.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).join('\n');
    return { css: css || null, js: js, html: raw.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '').trim() };
  }
  function formatCode(raw) {
    var t = document.createElement('template'); t.innerHTML = raw;
    var styles = Array.from(t.content.children).filter(function(n) { return n.tagName === 'STYLE'; });
    if (styles.length > 1 && styles.every(function(n) { return !n.attributes.length && !/@(?:import|charset|namespace)\b/i.test(n.textContent); })) {
      styles[0].textContent = '\n' + styles.map(function(n) { return n.textContent.trim(); }).join('\n\n') + '\n';
      styles.slice(1).forEach(function(n) { n.remove(); });
    }
    var blockTags = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DETAILS|DIV|DL|DT|DD|FIELDSET|FIGURE|FIGCAPTION|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|SECTION|TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|UL|STYLE|SCRIPT|PRE|TEXTAREA)$/;
    function isBlock(n) { return n.nodeType === 1 && blockTags.test(n.tagName); }
    function separate(n) { return n && n.nodeType === 1 && n.matches('section, .wrapper, .card__item, .panel, .swiper-slide'); }
    function serialize(n) { return n.nodeType === 1 ? n.outerHTML : n.nodeType === 8 ? '<!--' + n.data + '-->' : n.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function children(parent, depth) {
      var rows = [], inline = '', previous = null, pad = '  '.repeat(depth);
      function flushInline() {
        if (inline.trim()) rows.push(pad + inline.trim());
        inline = '';
      }
      Array.from(parent.childNodes).forEach(function(n) {
        if (n.nodeType === 3 && !n.textContent.trim()) { if (inline) inline += ' '; return; }
        if (!isBlock(n) && n.nodeType !== 8) { inline += serialize(n); return; }
        flushInline();
        if (rows.length && (depth === 0 || (separate(previous) && separate(n)))) rows.push('');
        rows.push(format(n, depth)); previous = n;
      });
      flushInline();
      return rows.join('\n');
    }
    function format(n, depth) {
      var pad = '  '.repeat(depth);
      if (n.nodeType === 1 && n.tagName === 'STYLE') {
        var style = n.cloneNode(true); style.textContent = style.textContent.replace(/(\r?\n[ \t]*)+$/, '\n');
        return pad + style.outerHTML;
      }
      // Preserve script literals, preformatted content and text/link boundaries.
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|PRE|TEXTAREA|SVG|MATH|TEMPLATE)$/.test(n.tagName) ||
          /white-space\s*:/.test(n.getAttribute('style') || '') ||
          Array.from(n.childNodes).some(function(c) { return c.nodeType === 3 && c.textContent.trim(); })) return pad + serialize(n);
      if (!n.childNodes.length) return pad + n.outerHTML;
      var shell = n.cloneNode(false).outerHTML, end = '</' + n.localName + '>';
      var body = children(n, depth + 1);
      return pad + shell.slice(0, -end.length) + (body ? '\n' + body + '\n' + pad : '') + end;
    }
    return children(t.content, 0);
  }
  function configure(raws) { Object.keys(raws).forEach(function (key) { templates[key] = splitTemplate(raws[key]).html; }); }
  function template(key, s) {
    if (!templates[key]) throw new Error('Не загружен эталон ' + key);
    var t = document.createElement('template'); t.innerHTML = templates[key];
    var el = t.content.querySelector('section.coral');
    if (s && s.anchor) el.id = s.anchor;
    return el;
  }
  function url(value) { var s = String(value || '').trim(); return /^(?:https?:|tel:|mailto:|\/|#|\.\/|\.\.\/)/i.test(s) ? s : ''; }
  function attr(value) { return String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  // Text fields accept formatting and links, not executable markup.
  function content(el, value) {
    if (!el) return;
    var t = document.createElement('template'); t.innerHTML = String(value == null ? '' : value);
    Array.from(t.content.querySelectorAll('*')).reverse().forEach(function (n) {
      if (!/^(A|B|STRONG|I|EM|BR|P|UL|OL|LI|SPAN|SUP|SUB)$/.test(n.tagName)) { n.replaceWith(document.createTextNode(n.textContent)); return; }
      Array.from(n.attributes).forEach(function (a) { if (!(n.tagName === 'A' && a.name === 'href')) n.removeAttribute(a.name); });
      if (n.tagName === 'A') { n.setAttribute('href', url(n.getAttribute('href'))); n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
    });
    el.replaceChildren(t.content);
  }
  function set(el, selector, value) { content(el.querySelector(selector), value); }
  function heading(el, selector, value, level, size) {
    var h = el.querySelector(selector); if (!h) return;
    if (!String(value || '').trim()) { h.remove(); return; }
    var tag = level === '' || level === 'p' ? 'p' : 'h' + Math.max(1, Math.min(6, +level || +h.tagName.slice(1) || 2));
    var next = document.createElement(tag);
    Array.from(h.attributes).forEach(function (a) { next.setAttribute(a.name, a.value); });
    if (size || tag === 'h3') next.className = next.className.replace(/title-\d/g, 'title-' + Math.max(1, Math.min(5, +size || 3)));
    content(next, value); h.replaceWith(next);
    return next;
  }
  function image(el, selector, src, alt) { var n = el.querySelector(selector); if (n) { n.src = url(src); n.alt = String(alt || '').replace(/<[^>]*>/g, ''); } }
  function button(el, selector, href, text) {
    var n = el.querySelector(selector); if (!n) return;
    if (!href || !text) { n.remove(); return; }
    n.setAttribute('href', url(href)); n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); content(n, text);
  }
  function list(s) { return s.introParas || (s.intro ? [s.intro] : []); }
  function paragraphs(parent, values, selector) {
    var old = Array.from(parent.querySelectorAll(selector || ':scope > p.text'));
    var marker = old[0] || parent.querySelector(':scope > .coral-button,:scope > .panel__buttons') || null;
    (values || []).forEach(function (value) {
      var isList = value && typeof value === 'object' && Array.isArray(value.items);
      var p = document.createElement(isList ? (value.ordered ? 'ol' : 'ul') : 'p'); p.className = 'text';
      if (isList) value.items.forEach(function(text){var li=document.createElement('li');content(li,text);p.appendChild(li);});
      else content(p, value);
      if (marker) marker.before(p); else parent.appendChild(p);
    });
    old.forEach(function (p) { p.remove(); });
  }
  function repeat(parent, selector, values, fill) {
    var originals = Array.from(parent.querySelectorAll(selector));
    var sample = originals[0]; if (!sample) throw new Error('Нет элемента эталона: ' + selector);
    (values || []).forEach(function (value, i) { var n = originals[i % originals.length].cloneNode(true); fill(n, value, i); sample.before(n); });
    originals.forEach(function (n) { n.remove(); });
  }
  function top(el, s, box) {
    box = box || (el.querySelector(':scope > h1,:scope > h2,:scope > h3') ? el : (el.querySelector(':scope > div') || el));
    var head = heading(el, 'h2', s.title || s.heading, s.level, s.titleSize);
    if (head) {
      Array.from(head.classList).filter(function (c) { return /^mb-\d+$/.test(c); }).forEach(function (c) { head.classList.remove(c); });
      head.classList.add('mb-24');
    }
    box.querySelectorAll(':scope > p.text').forEach(function (p) { p.remove(); });
    var ps = document.createElement('div'); paragraphs(ps, list(s));
    var next = head && head.parentElement === box ? head.nextElementSibling : box.firstElementChild;
    if (ps.lastElementChild && next) ps.lastElementChild.classList.add('mb-24');
    if (head && head.parentElement === box) head.after(...ps.children); else box.prepend(...ps.children);
  }
  function body(el, s) { top(el, s); return el; }
  function renderBanner(s) {
    var el = template('b01', s);
    heading(el, '.hotel-banner__title', s.title, s.level);
    var sub = el.querySelector('.hotel-banner__subtitle'); if (s.subtitle) content(sub, s.subtitle); else sub.remove();
    button(el, '.hotel-banner__button', s.href, s.button);
    image(el, '.hotel-banner__image img', s.imgDesktop || s.img, s.title);
    return el.outerHTML;
  }
  function renderText(s) {
    var el = template('b13', s); top(el, { title: s.heading || s.title, level: s.level, titleSize: s.titleSize });
    var box = el.firstElementChild; paragraphs(box, s.paragraphs || [s.text || '']);
    button(el, '.coral-button', s.btnHref, s.btnText || 'Выбрать тур');
    return el.outerHTML;
  }
  function panel(s) {
    var el = template('b12', s); top(el, s);
    var samples = el.querySelectorAll('.panel'); var n = samples[0]; Array.from(samples).slice(1).forEach(function (x) { x.remove(); });
    n.classList.toggle('panel--reverse', !!s.reverse);
    heading(n, '.panel__info h3', s.panelHeading, s.panelLevel != null ? s.panelLevel : 3, s.panelSize);
    paragraphs(n.querySelector('.panel__info'), s.paragraphs || []);
    if (s.noImage) n.querySelector('.panel__img').remove();
    else {
      image(n, '.panel__photo', s.img, s.panelHeading || s.title);
      var label = n.querySelector('.panel__label'); if (s.location) set(label, '.panel__label-text', s.location); else label.remove();
    }
    var buttons = n.querySelectorAll('.panel__buttons a');
    button(n, '.panel__buttons a:first-child', s.btnHref, s.btnText || 'Выбрать тур');
    if (buttons[1]) { if (s.btnHref2) { buttons[1].setAttribute('href', url(s.btnHref2)); content(buttons[1], s.btnText2 || 'Подробнее'); } else buttons[1].remove(); }
    if (!n.querySelector('.panel__buttons a')) n.querySelector('.panel__buttons').remove();
    return el.outerHTML;
  }
  function composed(s, key, render) {
    var variant = key === 'cards' ? s.cardsVariant : s.gridVariant || s.sliderVariant;
    if (!variant || /(?:_0|^0)$/.test(variant)) return render(s);
    var inside = /2$/.test(variant);
    return panel({ title: inside ? '' : s.heading, panelHeading: inside ? s.heading : '', level: s.level,
      titleSize: s.titleSize, panelSize: s.titleSize, introParas: list(s), paragraphs: s.paragraphs, img: s.img, reverse: s.reverse, anchor: s.anchor }) +
      render(Object.assign({}, s, { title: '', heading: '', intro: '', introParas: [], anchor: '' }));
  }
  function renderCards(s) {
    return composed(s, 'cards', function (v) {
      var el = body(template('b05', v), v);
      repeat(el, '.card__item', v.cards, function (n, c) {
        heading(n, 'h3', c.title, c.level, +c.level === 3 ? 3 : 5); image(n, '.card__img', c.img, c.title);
        var info = n.querySelector('.card__info');
        paragraphs(info, c.paras || [c.text || '']);
        var texts = info.querySelectorAll(':scope > .text');
        if (texts.length > 1) {
          // Stretch the text as a whole so the gaps between paragraphs stay fixed.
          var body = document.createElement('div'); body.className = 'text';
          texts[0].before(body); body.append(...texts);
        }
        button(n, '.coral-button', c.href || c.btnHref, c.button || c.btnText || 'Цены');
      }); return el.outerHTML;
    });
  }
  function renderGrid(s) {
    if (s.family !== 'b10' && s.family !== 'b11') return '<section class="coral"><p class="text">Этот старый вид плашек требует замены на эталонный блок. Содержимое сохранено в редакторе.</p></section>';
    return composed(s, 'grid', function (v) {
      var el = body(template(v.family, v), v), icon = v.family === 'b10', cls = icon ? 'point' : 'pad';
      var box = el.querySelector('.' + cls), count = (v.cards || []).length;
      box.className = cls + ' ' + cls + '--' + (count === 4 || count === 5 ? count : 6);
      repeat(box, '.' + cls + '__block', v.cards, function (n, c) {
        if (icon) {
          heading(n, '.point__title', c.title, 3, 5);
          if(c.icon) {
            var holder=n.querySelector('.point__icon'), t=document.createElement('template');t.innerHTML=c.icon;
            var graphic=t.content.firstElementChild;
            if(graphic && graphic.tagName.toLowerCase()==='svg') {
              Array.from(graphic.querySelectorAll('*')).forEach(function(part){
                if(!/^(g|path|circle|rect|line|polyline|polygon|ellipse|defs|clippath|title)$/i.test(part.tagName))part.remove();
              });
              [graphic].concat(Array.from(graphic.querySelectorAll('*'))).forEach(function(part){Array.from(part.attributes).forEach(function(a){if(!/^(xmlns|width|height|viewBox|fill|fill-rule|clip-rule|clip-path|id|d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|points|transform|stroke|stroke-width|stroke-linecap|stroke-linejoin|opacity|fill-opacity)$/i.test(a.name))part.removeAttribute(a.name);});});
              holder.replaceChildren(graphic);
            } else if(graphic && graphic.tagName==='IMG') {
              var src=graphic.getAttribute('src')||'';holder.replaceChildren();
              if(url(src)||/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)){var img=document.createElement('img');img.src=src;img.alt='';img.width=24;img.height=24;holder.appendChild(img);}
            } else content(holder,c.icon);
          }
        }
        paragraphs(n, c.paras || [c.text || '']);
      }); return el.outerHTML;
    });
  }
  function renderContacts(s) {
    var el = body(template('b04', s), s);
    repeat(el, '.contacts__block', s.blocks, function (n, b) {
      set(n, '.contacts__tel', b.tel); set(n, '.contacts__text', b.text);
      button(n, '.contacts__link', 'tel:' + String(b.tel || '').replace(/[^\d+]/g, ''), 'Позвонить');
    }); return el.outerHTML;
  }
  function renderFaq(s, plain) {
    var el = template(plain ? 'b22' : 'b15', s);
    if (!plain) top(el, s);
    repeat(el, plain ? 'details' : '[itemprop="mainEntity"]', s.items, function (n, it) {
      heading(n, 'summary h2,summary h3', it.q, plain ? 2 : 3);
      var answers = it.aParas || [it.a || ''], body = n.querySelector('.coral-toggle__body');
      if (plain) paragraphs(body, answers);
      else repeat(body, 'p[itemprop="acceptedAnswer"]', answers, function (p, answer) {
        content(p.querySelector('[itemprop="text"]'), answer);
      });
    }); return (plain && (s.title || list(s).length) ? renderText({heading:s.title,level:s.level,paragraphs:list(s)}) : '') + el.outerHTML;
  }
  function renderSlider(s) {
    return composed(s, 'slider', function (v) {
      var el = body(template('b14', v), v);
      repeat(el, '.swiper-slide', v.slides, function (n, sl) {
        heading(n, '.slider__title', sl.title, 3); image(n, '.slider__img', sl.img, sl.title);
        paragraphs(n.querySelector('.slider__info'), sl.paras || [sl.text || '']);
      }); return el.outerHTML;
    });
  }
  function renderTable(s) {
    var el = template('b19', s), box = el.querySelector('.turkey-hotels__content');
    heading(el, 'h3', s.subtitle, 3); top(el, s, box);
    var tr = el.querySelector('thead tr'); repeat(tr, 'th', s.header, function (n, text) { content(n, text); });
    repeat(el.querySelector('tbody'), 'tr', s.rows, function (n, row) { repeat(n, 'td', row, function (td, text) { content(td, text); }); });
    var note = el.querySelector('.turkey-hotels__note'); if (note) { if (s.note) content(note, s.note); else note.remove(); }
    return el.outerHTML;
  }
  function renderTabs(s) {
    var el = body(template('b16', s), s);
    repeat(el, '.tabs__tab', s.tabs, function (n, t, i) {
      content(n, t.label); n.dataset.tab = i + 1; n.classList.toggle('tabs__tab--active', i === 0);
      n.classList.toggle('coral-button--neutral', i !== 0); n.setAttribute('aria-pressed', i === 0);
    });
    repeat(el, '.tabs__pane', s.tabs, function (n, t, i) {
      n.dataset.tab = i + 1; n.classList.toggle('tabs__pane--active', i === 0);
      var args = { heading: t.heading, panelHeading: t.heading, paragraphs: String(t.content || '').split(/\n+/), img: t.img, reverse: t.reverse, level: t.level, titleSize: t.titleSize };
      var html = t.type === 'panel' ? panel(Object.assign(args, { heading: '' })) : renderText(args);
      var tmp = document.createElement('template'); tmp.innerHTML = html;
      n.replaceChildren(...tmp.content.firstElementChild.childNodes);
    }); return el.outerHTML;
  }
  function renderBigCard(s) {
    var el = template('b17', s); top(el, { title: s.secTitle, intro: s.secIntro });
    heading(el, '.big-card__title', s.title, s.level);
    paragraphs(el.querySelector('.big-card__block'), s.paragraphs || []);
    image(el, '.big-card__photo', s.bg, s.title);
    el.querySelector('source').setAttribute('srcset', url(s.bgMobile || s.bg));
    button(el, '.coral-button', s.href, s.button); return el.outerHTML;
  }
  function renderClimate(s) {
    var el = template('b18', s);
    heading(el, '.weather__info h2', s.heading, s.level);
    paragraphs(el.querySelector('.weather__info'), list(s));
    repeat(el, '.weather__block', s.seasons, function (n, sn) {
      set(n, '.weather__title', sn.title); var texts = n.querySelectorAll('.weather__text'); content(texts[0], sn.day); content(texts[1], sn.water);
    }); return el.outerHTML;
  }
  function renderSeo(s) {
    var el = body(template('b20', s), s);
    repeat(el, 'details', s.columns, function (n, c) {
      set(n, 'summary h3', c.title);
      repeat(n, 'li', c.links, function (li, l) { var a = li.querySelector('a'); content(a, l.text); a.setAttribute('href', url(l.href)); a.setAttribute('rel', 'noopener noreferrer'); });
    }); return el.outerHTML;
  }
  function renderHotels(s) {
    var el = body(template('b21', s), s);
    repeat(el, '.hotels__block', s.hotels, function (n, h, i) {
      n.className = 'hotels__block hotels__block--' + (i % 4 + 1);
      heading(n, '.hotels__title', h.href ? '<a href="'+attr(url(h.href))+'">'+(h.name||'')+'</a>' : h.name, 3, 5); paragraphs(n.querySelector('.hotels__info'), h.paragraphs || []);
      image(n, '.hotels__photo', h.img, h.name);
    }); return el.outerHTML;
  }
  function renderHotelRating(s) {
    return (s.hotels || []).map(function (h, i) {
      var name = (h.rank ? h.rank + ' ' : '') + (h.href ? '<a href="' + attr(url(h.href)) + '">' + (h.name || '') + '</a>' : h.name);
      return panel({ anchor: i ? '' : s.anchor, title: i ? '' : s.secTitle, introParas: i ? [] : s.introParas,
        panelHeading: name, panelLevel: s.level, panelSize: s.titleSize, paragraphs: h.paragraphs || h.paras || [],
        img: h.img, reverse: i % 2 ? !s.reverse : s.reverse, btnHref: h.href, btnText: 'Выбрать тур' });
    }).join('\n');
  }
  function renderNav(items) {
    var el = template('b02');
    repeat(el, '.anchor-nav__link', items, function (n, it) { content(n, it.label); n.setAttribute('href', '#' + it.anchor); });
    return el.outerHTML;
  }
  function splitHeadingLink(txt) {
    var s = String(txt || ''), m = s.match(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
    return m ? { text: s.slice(0, m.index) + m[2] + s.slice(m.index + m[0].length), href: m[1] } : { text: s, href: '' };
  }
  function ctaLine(href, indent, text) { return href ? (indent || '') + '<a href="' + attr(url(href)) + '" class="coral-button mt-16" target="_blank" rel="noopener noreferrer">' + (text || 'Выбрать тур') + '</a>\n' : ''; }
  var R = { b01_0: renderBanner, b03_0: renderText, b04_0: renderContacts, b05_0: renderCards,
    b05_1: renderCards, b05_2: renderCards, b10_0: renderGrid, b10_1: renderGrid, b10_2: renderGrid, b11_0: renderGrid,
    b14_0: renderSlider, b14_1: renderSlider, b14_2: renderSlider, b15_0: function(s){return renderFaq(s,false);},
    b22_0: function(s){return renderFaq(s,true);}, b16_0: renderTabs, b17_0: renderBigCard,
    b18_0: renderClimate, b19_0: renderTable, b20_0: renderSeo, b21_0: renderHotels };
  ['b06','b07','b08','b09'].forEach(function(k){[0,1,2].forEach(function(v){R[k+'_'+v]=renderGrid;});});
  return { configure: configure, splitTemplate: splitTemplate, formatCode: formatCode, RENDERERS: R, renderPanel: panel, renderText: renderText,
    renderHotelRating: renderHotelRating, renderNav: renderNav, content: content, paragraphs: paragraphs,
    splitHeadingLink: splitHeadingLink, ctaLine: ctaLine, CTA_TEXT: 'Выбрать тур',
  };
});
