// Тест парсера текстовки. Запуск из папки проекта: node tests/tz_parser.test.js
// Молчит и печатает «ok», если всё в порядке; иначе падает с описанием, что сломалось.
const assert = require('assert');
const P = require('../assets/tz_parser.js');
const H = (s) => P.asHeading(s);
for (const raw of ['1. <h2> Шанхай', '<h2>1. Шанхай</h2>', '1) H2: Шанхай', '## 1. <Н2> Шанхай', '1. Шанхай [H2]', '1. Шанхай <h2>']) {
  assert.deepStrictEqual(H(raw), {level:2,text:raw.startsWith('1)')?'1) Шанхай':'1. Шанхай'}, raw);
}
assert.strictEqual(H('1. Обычный пункт списка'),null);
assert.deepStrictEqual(H('1. Шанхай <h2> — мегаполис'),{level:2,text:'1. Шанхай — мегаполис'});
assert.deepStrictEqual(P.parse('<b>Title:</b> Свадебный тур\n**Description** — Медовый месяц\nСсылка (путь): main/thailand/weddingregthailand\n<h1>Таиланд').meta,
  {title:'Свадебный тур',description:'Медовый месяц',url:'main/thailand/weddingregthailand'});
// краткая схема разбора: «H2:p,list[ol] | …»
const shape = (txt) => P.parse(txt).sections.map((s) => (s.heading ? 'H' + s.heading.level : s.isLead ? 'lead' : '—') + ':' +
  s.items.map((i) => i.type + (i.type === 'list' ? '[' + (i.ordered ? 'ol' : 'ul') + ']' : '')).join(',')).join(' | ');

// метки уровня в тексте, когда стиль в Word не проставлен
assert.deepStrictEqual(H('H2: Краткая история и интересные легенды'), { level: 2, text: 'Краткая история и интересные легенды' });
assert.deepStrictEqual(H('Н3. Кому подходит'), { level: 3, text: 'Кому подходит' }); // кириллическая Н
assert.deepStrictEqual(H('(H2) Почему стоит попробовать'), { level: 2, text: 'Почему стоит попробовать' });
assert.deepStrictEqual(H('[h4] — Детали'), { level: 4, text: 'Детали' });
assert.deepStrictEqual(H('H2 Что взять с собой'), { level: 2, text: 'Что взять с собой' });
assert.deepStrictEqual(H('<h3>H3: Заголовок</h3>'), { level: 3, text: 'Заголовок' }); // дубль метки вырезается
assert.deepStrictEqual(H('<Н2>Заголовок'), { level: 2, text: 'Заголовок' });
assert.deepStrictEqual(H('<b>H2: Краткая история</b>'), { level: 2, text: 'Краткая история' }); // жирный из .docx не мешает
// не заголовки
assert.strictEqual(H('H2O — формула воды, которую знают все'), null);
assert.strictEqual(H('Обычный абзац текста.'), null);
assert.strictEqual(H('H2: ' + 'очень длинный текст '.repeat(10)), null);
assert.strictEqual(H('H2:'), null);
assert.strictEqual(H('<b>Атмосфера.</b> В хорошем салоне'), null);

// таблица под подводкой — отдельный блок, подводка без таблицы
const r = P.parse(['<h1>Тайский массаж', 'https://www.shutterstock.com/x', 'Вводный абзац 1.', 'Вводный абзац 2.',
  '| Параметр | Информация |', '| Тип | Практика |', '| Масло | Нет |',
  'H2: Почему стоит попробовать', 'Атмосфера.', 'H3: Уникальность', 'Текст.'].join('\n'));
assert.strictEqual(r.sections.map((s) => (s.heading ? 'H' + s.heading.level : s.isLead ? 'lead' : '—') + ':' + s.items.map((i) => i.type).join(',')).join(' | '),
  'H1:image | lead:p,p | —:table | H2:p,sub,p');
assert.strictEqual(r.sections[3].heading.text, 'Почему стоит попробовать');
// таблица в обычной H2-секции остаётся при своём заголовке и вводном абзаце
assert.strictEqual(shape('<h2>Цены\nВводный.\n| a | b |\n| 1 | 2 |'), 'H2:p,table');

// списки
assert.strictEqual(shape('<h2>Топ\n1. Пхукет — лучшие пляжи.\n2. Самуи.'), 'H2:list[ol]');
assert.strictEqual(shape('<h2>Что взять\n- крем\n— шляпу\n• воду'), 'H2:list[ul]');
assert.strictEqual(shape('<h2>Пляжи\n— Пхукет — лучшие пляжи страны\n— Самуи'), 'H2:list[ul]'); // тире внутри пункта — всё ещё список
assert.strictEqual(shape('<h2>История\n1938. В этом году открылся первый салон.'), 'H2:p'); // год — не номер пункта
assert.strictEqual(shape('<h2>Отзывы\n— Было здорово, — говорит турист.\n— Вернёмся ещё!'), 'H2:p,p'); // диалог — абзацы, и реплика без ремарки тоже
assert.strictEqual(shape('<h2>Отзывы\n— Вернёмся ещё!\n— Обязательно, — улыбается гид.'), 'H2:p,p'); // ремарка ниже реплики
assert.strictEqual(shape('<h2>Что взять\n— крем\n— шляпу\n\n— Было здорово, — говорит турист.'), 'H2:list[ul],p'); // список, пустая строка, реплика — список не задет
assert.strictEqual(shape('<h2>Отзывы\n— Вернёмся ещё!'), 'H2:list[ul]'); // одна реплика без ремарки неотличима от пункта

// URL страницы в шапке: адрес страницы берётся, сток-картинка до H1 — нет
assert.strictEqual(P.parse('URL: https://www.coral.ru/tours/thailand/excursions/\n<h1>T\nтекст').meta.url, 'tours/thailand/excursions');
assert.strictEqual(P.parse('https://www.shutterstock.com/ru/image-photo/x-123\n<h1>T\nтекст').meta.url, undefined);
assert.strictEqual(P.parse('https://b2ccdn.coral.ru/content/img/x.webp\n<h1>T\nтекст').meta.url, undefined);

// шапка «Рейтингов отелей»: ссылка, Title:, Description: перед H1
const rm = P.parse('https://www.coral.ru/poleznaya-informatsiya/gid-po-otdyhu/rejting-otelej-mujne/\nTitle: Лучшие отели Муйне\nDescription: Топ отелей Муйне\n<h1>Топ 7 отелей Муйне').meta;
assert.deepStrictEqual(rm, { url: 'poleznaya-informatsiya/gid-po-otdyhu/rejting-otelej-mujne', title: 'Лучшие отели Муйне', description: 'Топ отелей Муйне' });
// шапка «Расширения структуры»: таблица title/description и «url:» после H1; ссылка разорвана Word с чужим href
const rs = P.parse(['<h1>Туры в Пекин в апреле', '', '| title | description |', '| Туры в Пекин в апреле – цены | Цены на туры в Пекин |', '',
  'url: <a href="https://www.coral.ru/main/turkey/antalya/yanvar/" class="text">https://www.coral.ru/main/china/beijing/aprel/</a>', '', 'Апрель – отличное время.'].join('\n'));
assert.deepStrictEqual(rs.meta, { title: 'Туры в Пекин в апреле – цены', description: 'Цены на туры в Пекин', url: 'main/china/beijing/aprel' });
assert.strictEqual(rs.sections.map((s) => (s.heading ? 'H' + s.heading.level : s.isLead ? 'lead' : '—') + ':' + s.items.map((i) => i.type).join(',')).join(' | '), 'H1: | lead:p'); // ни таблицы, ни строки url в подводке
// обычная таблица с другими заголовками остаётся таблицей
assert.strictEqual(shape('<h2>Цены\n| Title | Цена |\n| Тур | 500 |'), 'H2:table');

// текст без заголовков ничего не даёт (импорт показывает сообщение)
assert.strictEqual(P.parse('Просто текст.\nЕщё абзац.').sections.length, 0);

console.log('ok');

// Page slugs belong to metadata, not hotel links or body text.
assert.strictEqual(P.parse('Title: Test\nDescription: Description\nrejting-otelej-side-1-liniya\n<h1>Heading').meta.url,'rejting-otelej-side-1-liniya');
assert.strictEqual(P.parse('URL: rejting-otelej-side-1-liniya\n<h1>Heading').meta.url,'rejting-otelej-side-1-liniya');
assert.strictEqual(P.parse('<h1>Heading\nword-with-hyphens').meta.url,undefined);
