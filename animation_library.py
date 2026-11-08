"""Persistent, self-contained VRM Animation files (separate from avatar models)."""
from animation_interactions import valid_click_rules
import json
import math
import re
import struct
import uuid
from storage import now, valid_animation_commands, valid_commands_by_language, valid_height_offset

MAX_ANIMATION_BYTES = 10 * 1024 * 1024
ANIMATION_EVENTS = {'wake', 'stop', 'question-end', 'thinking', 'speaking'}


def animation_metadata(data, *, allow_missing_version=False):
    try:
        if not 20 <= len(data) <= MAX_ANIMATION_BYTES:
            raise ValueError('VRMA must not exceed 10 MiB.')
        magic, version, length = struct.unpack_from('<4sII', data)
        if magic != b'glTF' or version != 2 or length != len(data):
            raise ValueError('The file is not binary VRMA/glTF 2.0.')
        offset, doc, binary = 12, None, None
        while offset < length:
            size, kind = struct.unpack_from('<II', data, offset)
            offset += 8
            if size % 4 or offset+size > length:
                raise ValueError('Corrupt VRMA structure.')
            if doc is None:
                if kind != 0x4E4F534A or size > 2*1024*1024:
                    raise ValueError('VRMA JSON chunk is missing.')
                doc = json.loads(data[offset:offset+size])
            elif kind == 0x004E4942:
                binary = memoryview(data)[offset:offset+size]
            elif kind == 0x4E4F534A:
                raise ValueError('Multiple VRMA JSON chunks.')
            offset += size
        ext = doc['extensions']['VRMC_vrm_animation']
        if doc['asset']['version'] != '2.0' or ext.get('specVersion', '1.0' if allow_missing_version else None) != '1.0':
            raise ValueError('VRMA 1.0 is supported.')
        nodes, animations = doc['nodes'], doc['animations']
        if not 1 <= len(nodes) <= 512 or not 1 <= len(animations) <= 20:
            raise ValueError('VRMA has too many nodes or clips.')
        bones = ext['humanoid']['humanBones']
        if 'hips' not in bones or not bones:
            raise ValueError('VRMA has no humanoid rig with hips.')
        for bone in bones.values():
            if type(bone['node']) is not int or not 0 <= bone['node'] < len(nodes):
                raise ValueError('Invalid VRMA skeleton.')
        visiting, visited, parents = set(), set(), set()
        def visit(index, depth=0):
            if type(index) is not int or not 0 <= index < len(nodes) or index in visiting or depth > 128:
                raise ValueError('Invalid or cyclic VRMA skeleton.')
            if index in visited:
                return
            visiting.add(index)
            for child in nodes[index].get('children', []):
                if type(child) is not int or child in parents:
                    raise ValueError('Invalid parent relationships in the VRMA rig.')
                parents.add(child)
                visit(child, depth+1)
            visiting.remove(index)
            visited.add(index)
        for index in range(len(nodes)):
            visit(index)
        if doc.get('meshes') or doc.get('images') or doc.get('textures'):
            raise ValueError('Select a standalone VRMA animation without a model or textures.')
        stack = [(doc, 0)]
        while stack:
            value, depth = stack.pop()
            if depth > 64:
                raise ValueError('VRMA structure is too deeply nested.')
            if isinstance(value, dict):
                if 'uri' in value:
                    raise ValueError('VRMA must embed all data in the binary file without external references.')
                stack.extend((item, depth+1) for item in value.values())
            elif isinstance(value, list):
                stack.extend((item, depth+1) for item in value)
        meta = {'clips': len(animations), 'bones': len(bones)}
        if animations[0].get('samplers'):
            duration = 0.0
            for sampler in animations[0]['samplers']:
                accessor = doc['accessors'][sampler['input']]
                if accessor['componentType'] != 5126 or accessor['type'] != 'SCALAR':
                    raise ValueError('Invalid VRMA time keys.')
                view = doc['bufferViews'][accessor['bufferView']]
                offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
                stride, count = view.get('byteStride', 4), accessor['count']
                if binary is None or type(count) is not int or not 0 < count <= 1000000 or stride < 4 or offset < 0 or offset+(count-1)*stride+4 > len(binary):
                    raise ValueError('Incomplete VRMA time keys.')
                for index in range(count):
                    value = struct.unpack_from('<f', binary, offset+index*stride)[0]
                    if not math.isfinite(value) or not 0 <= value <= 120:
                        raise ValueError('Animation duration must not exceed 120 seconds.')
                    duration = max(duration, value)
            meta['duration'] = round(duration, 4)
        return meta
    except (KeyError, TypeError, AttributeError, struct.error, UnicodeError, RecursionError):
        raise ValueError('Invalid or incomplete VRMA file.') from None


def normalize_animation(data):
    # Validate every existing constraint before repairing missing version metadata.
    animation_metadata(data, allow_missing_version=True)
    size = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20+size])
    ext = doc['extensions']['VRMC_vrm_animation']
    if 'specVersion' in ext:
        return data
    ext['specVersion'] = '1.0'
    payload = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    payload += b' ' * (-len(payload) % 4)
    tail = data[20+size:]
    normalized = struct.pack('<4sIIII', b'glTF', 2, 20+len(payload)+len(tail), len(payload), 0x4E4F534A) + payload + tail
    animation_metadata(normalized)
    return normalized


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
                              **meta, 'rules': {**self.store.defaults['animationRules'], **meta.get('rules', {})}, 'url': '/api/animations/file?id='+row['id']})
            return {'items': items}


    def upload(self, name, data):
        if not isinstance(name, str) or not re.fullmatch(r'[^/\\\x00-\x1f]{1,160}\.vrma', name, re.I):
            raise ValueError('Select a .vrma file with a filename without a directory.')
        data = normalize_animation(data)
        meta = animation_metadata(data)
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute('SELECT COUNT(*) FROM avatar_animations').fetchone()[0] >= 100:
                    raise ValueError('The library already contains 100 animations.')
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
        body = {**self.store.defaults['animationRules'], **body}
        identifier, name = body.get('id'), body.get('name')
        description, idle = body['description'], body['idleEnabled']
        events, cooldown = body['events'], body['cooldown']
        commands = body['commands']
        height_offset = body['heightOffsetCm']
        if not valid_height_offset(height_offset):
            raise ValueError('Height correction must be between -100 and 100 cm or left blank.')
        repeat_count = body['repeatCount']
        dance_enabled, dance_bpm = body['danceEnabled'], body['danceBpm']
        if type(dance_enabled) is not bool:
            raise ValueError('Invalid dance animation selection.')
        if dance_bpm is not None and (type(dance_bpm) not in (int, float) or not math.isfinite(dance_bpm) or not 30 <= dance_bpm <= 300):
            raise ValueError('Dance BPM must be between 30 and 300 or left blank.')
        if dance_enabled and dance_bpm is None:
            raise ValueError('Enter BPM for the dance animation.')
        if type(repeat_count) is not int or not 1 <= repeat_count <= 20:
            raise ValueError('Repeat count must be an integer from 1 to 20.')
        if not valid_click_rules(body):
            raise ValueError('Invalid avatar double-click assignment.')
        if not valid_commands_by_language(body['commandsByLanguage']):
            raise ValueError('Invalid command language variants.')
        if not valid_animation_commands(commands):
            raise ValueError('Enter up to 12 voice commands of 1–120 characters each.')
        if not isinstance(identifier, str) or not isinstance(name, str) or not 1 <= len(name.strip()) <= 160 or any(ord(c)<32 for c in name):
            raise ValueError('Animation name must contain 1–160 characters.')
        if not isinstance(description, str) or len(description)>1000 or any(ord(c)<32 and c not in '\n\r\t' for c in description):
            raise ValueError('Description must not exceed 1000 characters.')
        if type(idle) is not bool or not isinstance(events, list) or not all(isinstance(event,str) and event in ANIMATION_EVENTS for event in events) or len(set(events))!=len(events):
            raise ValueError('Invalid animation assignment.')
        if type(cooldown) is not int or not 0 <= cooldown <= 3600:
            raise ValueError('Repeat interval must be 0–3600 seconds.')
        with self.store.lock:
            with self.store.connection() as db:
                row=db.execute('SELECT meta FROM avatar_animations WHERE id=?',(identifier,)).fetchone()
                if row is None:
                    raise ValueError('Animation not found.')
                meta=json.loads(row['meta'])
                meta['rules']={'description':description, 'idleEnabled':idle, 'events':events, 'cooldown':cooldown, 'repeatCount':repeat_count, 'heightOffsetCm':height_offset, 'commands':[text.strip() for text in commands], 'clickEnabled':body['clickEnabled'], 'clickParts':body['clickParts'], 'commandsByLanguage':body['commandsByLanguage'], 'danceEnabled':dance_enabled, 'danceBpm':dance_bpm}
                db.execute('UPDATE avatar_animations SET name=?,meta=? WHERE id=?',(name.strip(),json.dumps(meta,ensure_ascii=False),identifier))
            self.store.backup_safe()

    def read(self, identifier):
        with self.store.lock, self.store.connection() as db:
            row = db.execute('SELECT * FROM avatar_animations WHERE id=?', (identifier,)).fetchone()
            if row is None:
                raise ValueError('Animation not found.')
            return self.store.files.read(row)

    def delete(self, identifier):
        with self.store.lock:
            with self.store.connection() as db:
                row = db.execute('SELECT path FROM avatar_animations WHERE id=?', (identifier,)).fetchone()
                if row is None:
                    raise ValueError('Animation not found.')
                db.execute('DELETE FROM avatar_animations WHERE id=?', (identifier,))
            self.store.files.remove(row['path'])
            self.store.backup_safe()
