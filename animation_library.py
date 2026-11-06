"""Persistent, self-contained VRM Animation files (separate from avatar models)."""
from animation_interactions import valid_click_rules
import json
import math
import re
import struct
import uuid
from storage import now, valid_animation_commands

MAX_ANIMATION_BYTES = 10 * 1024 * 1024
ANIMATION_EVENTS = {'wake', 'stop', 'question-end', 'thinking', 'speaking'}
DEFAULT_RULES = {'description': '', 'idleEnabled': False, 'events': [], 'cooldown': 30, 'commands': [], 'clickEnabled': False, 'clickParts': []}


def animation_metadata(data):
    try:
        if not 20 <= len(data) <= MAX_ANIMATION_BYTES:
            raise ValueError('VRMA musí mít nejvýše 10 MiB.')
        magic, version, length = struct.unpack_from('<4sII', data)
        if magic != b'glTF' or version != 2 or length != len(data):
            raise ValueError('Soubor není binární VRMA/glTF 2.0.')
        offset, doc, binary = 12, None, None
        while offset < length:
            size, kind = struct.unpack_from('<II', data, offset)
            offset += 8
            if size % 4 or offset+size > length:
                raise ValueError('Poškozená struktura VRMA.')
            if doc is None:
                if kind != 0x4E4F534A or size > 2*1024*1024:
                    raise ValueError('Chybí JSON část VRMA.')
                doc = json.loads(data[offset:offset+size])
            elif kind == 0x004E4942:
                binary = memoryview(data)[offset:offset+size]
            elif kind == 0x4E4F534A:
                raise ValueError('Více JSON částí VRMA.')
            offset += size
        ext = doc['extensions']['VRMC_vrm_animation']
        if doc['asset']['version'] != '2.0' or ext['specVersion'] != '1.0':
            raise ValueError('Podporováno je VRMA 1.0.')
        nodes, animations = doc['nodes'], doc['animations']
        if not 1 <= len(nodes) <= 512 or not 1 <= len(animations) <= 20:
            raise ValueError('VRMA má příliš mnoho uzlů nebo klipů.')
        bones = ext['humanoid']['humanBones']
        if 'hips' not in bones or not bones:
            raise ValueError('VRMA nemá humanoidní kostru s pánví.')
        for bone in bones.values():
            if type(bone['node']) is not int or not 0 <= bone['node'] < len(nodes):
                raise ValueError('Neplatná kostra VRMA.')
        visiting, visited, parents = set(), set(), set()
        def visit(index, depth=0):
            if type(index) is not int or not 0 <= index < len(nodes) or index in visiting or depth > 128:
                raise ValueError('Neplatná nebo cyklická kostra VRMA.')
            if index in visited:
                return
            visiting.add(index)
            for child in nodes[index].get('children', []):
                if type(child) is not int or child in parents:
                    raise ValueError('Neplatní rodiče kostry VRMA.')
                parents.add(child)
                visit(child, depth+1)
            visiting.remove(index)
            visited.add(index)
        for index in range(len(nodes)):
            visit(index)
        if doc.get('meshes') or doc.get('images') or doc.get('textures'):
            raise ValueError('Vyber samostatnou animaci VRMA bez modelu a textur.')
        stack = [(doc, 0)]
        while stack:
            value, depth = stack.pop()
            if depth > 64:
                raise ValueError('VRMA má příliš hlubokou strukturu.')
            if isinstance(value, dict):
                if 'uri' in value:
                    raise ValueError('VRMA musí obsahovat všechna data uvnitř binárního souboru, bez odkazů.')
                stack.extend((item, depth+1) for item in value.values())
            elif isinstance(value, list):
                stack.extend((item, depth+1) for item in value)
        meta = {'clips': len(animations), 'bones': len(bones)}
        if animations[0].get('samplers'):
            duration = 0.0
            for sampler in animations[0]['samplers']:
                accessor = doc['accessors'][sampler['input']]
                if accessor['componentType'] != 5126 or accessor['type'] != 'SCALAR':
                    raise ValueError('Neplatné časové klíče VRMA.')
                view = doc['bufferViews'][accessor['bufferView']]
                offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
                stride, count = view.get('byteStride', 4), accessor['count']
                if binary is None or type(count) is not int or not 0 < count <= 1000000 or stride < 4 or offset < 0 or offset+(count-1)*stride+4 > len(binary):
                    raise ValueError('Neúplné časové klíče VRMA.')
                for index in range(count):
                    value = struct.unpack_from('<f', binary, offset+index*stride)[0]
                    if not math.isfinite(value) or not 0 <= value <= 120:
                        raise ValueError('Animace musí mít délku do 120 sekund.')
                    duration = max(duration, value)
            meta['duration'] = round(duration, 4)
        return meta
    except (KeyError, TypeError, AttributeError, struct.error, UnicodeError, RecursionError):
        raise ValueError('Neplatný nebo neúplný soubor VRMA.') from None


class AnimationLibrary:
    def __init__(self, store):
        self.store = store

    def catalog(self):
        with self.store.lock, self.store.connection() as db:
            items = []
            for row in db.execute('SELECT * FROM avatar_animations ORDER BY created_at,id').fetchall():
                meta = json.loads(row['meta'])
                if 'duration' not in meta:
                    meta = {**meta, **animation_metadata(self.store.files.read(row))}
                    db.execute('UPDATE avatar_animations SET meta=? WHERE id=?', (json.dumps(meta), row['id']))
                items.append({'id': row['id'], 'name': row['name'], 'size': row['size'],
                              **meta, 'rules': {**DEFAULT_RULES, **meta.get('rules', {})}, 'url': '/api/animations/file?id='+row['id']})
            return {'items': items}


    def upload(self, name, data):
        if not isinstance(name, str) or not re.fullmatch(r'[^/\\\x00-\x1f]{1,160}\.vrma', name, re.I):
            raise ValueError('Vyber soubor s příponou .vrma a názvem bez adresáře.')
        meta = animation_metadata(data)
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute('SELECT COUNT(*) FROM avatar_animations').fetchone()[0] >= 100:
                    raise ValueError('Knihovna už obsahuje 100 animací.')
                item = self.store.files.save(name, data)
                identifier = uuid.uuid4().hex
                try:
                    db.execute('INSERT INTO avatar_animations VALUES (?,?,?,?,?,?,?)',
                               (identifier, name[:-5], item['path'], item['size'], item['sha256'], json.dumps(meta), now()))
                except Exception:
                    self.store.files.remove(item['path'])
                    raise
            self.store.backup_safe()
            return identifier

    def update(self, body):
        identifier, name = body.get('id'), body.get('name')
        description, idle = body.get('description', ''), body.get('idleEnabled', False)
        events, cooldown = body.get('events', []), body.get('cooldown', 30)
        commands = body.get('commands', [])
        if not valid_click_rules(body):
            raise ValueError('Neplatné přiřazení dvojkliku na avatara.')
        if not valid_animation_commands(commands):
            raise ValueError('Zadej nejvýše 12 hlasových povelů, každý na 1–120 znaků.')
        if not isinstance(identifier, str) or not isinstance(name, str) or not 1 <= len(name.strip()) <= 160 or any(ord(c)<32 for c in name):
            raise ValueError('Název animace musí mít 1–160 znaků.')
        if not isinstance(description, str) or len(description)>1000 or any(ord(c)<32 and c not in '\n\r\t' for c in description):
            raise ValueError('Popis musí mít nejvýše 1000 znaků.')
        if type(idle) is not bool or not isinstance(events, list) or not all(isinstance(event,str) and event in ANIMATION_EVENTS for event in events) or len(set(events))!=len(events):
            raise ValueError('Neplatné přiřazení animace.')
        if type(cooldown) is not int or not 0 <= cooldown <= 3600:
            raise ValueError('Odstup opakování musí být 0–3600 sekund.')
        with self.store.lock:
            with self.store.connection() as db:
                row=db.execute('SELECT meta FROM avatar_animations WHERE id=?',(identifier,)).fetchone()
                if row is None:
                    raise ValueError('Animace nebyla nalezena.')
                meta=json.loads(row['meta'])
                meta['rules']={'description':description, 'idleEnabled':idle, 'events':events, 'cooldown':cooldown, 'commands':[text.strip() for text in commands], 'clickEnabled':body.get('clickEnabled',False), 'clickParts':body.get('clickParts',[])}
                db.execute('UPDATE avatar_animations SET name=?,meta=? WHERE id=?',(name.strip(),json.dumps(meta,ensure_ascii=False),identifier))
            self.store.backup_safe()

    def read(self, identifier):
        with self.store.lock, self.store.connection() as db:
            row = db.execute('SELECT * FROM avatar_animations WHERE id=?', (identifier,)).fetchone()
            if row is None:
                raise ValueError('Animace nebyla nalezena.')
            return self.store.files.read(row)

    def delete(self, identifier):
        with self.store.lock:
            with self.store.connection() as db:
                row = db.execute('SELECT path FROM avatar_animations WHERE id=?', (identifier,)).fetchone()
                if row is None:
                    raise ValueError('Animace nebyla nalezena.')
                db.execute('DELETE FROM avatar_animations WHERE id=?', (identifier,))
            self.store.files.remove(row['path'])
            self.store.backup_safe()
