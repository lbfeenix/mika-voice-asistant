"""Bounded local attachment validation and Responses input construction."""
import base64
import binascii
import io
from pathlib import PurePosixPath
import zipfile
from xml.etree import ElementTree

MAX_FILE = 5 * 1024 * 1024
MAX_TOTAL = 10 * 1024 * 1024
MIMES = {'.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp',
         '.pdf':'application/pdf', '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         '.txt':'text/plain', '.md':'text/markdown', '.csv':'text/csv', '.json':'application/json'}


def decode_attachments(items):
    if items is None:
        return []
    if not isinstance(items, list) or len(items) > 4:
        raise ValueError('K otázce lze přiložit nejvýše 4 soubory.')
    result, total, text_total = [], 0, 0
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str) or not isinstance(item.get('data'), str):
            raise ValueError('Neplatná příloha.')
        name = item['name'].replace('\\','/').split('/')[-1]
        if not name or len(name) > 180 or any(ord(c) < 32 for c in name):
            raise ValueError('Neplatný název přílohy (max. 180 znaků).')
        suffix = PurePosixPath(name).suffix.lower()
        if suffix not in MIMES:
            raise ValueError('Podporovány jsou PNG, JPG, WebP, PDF, DOCX, TXT, MD, CSV a JSON.')
        if len(item['data']) > (MAX_FILE + 2) // 3 * 4:
            raise ValueError('Jeden soubor může mít nejvýše 5 MB.')
        try:
            data = base64.b64decode(item['data'], validate=True)
        except (ValueError, binascii.Error):
            raise ValueError('Poškozená data přílohy.') from None
        total += len(data)
        if not 0 < len(data) <= MAX_FILE or total > MAX_TOTAL:
            raise ValueError('Jeden soubor může mít nejvýše 5 MB, všechny přílohy dohromady 10 MB.')
        text = None
        if suffix in ('.png','.jpg','.jpeg','.webp'):
            valid = data.startswith(b'\x89PNG\r\n\x1a\n') if suffix == '.png' else data.startswith(b'\xff\xd8\xff') if suffix in ('.jpg','.jpeg') else data[:4] == b'RIFF' and data[8:12] == b'WEBP'
            if not valid:
                raise ValueError('Soubor neodpovídá zvolenému formátu obrázku.')
            kind = 'image'
        elif suffix == '.pdf':
            if not data.startswith(b'%PDF-'):
                raise ValueError('Soubor není platné PDF.')
            kind = 'pdf'
        elif suffix == '.docx':
            try:
                with zipfile.ZipFile(io.BytesIO(data)) as archive:
                    info = archive.getinfo('word/document.xml')
                    if info.file_size > 2 * 1024 * 1024:
                        raise ValueError('Dokument DOCX obsahuje příliš mnoho textu.')
                    xml = archive.read(info)
                if b'<!DOCTYPE' in xml.upper() or b'<!ENTITY' in xml.upper():
                    raise ValueError('Nepodporovaný obsah dokumentu DOCX.')
                root = ElementTree.fromstring(xml)
                ns = {'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
                text = '\n'.join(''.join(p.itertext()) if not p.findall('.//w:t',ns) else ''.join(t.text or '' for t in p.findall('.//w:t',ns)) for p in root.findall('.//w:p',ns))
            except (zipfile.BadZipFile, KeyError, ElementTree.ParseError, RuntimeError):
                raise ValueError('Dokument DOCX se nepodařilo přečíst; zkus PDF nebo TXT.') from None
            kind = 'text'
        else:
            try:
                text = data.decode('utf-8-sig')
            except UnicodeDecodeError:
                raise ValueError('Textové přílohy musí být v kódování UTF-8.') from None
            if '\x00' in text:
                raise ValueError('Textová příloha obsahuje binární data.')
            kind = 'text'
        if text is not None:
            text_total += len(text)
            if not text.strip() or len(text) > 60000 or text_total > 100000:
                raise ValueError('Text příloh musí být neprázdný, do 60 000 znaků na soubor a 100 000 znaků dohromady.')
        result.append({'name':name,'mime':MIMES[suffix],'kind':kind,'data':data,'text_content':text})
    return result


def model_input(history, load):
    result, total, text_total = [], 0, 0
    for message in history:
        attachments = message.get('attachments', []) if message['role']=='user' else []
        if not attachments:
            result.append({'role':message['role'],'content':message['content']})
            continue
        content = [{'type':'input_text','text':message['content']}]
        for metadata in attachments:
            item = load(metadata['id'])
            total += len(item['data'])
            if total > 20 * 1024 * 1024:
                raise ValueError('Přílohy v kontextu přesáhly 20 MB. Začni nový rozhovor nebo použij menší soubory.')
            if item['kind'] == 'text':
                text_total += len(item['text_content'])
                if text_total > 100000:
                    raise ValueError('Text příloh v kontextu přesáhl 100 000 znaků. Začni nový rozhovor.')
                content.append({'type':'input_text','text':'Obsah přílohy '+item['name']+':\n'+item['text_content']})
            else:
                url = 'data:'+item['mime']+';base64,'+base64.b64encode(item['data']).decode('ascii')
                content.append({'type':'input_image','image_url':url,'detail':'high'} if item['kind']=='image' else {'type':'input_file','filename':item['name'],'file_data':url})
        result.append({'role':message['role'],'content':content})
    return result
