# 교훈 및 해결 패턴 (Lessons Learned)

### 1. Plotly 시계열 축(Datetime)에서의 add_vline 어노테이션 오류
* **문제**: Plotly의 `add_vline` 호출 시, `x` 인자로 `datetime` 객체를 전달하고 동시에 `annotation_text`를 포함하면 내부적으로 좌표 계산 중 정수(int)와 datetime 간의 덧셈 연산(`+`)이 시도되어 `TypeError: unsupported operand type(s) for +: 'int' and 'datetime.datetime'` 오류가 발생합니다.
* **해결책**: `add_vline` 함수 내부에서 `annotation_text`를 제거하고, 대신 별도의 `add_annotation` 메서드를 사용하여 어노테이션을 독립적으로 렌더링해야 합니다. 이 때 `yref="paper"`를 지정해 Y축 값에 관계없이 항상 상단(예: `y=0.98`)에 위치하도록 제어합니다.

### 2. 1구획 모델에서 도달 불가능한 t_max
* **문제**: 반감기에 비해 t_max가 길면(`t_max · ke >= 1`) Bateman 모델에 해가 없다.
  Newton 반복이 ka를 ke 아래로 끌고 내려가고, 마지막 가드(`ka <= ke`)에서 반올림에 따라
  `ke + 0.01`이 되거나 ke와 1e-12 차이인 값이 된다. 후자면 Bateman 계수 분모가 0에
  가까워져 곡선에 수십 % 잡음이 섞인다. (Aspirin: 반감기 0.3h, t_max 1h)
* **해결책**: 반복에 들어가기 전에 `t_peak · ke >= 1`을 판정해 `ke + 0.01`로 고정한다.
  수치 가드는 반올림에 결과를 맡기지 말고, 해가 없는 입력을 앞에서 걸러야 한다.

### 3. 포팅 parity 테스트의 기준선
* **문제**: 레거시 구현이 수치적으로 불안정한 구간은 "일치"시킬 대상이 아니다.
  허용오차만 늘리면 테스트가 잡음을 보증하게 된다.
* **해결책**: 불안정 케이스는 parity 비교에서 빼고, 대신 성질(단조성, 중첩 선형성,
  피크 위치)을 직접 검증한다. 왜 뺐는지는 테스트 파일 주석과 전환 문서에 남긴다.
