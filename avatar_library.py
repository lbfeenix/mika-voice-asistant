"""Local self-contained VRM library. Geometry is finally checked by three-vrm."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import struct
import uuid

MAX_AVATAR_BYTES = 50 * 1024 * 1024
BUILTIN = {'id': 'builtin', 'name': 'Ukázková postava · pixiv', 'author': 'pixiv Inc.',
           'version': '1.0', 'builtin': True, 'url': '/assets/avatar.vrm',
           'license': 'https://vrm.dev/licenses/1.0/'}


def vrm_metadata(data):
    if not 20 <= len(data) <= MAX_AVATAR_BYTES:
        raise ValueError('VRM musí mít nejvýše 50 MiB.')
    magic, version, length = struct.unpack_from('<4sII', data)
    if magic != b'glTF' or version != 2 or length != len(data):
        raise ValueError('Soubor není platný binární VRM/glTF 2.0.')
    offset = 12
    document = None
    while offset < length:
        if offset + 8 > length:
            raise ValueError('Neúplná část VRM souboru.')
        size, kind = struct.unpack_from('<II', data, offset)
        offset += 8
        if size % 4 or offset + size > length:
            raise ValueError('Neplatná délka části VRM souboru.')
        if document is None:
            if kind != 0x4E4F534A or size > 4 * 1024 * 1024:
                raise ValueError('Chybí nebo je příliš velká JSON část VRM.')
            try:
                document = json.loads(data[offset:offset+size])
            except (ValueError, UnicodeError, RecursionError):
                raise ValueError('Neplatná JSON část VRM.') from None
        elif kind == 0x4E4F534A:
            raise ValueError('VRM obsahuje více JSON částí.')
        offset += size
    try:
        if document['asset']['version'] != '2.0':
            raise ValueError('Model vyžaduje glTF 2.0.')
        extensions = document['extensions']
        if 'VRMC_vrm' in extensions:
            vrm = extensions['VRMC_vrm']; meta = vrm['meta']
            version = '1.0'
            bones = vrm['humanoid']['humanBones']
            authors = meta.get('authors', [])
            if not isinstance(authors, list) or not all(isinstance(author, str) for author in authors):
                raise ValueError('Neplatní autoři v metadatech VRM.')
            title, author, license_text = meta.get('name', ''), ', '.join(authors), meta.get('licenseUrl', '')
        else:
            vrm = extensions['VRM']; meta = vrm['meta']; version = '0.x'
            bones = {item['bone']: item for item in vrm['humanoid']['humanBones']}
            title, author = meta.get('title', ''), meta.get('author', '')
            license_text = meta.get('otherLicenseUrl') or meta.get('licenseName', '')
        nodes = document['nodes']
        for bone in ('hips', 'head'):
            index = bones[bone]['node']
            if type(index) is not int or not 0 <= index < len(nodes):
                raise ValueError('Neplatná humanoidní kostra VRM.')
        # Model loading must never fetch a URL supplied by an uploaded file.
        stack = [(document, 0)]
        while stack:
            value, depth = stack.pop()
            if depth > 64:
                raise ValueError('VRM má příliš hlubokou strukturu.')
            if isinstance(value, dict):
                for key, item in value.items():
                    if key == 'uri' and (not isinstance(item, str) or not re.match(
                            r'^data:(?:image/(?:png|jpeg|webp)|application/(?:octet-stream|gltf-buffer));base64,', item, re.I)):
                        raise ValueError('VRM musí obsahovat všechny textury a data uvnitř souboru; externí odkazy nejsou povolené.')
                    stack.append((item, depth+1))
            elif isinstance(value, list):
                stack.extend((item, depth+1) for item in value)
        def text(value):
            if not isinstance(value, str):
                raise ValueError()
            return ''.join(c for c in value if ord(c) >= 32)[:300]
        return {'title': text(title), 'author': text(author), 'version': version, 'license': text(license_text)}
    except (KeyError, TypeError, AttributeError):
        raise ValueError('Soubor neobsahuje podporovaný humanoidní VRM 0.x nebo 1.0 model.') from None


class AvatarLibrary:
    def __init__(self, store):
        self.store = store

    def catalog(self):
        with self.store.lock, self.store.connection() as db:
            items = [dict(BUILTIN)]
            for row in db.execute('SELECT id,name,size,meta FROM avatar_models ORDER BY created_at,id'):
                items.append({'id': row['id'], 'name': row['name'], 'size': row['size'],
                              **json.loads(row['meta']), 'builtin': False, 'url': '/api/avatars/model?id='+row['id']})
            values = self.store.settings()['values']
            for item in items:
                item['camera'] = values.get('avatarCameras', {}).get(item['id'])
            selected = values.get('avatarModel', 'builtin')
            if selected not in {item['id'] for item in items}:
                selected = 'builtin'
            return {'items': items, 'selected': selected}

    def upload(self, name, data):
        if not isinstance(name, str) or not re.fullmatch(r'[^/\\\x00-\x1f]{1,160}\.vrm', name, re.I):
            raise ValueError('Vyber soubor s příponou .vrm a názvem bez adresáře.')
        meta = vrm_metadata(data)
        with self.store.lock:
            with self.store.connection() as db:
                if db.execute('SELECT COUNT(*) FROM avatar_models').fetchone()[0] >= 50:
                    raise ValueError('Knihovna už obsahuje 50 vlastních avatarů.')
                item = self.store.files.save(name, data)
                identifier = uuid.uuid4().hex
                try:
                    db.execute('INSERT INTO avatar_models VALUES (?,?,?,?,?,?,?)',
                               (identifier, Path(name).stem, item['path'], item['size'], item['sha256'],
                                json.dumps(meta, ensure_ascii=False), datetime.now(timezone.utc).isoformat()))
                except Exception:
                    self.store.files.remove(item['path'])
                    raise
            self.store.backup_safe()
            return identifier

    def select(self, identifier):
        with self.store.lock:
            if identifier not in {item['id'] for item in self.catalog()['items']}:
                raise ValueError('Avatar nebyl nalezen.')
            self.store.patch_settings({'avatarModel': identifier})

    def delete(self, identifier):
        if identifier == 'builtin':
            raise ValueError('Záložní ukázkovou postavu nelze smazat.')
        with self.store.lock:
            with self.store.connection() as db:
                row = db.execute('SELECT path FROM avatar_models WHERE id=?', (identifier,)).fetchone()
                if not row:
                    raise ValueError('Avatar nebyl nalezen.')
                path = row['path']
            values = self.store.settings()['values']; changes = {}
            if self.catalog()['selected'] == identifier:
                changes['avatarModel'] = 'builtin'
            cameras = values.get('avatarCameras', {})
            if identifier in cameras:
                del cameras[identifier]; changes['avatarCameras'] = cameras
            if changes:
                self.store.patch_settings(changes)
            with self.store.connection() as db:
                db.execute('DELETE FROM avatar_models WHERE id=?', (identifier,))
            self.store.files.remove(path)
            self.store.backup_safe()

    def read(self, identifier):
        with self.store.lock, self.store.connection() as db:
            row = db.execute('SELECT path,size,sha256 FROM avatar_models WHERE id=?', (identifier,)).fetchone()
            if row is None:
                raise ValueError('Avatar nebyl nalezen.')
            return self.store.files.read(dict(row))

    def save_camera(self, identifier, camera):
        with self.store.lock:
            if identifier not in {item['id'] for item in self.catalog()['items']}:
                raise ValueError('Avatar nebyl nalezen.')
            cameras = self.store.settings()['values'].get('avatarCameras', {})
            if camera is None:
                cameras.pop(identifier, None)
            else:
                cameras[identifier] = camera
            self.store.patch_settings({'avatarCameras': cameras})
