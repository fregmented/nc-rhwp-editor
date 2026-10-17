"""배포 WOFF2의 원 저작권/라이선스 메타데이터 수집. 이미지/문서 내용은 처리하지 않는다."""
import hashlib
import json
from pathlib import Path
from fontTools.ttLib import TTFont

records = []
for path in sorted(Path('.upstream/build-source/assets/fonts').glob('*.woff2')):
    font = TTFont(path)
    names = {}
    for item in font['name'].names:
        if item.nameID in [0, 8, 9, 13, 14]:
            names.setdefault(str(item.nameID), set()).add(item.toUnicode())
    record = {'font': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'names': {key: sorted(values) for key, values in names.items()}}
    records.append(record)
    if path.name.startswith('Cafe24'):
        print(json.dumps({'font': path.name, 'fields': {key: [len(value) for value in values] for key, values in record['names'].items()}}, ensure_ascii=False))
    font.close()
Path('artifacts/p6-font-metadata.json').write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
Path('licenses/fonts/cafe24-font-metadata.json').write_text(json.dumps([record for record in records if record['font'].startswith('Cafe24')], ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
