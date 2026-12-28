"""통합본 검증 및 검토용 issues.csv, match.csv 작성. 서비스에 등록하지 않는다."""
import json
import re
from collections import defaultdict

import pandas as pd

from merge import ID, OUT, PROJECT, RAW, check_ids, read_csv, save_checked, sources


def verify_merged():
    merged = read_csv(OUT / "merged.csv")
    check_ids(merged, ID, 10870, "통합")
    # 출처별로 열 이름을 원상 복구해 모든 셀을 각각의 원본과 다시 대조한다.
    expected = [ID]
    for label, original in sources().items():
        prefix = label + "_"
        columns = [prefix + c for c in original if c != ID]
        expected.extend(columns)
        restored = merged.set_index(ID)[columns]
        restored.columns = restored.columns.str.removeprefix(prefix)
        if not restored.sort_index().equals(original.set_index(ID).sort_index()):
            raise ValueError(f"{label} 원본과 다른 값이 있습니다.")
    if list(merged.columns) != expected:
        raise ValueError("통합 열 구성 오류")
    codes = merged.filter(regex=r"^조건_JA")
    print("48개 조건의 빈칸과 문자 0:", codes.eq("").sum().sum(), codes.eq("0").sum().sum())
    return merged


def information_status(value):
    # 22번의 상태 구분은 점검에만 사용한다. 원문을 바꾸지 않는다.
    value = "".join(value.split()).rstrip(".")
    if not value:
        return "빈값"
    if value in ("해당없음", "없음", "해당사항없음"):
        return "없음 표시"
    if value in ("-", "미정", "미입력", "확인필요"):
        return "추가 확인 표시"
    return "내용 존재"


def inspect(merged):
    issues = []

    def note(field, reason, status="확인 필요"):
        issues.append([row[ID], row["기본_서비스명"], field, status, reason])

    for row in merged.to_dict("records"):
        for field in ("서비스명", "소관기관명", "신청기한", "신청기한유형", "선정기준",
                      "지원대상", "지원내용", "지원유형", "신청방법", "접수기관", "수정일시"):
            a = row["기본_" + field]
            b = row["상세_" + ("접수기관명" if field == "접수기관" else field)]
            if a == b:
                continue
            if field == "수정일시" and a[:8] == b.replace("-", ""):
                continue  # 상세는 날짜까지만 제공한다.
            if a.replace("\r\n", "\n") == b.replace("\r\n", "\n"):
                note(field, "줄바꿈만 다름", "형식 차이")
            elif field == "신청방법" and a and b:
                note(field, "기본 유형과 상세 절차를 각각 유지", "표현 차이")
            elif field == "지원유형" and set(b.split("||")) < set(a.split("||")):
                note(field, "기본 유형이 상세 유형을 포함함")
            else:
                note(field, "기본·상세 값 불일치 또는 한쪽 누락")
        if row["기본_서비스명"] != row["조건_서비스명"]:
            note("서비스명", "지원조건의 사업명과 다름")

        for field in ("접수기관명", "선정기준", "구비서류", "공무원확인구비서류",
                      "본인확인필요구비서류", "지원대상", "지원내용", "신청방법"):
            status = information_status(row["상세_" + field])
            if status in ("빈값", "추가 확인 표시"):
                note("상세_" + field, status + " · 원문 및 공식 안내 확인")
            elif field == "구비서류" and status == "없음 표시":
                note("상세_구비서류", "없음 표시만으로 제출 면제를 확정할 수 없음")
        if bool(row["조건_JA0110"]) != bool(row["조건_JA0111"]):
            note("JA0110·JA0111", "한쪽만 기재됨 · 공식 코드 정의 확인")
    return issues


# 홈페이지 카드별 조사 후보. 한 카드의 세부 사업은 행을 분리한다.
# 열 순서는 카드 번호, 세부 주제, 정부24 ID, 복지로 ID이다. 빈칸은 미연결이다.
CARDS = [
    ("01", "생계급여", "WII000001410", "WLF00001132"),
    ("01", "의료급여", "999000000043", "WLF00000102"),
    ("01", "주거급여", "336000000096", "WLF00003201"),
    ("01", "교육급여", "134200000003", "WLF00001089"),
    ("02", "긴급복지 중 생계지원", "135200005003", "WLF00003180"),
    ("03", "아동수당", "135200000120", "WLF00001171"),
    ("04", "아동급식 관할 지역 확인", "", ""),
    ("05", "생리용품", "999000000050", "WLF00000781"),
    ("05", "학교 밖 청소년", "WII000000810", "WLF00000948"),
    ("06", "방과후아카데미", "", "WLF00003254"),
    ("06", "드림스타트", "SCY000000170", "WLF00003283"),
    ("07", "청년월세", "161300000099", "WLF00004661"),
    ("08", "청년내일저축계좌", "135200005013", "WLF00000060"),
    ("09", "국민취업지원 청년특례 범위 확인", "149200005007", "WLF00003245"),
    ("10", "첫만남이용권", "135200005015", "WLF00004656"),
    ("10", "부모급여", "", "WLF00004657"),
    ("11", "아이돌봄", "423000000362", "WLF00000024"),
    ("12", "임신 사전건강관리", "", "WLF00005858"),
    ("12", "난임부부 시술비", "SME000000100", ""),
    ("13", "국민내일배움카드", "149200000026", "WLF00006229"),
    ("14", "일상돌봄", "135200005027", "WLF00005411"),
    ("15", "기초연금", "SSE000000170", "WLF00001164"),
    ("16", "노인일자리", "SSE000000100", "WLF00001155"),
    ("16", "치매 치료관리비", "135200000125", ""),
    ("17", "에너지바우처", "B55353000001", "WLF00000072"),
    ("18", "재난적 의료비", "SD0000008743", "WLF00003247"),
    ("19", "마음투자와 심리상담 명칭 변경 여부", "135200005045", "WLF00005567"),
    ("19", "국가건강검진", "", ""),
    ("20", "통합지원 지역별 범위 확인", "", ""),
    ("21", "노인맞춤돌봄", "SSE000000050", "WLF00003191"),
    ("21", "응급안전안심", "WII000000320", "WLF00001093"),
    ("22", "장기요양인정", "999000000089", ""),
    ("22", "복지용구", "SSE000000030", "WLF00000103"),
    ("23", "주거급여", "336000000096", "WLF00003201"),
    ("23", "수선유지급여 별도 사업 여부", "", ""),
    ("24", "복지멤버십", "", ""),
    ("25", "병원안심동행", "", ""),
    ("25", "안심홈세트", "", ""),
    ("26", "한부모 아동양육비", "SSI000000020", "WLF00001068"),
    ("26", "다자녀 공공요금 중 지역난방", "", "WLF00006226"),
    ("27", "근로·자녀장려금", "105100000001", "WLF00001148"),
    ("28", "통합문화이용권", "137100000236", "WLF00000055"),
    ("29", "햇살론 일반", "B55370100037", "WLF00006274"),
    ("29", "생계비대출", "", ""),
    ("29", "무료법률구조", "", "WLF00006324"),
    ("30", "보훈급여금", "", ""),
    ("30", "참전명예수당 국가·지역 구분", "", "WLF00001066"),
    ("31", "시민안전보험 지역 구분", "", ""),
    ("31", "풍수해·지진재해보험", "WII000001130", "WLF00000053"),
    ("32", "건강보험 본인부담상한", "B55092800002", ""),
    ("32", "공공요금 감면", "", ""),
    ("33", "희망리턴패키지", "", ""),
    ("33", "소상공인 정책자금", "SD0000007429", ""),
    ("33", "구직급여", "SD0000015536", ""),
    ("34", "장애인연금", "SD0000016119", "WLF00003249"),
    ("34", "활동지원", "VOU000000020", "WLF00003260"),
    ("35", "신생아 특례대출", "", ""),
    ("35", "버팀목 전세자금", "161300000076", "WLF00003222"),
    ("35", "공공임대 중 영구임대", "999000000023", "WLF00000888"),
]


def name_key(name):
    # 비교용으로만 공백과 기호를 제외한다. 결과에는 원래 이름을 기록한다.
    return re.sub("[^가-힣a-z0-9]", "", name.lower())


def candidates(merged, issues):
    welfare = read_csv(RAW / "한국사회보장정보원_복지서비스정보_20260819.csv")
    check_ids(welfare, "서비스아이디", 461, "복지로")
    sample = PROJECT / "web" / "home" / "sample.json"
    cards = pd.DataFrame(json.loads(sample.read_text(encoding="utf-8")))
    check_ids(cards, "id", 35, "홈페이지")
    titles = cards.set_index("id")["title"].to_dict()
    gov = merged.set_index(ID).to_dict("index")
    bok = welfare.set_index("서비스아이디").to_dict("index")
    matches = []
    pairs = set()

    def add(card, subject, gid, wid, method, status, reason):
        g = gov[gid] if gid else {}
        w = bok[wid] if wid else {}
        matches.append({
            "홈페이지ID": card, "카드명": titles[card] if card else "", "세부사업": subject,
            "정부24ID": gid, "정부24사업명": g.get("기본_서비스명", ""),
            "소관기관": g.get("기본_소관기관명", ""), "정부24수정일": g.get("상세_수정일시", ""),
            "정부24주소": g.get("기본_상세조회URL", ""),
            "복지로ID": wid, "복지로사업명": w.get("서비스명", ""),
            "소관부처": w.get("소관부처명", ""), "기준연도": w.get("기준연도", ""),
            "복지로수정일": w.get("최종수정일", ""), "복지로주소": w.get("서비스URL", ""),
            "후보근거": method, "상태": status, "확인사항": reason,
        })
        pairs.add((gid, wid))

    # 자료 조사에서 찾은 연결도 담당 기관과 최신 공식 근거를 확인하기 전에는 후보이다.
    priority = {"SSE000000170": "안내책자 198쪽", "336000000096": "안내책자 20~22쪽",
                "B55353000001": "안내책자 42쪽"}
    conflicts = {
        "135200000120": "대상 연령·금액 차이 · 정부24 상세와 2026 안내책자 113쪽 대조",
        "161300000099": "한시·계속사업 구분과 신청 기간 차이 · 복지로 요약과 안내책자 37쪽 대조",
        "135200005045": "마음투자와 심리상담 바우처의 동일 사업 여부 확인",
    }
    for number, subject, gid, wid in CARDS:
        status, reason = "연결 후보", "기관·대상·기간과 세부 사업 범위 대조"
        if gid in conflicts:
            status, reason = "검증 필요", conflicts[gid]
            issues.append([gid, gov[gid]["기본_서비스명"], "자료 간 대조", status, reason])
        elif gid in priority:
            status, reason = "우선 검증 후보", priority[gid] + " 및 최신 공식 원문 확인"
        elif not gid or not wid:
            status = "부분 연결" if gid or wid else "미연결"
            reason = "누락된 출처의 사업ID와 관할 범위 확인"
        add("kr-" + number, subject, gid, wid, "홈페이지 세부 주제 대조", status, reason)

    # 복지로 461건 전부를 검토할 수 있게 카드 밖의 후보와 미연결 행도 남긴다.
    by_name = defaultdict(list)
    for gid, g in gov.items():
        by_name[name_key(g["기본_서비스명"])].append(gid)
    seen = {wid for _, wid in pairs}
    for wid, w in bok.items():
        ids = by_name.get(name_key(w["서비스명"]), [])
        if not ids and wid not in seen:
            add("", "", "", wid, "명칭 후보 없음", "미연결", "유사 사업·별칭 확인")
        for gid in ids:
            if (gid, wid) not in pairs:
                status = "복수 후보" if len(ids) > 1 else "명칭 후보"
                add("", "", gid, wid, "공백·기호 제외 명칭 일치", status, "동일 사업 미확정 · 기관과 지역 대조")

    result = pd.DataFrame(matches)
    if set(result["홈페이지ID"]) - {""} != set(titles) or set(result["복지로ID"]) - {""} != set(bok):
        raise ValueError("검토 목록에 빠진 홈페이지 또는 복지로 ID가 있습니다.")
    if result.duplicated(["홈페이지ID", "세부사업", "정부24ID", "복지로ID"]).any():
        raise ValueError("중복 후보가 있습니다.")
    return result


if __name__ == "__main__":
    data = verify_merged()
    issues = inspect(data)
    matches = candidates(data, issues)
    report = pd.DataFrame(issues, columns=[ID, "서비스명", "항목", "상태", "사유"])
    save_checked(report, "issues.csv")
    save_checked(matches, "match.csv")
    print(report.groupby(["항목", "상태", "사유"]).size().to_string())
    print(matches["상태"].value_counts().to_string())
