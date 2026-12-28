"""정부24 목록·상세·지원조건을 원문 그대로 서비스ID로 연결한다."""
from pathlib import Path

import pandas as pd

PROJECT = Path(__file__).resolve().parents[1]
RAW = PROJECT / "data" / "raw"
OUT = PROJECT / "data" / "processed"
ID = "서비스ID"
SOURCES = {
    "기본": "serviceList_original.csv",
    "상세": "serviceDetail_original.csv",
    "조건": "supportConditions_original.csv",
}


def read_csv(path):
    # 0, 빈칸, 숫자로만 된 ID와 앞자리 0도 모두 원문 문자열로 읽는다.
    return pd.read_csv(path, encoding="utf-8-sig", dtype=str, keep_default_na=False)


def check_ids(table, column, count, label):
    ids = table[column]
    empty = ids.str.strip().eq("").sum()
    duplicate = ids.duplicated().sum()
    print(f"{label}: {len(ids):,}행 / 빈 ID {empty} / 중복 ID {duplicate}")
    if empty or duplicate or len(ids) != count:
        raise ValueError(f"{label}의 ID 또는 예상 건수({count})를 확인하세요.")


def sources():
    tables = {}
    for label, filename in SOURCES.items():
        table = read_csv(RAW / filename)
        check_ids(table, ID, 10870, label)
        tables[label] = table

    # 기존 12번의 누락 검사. 연결 전에 한쪽에만 있는 사업을 먼저 찾는다.
    base_ids = set(tables["기본"][ID])
    for label, table in tables.items():
        ids = set(table[ID])
        if ids != base_ids:
            raise ValueError(f"{label}: 누락 {len(base_ids - ids)}, 추가 {len(ids - base_ids)}")
    codes = tables["조건"].filter(regex=r"^JA\d{4}$")
    if len(codes.columns) != 48:
        raise ValueError("지원조건 원본 코드 48개를 확인하세요.")
    return tables


def save_checked(table, filename):
    path = OUT / filename
    # 새 파일만 생성한다. 재실행 시에는 기존 결과와 동일한지 검사한다.
    if not path.exists():
        table.to_csv(path, index=False, encoding="utf-8-sig", mode="x", lineterminator="\r\n")
    saved = read_csv(path)
    if not table.equals(saved):
        raise ValueError(f"{filename}의 저장 내용이 예상 결과와 다릅니다. 교체 전 확인하세요.")
    print(f"{filename}: {len(saved):,}행 × {len(saved.columns)}열 검증 완료")


def merge():
    # 21번의 출처 분리와 1대1 연결을 사용한다. 공통 ID만 한 열로 둔다.
    tables = sources()
    merged = tables["기본"][[ID]].copy()
    for label, table in tables.items():
        names = {col: label + "_" + col for col in table if col != ID}
        merged = merged.merge(table.rename(columns=names), on=ID, how="left",
                              validate="one_to_one")
    check_ids(merged, ID, 10870, "통합")
    if merged.isna().any().any() or len(merged.columns) != 91:
        raise ValueError("연결되지 않은 값 또는 원본 열 수 변경이 있습니다.")
    save_checked(merged, "merged.csv")


if __name__ == "__main__":
    merge()
