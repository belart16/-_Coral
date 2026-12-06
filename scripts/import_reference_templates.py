"""Extract the supplied Confluence exports; preserve their CSS/HTML/JS."""
import email
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'b00': ('Сборка+страницы', 'Общие стили'),
    'b01': ('Баннер+', 'Баннер для НЛП страниц'),
    'b02': ('Навигация+', 'Навигация (панель якорей)'),
    'b04': ('Контакты', 'Контакты'),
    'b05': ('Карточка', 'Карточки'),
    'b10': ('Текст+с+иконкой', 'Текст с иконкой'),
    'b11': ('Плашка+', 'Плашка с текстом'),
    'b12': ('Текст+с+картинкой', 'Текст с картинкой'),
    'b13': ('Текстовый+', 'Текстовый блок'),
    'b14': ('Слайдер', 'Слайдер'),
    'b15': ('Вопросы+', 'Вопросы и ответы (FAQ) с микроразметкой'),
    'b16': ('Табы+', 'Табы'),
    'b17': ('Текст+на+большой', 'Текст на большой картинке'),
    'b18': ('Климат', 'Климат'),
    'b19': ('Таблица+', 'Таблица'),
    'b20': ('SEO+', 'SEO ссылки'),
    'b21': ('Отели', 'Отели'),
    'b22': ('Раскрывашка+', 'Раскрывашка (аккордеон)'),
}

class Export(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.code = []
        self.current = None
        self.text = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('style', 'script'): self.skip += 1
        if tag == 'pre': self.current = []
        if tag in ('p', 'li', 'h1', 'h2', 'h3', 'br'): self.text.append('\n')

    def handle_endtag(self, tag):
        if tag in ('style', 'script'): self.skip -= 1
        if tag == 'pre' and self.current is not None:
            self.code.append(''.join(self.current).replace('\r', '').strip() + '\n')
            self.current = None
        if tag in ('p', 'li', 'h1', 'h2', 'h3'): self.text.append('\n')

    def handle_data(self, data):
        if self.current is not None: self.current.append(data)
        elif not self.skip: self.text.append(data)

def main(source):
    blocks, descriptions, provenance = [], {}, {}
    for slug, (prefix, name) in SOURCES.items():
        matches = list(source.glob(prefix + '*.doc'))
        assert len(matches) == 1, (prefix, matches)
        file = matches[0]
        message = email.message_from_bytes(file.read_bytes())
        part = next(p for p in message.walk() if p.get_content_type() == 'text/html')
        parsed = Export()
        parsed.feed(part.get_payload(decode=True).decode('utf-8'))
        code = parsed.code[-1]
        assert '<style>' in code if slug == 'b00' else '<section' in code
        (ROOT / 'data/codes' / (slug + '_0.txt')).write_text(code, encoding='utf-8')
        descriptions[slug] = '\n\n'.join(line.strip() for line in ''.join(parsed.text).splitlines()
                                         if line.strip() and line.strip() not in ('HTML', 'Expand source', 'Print'))
        blocks.append(dict(slug=slug, name=name, purpose='Эталон Coral · ' + name,
                           variants=[dict(vslug=slug+'_0', label=None, code='codes/'+slug+'_0.txt', preview=None)]))
        provenance[slug] = dict(file=file.name, sha256=hashlib.sha256(code.encode()).hexdigest())
    catalog = dict(title='Справочник кода — библиотека блоков',
                   subtitle_html='Эталонные шаблоны Coral Travel · <span class="count">{TOTAL} блоков</span>',
                   instruction_images={}, groups=[dict(title='Эталонные шаблоны Coral', blocks=blocks)])
    for name, data in [('blocks', catalog), ('descriptions', descriptions), ('reference-sources', provenance)]:
        (ROOT / 'data' / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    # Old variants are recoverable from the pre-migration backup, not offered as references.
    for file in (ROOT / 'data/codes').glob('b*.txt'):
        if file.stem not in {slug+'_0' for slug in SOURCES}: file.unlink()
    print('Extracted', len(blocks), 'reference templates')

if __name__ == '__main__':
    main(Path(sys.argv[1]))
