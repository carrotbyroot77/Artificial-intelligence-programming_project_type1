# HANDOFF: 살까 말까 재판소

마지막 갱신: 2026-11-27

## 완료된 것
- **1단계(2D 핵심 흐름)**: 입정 → 심문 5문항 → 판결 선고 연출(약 1.5초) → 판결문 카드(HTML) → [다시 재판]
  - 입정: 물건 이름(1~20자), 가격(숫자만, 천 단위 쉼표, 1~99,999,999원), [예시 사건으로 체험], 오류 문구 2개
  - 심문: "심문 n/5", [이전](첫 질문에서는 입정으로 돌아감), 고른 답 기억
  - 판결: `judge(answers)` 순수 함수(`js/judge.js`), 주문·이유·맺음 멘트·선고일·도장
  - `prefers-reduced-motion`이면 선고 연출 생략
- 검증: PLAN.md 4번 표의 조합 6개가 `judge()` 직접 호출과 실제 화면 흐름 양쪽에서 모두 맞는 판결로 나옴
- **2단계(GitHub Pages 배포)**: main 브랜치 / root로 배포됨
  - 배포 주소: https://carrotbyroot77.github.io/Artificial-intelligence-programming_project_type1/
  - 검증: 배포 주소의 360px 화면에서 조합 6개가 로컬과 똑같이 나옴. 파일 4개(index.html, style.css, app.js, judge.js) 모두 정상 응답

## 안 된 것
- 2단계의 확인 방법 중 "실제 휴대폰에서 동작"은 사용자가 직접 확인해야 한다(아래 한계 참고)
- 3단계 이후 전부: 재미 장치(방청석 반응·치킨 환산·최후 변론), 기록 저장·보관함, 시급 환산, 이미지 저장, 3D

## 알려진 버그 / 한계
- 사건번호 순번은 아직 메모리에만 있다. 새로고침하면 0001부터 다시 센다(4단계에서 `salmal.v1`의 `seq`로 옮긴다).
- 실제 휴대폰(안드로이드·아이폰)에서는 아직 확인하지 않았다. 브라우저의 360px 화면에서만 확인했다.

## 다음 첫 작업 3개
1. 3단계: 방청석 반응(답 선택 후 0.6초) — `js/app.js`의 `choose()`에 있는 170ms 대기를 바꾼다.
2. 3단계: 판결문 카드에 치킨 환산 줄과 "환산은 재판소 기준가" 문구를 넣는다.
3. 3단계: 선고 연출 앞에 물건의 최후 변론(1초)을 붙인다 — `js/app.js`의 `playCeremony()`.

## 실행 방법
ES 모듈을 쓰므로 파일을 직접 열지 않고 로컬 서버로 연다. (이 PC에는 node가 없고 python이 있다)

```
python -m http.server 8000
```

브라우저에서 http://localhost:8000 을 연다.

## 배포 방법
- 저장소: https://github.com/carrotbyroot77/Artificial-intelligence-programming_project_type1 (main 브랜치)
- 배포 주소: https://carrotbyroot77.github.io/Artificial-intelligence-programming_project_type1/
- 빌드가 없다. main에 푸시하면 GitHub Pages(Settings → Pages: main / root)가 1~2분 안에 반영한다.
