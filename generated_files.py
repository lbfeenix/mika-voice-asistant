"""Restricted text artifact protocol: plain UTF-8 files, never executable tools."""
import json
import re

INSTRUCTIONS = ''' Pokud uživatel žádá vytvořit soubor ke stažení ve formátu TXT, Markdown, CSV nebo JSON,
vrať jeho úplný obsah v samostatném bloku s přesným záhlavím ````file:nazev.csv (nebo .txt, .md, .json),
novým řádkem, obsahem a ukončovacím řádkem ````. Čtyři zpětné apostrofy umožňují vložené běžné bloky kódu.
Aplikace blok po dokončení odpovědi uloží jako soubor
a sama přidá skutečný odkaz ke stažení. Nepiš vymyšlené sandboxové ani lokální cesty či odkazy.
Používej nejvýše 4 soubory, jednoduchý název bez adresáře a obsah v UTF-8. JSON musí být platný JSON.
Tento formát používej pouze pro výslovně požadované soubory, ne běžné ukázky kódu.
Soubory se pouze zapisují, žádný kód se nespouští. Generátor obrázků ani převod do PDF/DOCX k dispozici nemáš.'''


def generated_files(text):
    results = []
    matches=list(re.finditer(r'^(`{3,})file:([^\r\n]+)\r?\n([\s\S]*?)^\1[ \t]*\r?$', text, re.MULTILINE))
    if len(matches)!=len(re.findall(r'^`{3,}file:',text,re.MULTILINE)):
        raise ValueError('Model nedokončil všechny bloky souborů; soubory nebyly uloženy.')
    for match in matches:
        name, content = match.group(2).strip(), match.group(3)
        if not re.fullmatch(r'[^/\\\x00-\x1f]{1,170}\.(?:txt|md|csv|json)', name, re.IGNORECASE):
            raise ValueError('Model vrátil nepodporovaný název výstupního souboru.')
        data = content.encode('utf-8')
        if not 0 < len(data) <= 1024 * 1024 or len(results) >= 4:
            raise ValueError('Výstupní soubor překročil povolenou velikost nebo počet souborů.')
        suffix = name.rsplit('.', 1)[1].lower()
        if suffix == 'json':
            try:
                json.loads(content, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
            except ValueError:
                raise ValueError('Model nevytvořil platný soubor JSON. Požádej o opravu.') from None
        mime = {'txt':'text/plain','md':'text/markdown','csv':'text/csv','json':'application/json'}[suffix]
        results.append({'name':name,'mime':mime,'kind':'text','data':data,'text_content':None})
    if '```file:' in text and not results:
        raise ValueError('Model nedokončil blok souboru; soubor nebyl uložen.')
    return results
