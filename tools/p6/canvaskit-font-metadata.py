"""CanvasKit 내장 TTF의 원문 name 테이블과 고정 해시 보존."""
import hashlib
import json
import struct
from pathlib import Path

path = Path('artifacts/NotoMono-Regular.ttf')
data = path.read_bytes()
tables = {}
for index in range(struct.unpack_from('>H', data, 4)[0]):
    tag, _, offset, length = struct.unpack_from('>4sIII', data, 12 + index * 16)
    tables[tag] = data[offset:offset + length]
table = tables[b'name']
_, count, start = struct.unpack_from('>HHH', table)
names = {}
for index in range(count):
    platform, encoding, language, name_id, length, offset = struct.unpack_from('>HHHHHH', table, 6 + index * 12)
    if name_id in [0, 1, 8, 9, 13, 14]:
        raw = table[start + offset:start + offset + length]
        text = raw.decode('utf-16-be' if platform in [0, 3] else 'mac-roman')
        names.setdefault(str(name_id), set()).add(text)
record = {'file': path.name, 'sha256': hashlib.sha256(data).hexdigest(), 'names': {key: sorted(values) for key, values in names.items()}}
Path('licenses/canvaskit/NotoMono-metadata.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
ofl_source = Path('licenses/fonts/notosanskr.txt').read_text(encoding='utf-8')
ofl = ofl_source[ofl_source.index('SIL OPEN FONT LICENSE'):]
notice = '\n'.join(record['names']['0']) + '\n\n' + ofl
Path('licenses/canvaskit/NotoMono-OFL.txt').write_text(notice, encoding='utf-8')
manifest_path = Path('licenses/canvaskit/sources.json')
manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
manifest['files'] = [item for item in manifest['files'] if item['component'] != 'NotoMono']
for name in ['NotoMono-metadata.json', 'NotoMono-OFL.txt']:
    file = Path('licenses/canvaskit') / name
    manifest['files'].append({'component': 'NotoMono', 'file': file.as_posix(), 'url': manifest['embeddedFont']['url'], 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(), 'kind': 'font metadata/표준 OFL 본문; 이름 테이블의 저작권과 OFL 1.1 선언 대조'})
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(record, ensure_ascii=False, indent=2))
