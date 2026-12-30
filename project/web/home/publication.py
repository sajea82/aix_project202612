"""검증한 일반 안내와 출처 관계. 승인 여부는 매 요청에서 DB로 확인한다."""
import json
from pathlib import Path

FILE = Path(__file__).resolve().parents[2] / 'data/service/2026_일반정보_검증.json'
DATA = json.loads(FILE.read_text(encoding='utf-8'))
ENTRIES = {e['사업ID']: e for e in DATA['검증자료']}
GUIDES = {key: g for g in DATA['일반안내'] for key in g['출처순서']}
PAIRS = [g['출처순서'] for g in DATA['일반안내'] if len(g['출처순서']) == 2]


def guide_for(row):
    entry = ENTRIES.get(row.pk)
    if (entry and row.source.external_id == entry['외부ID']
            and row.source.provider == entry['출처'] and row.year == entry['기준연도']):
        return GUIDES[row.pk]
    return None


def display(row):
    guide = guide_for(row)
    row.display_name = guide['사업명'] if guide else row.name
    row.display_summary = guide['안내'] if guide else row.summary
    return guide
