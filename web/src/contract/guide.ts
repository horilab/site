// 뽑은 파일이다. 고치지 않는다: 원본은 server/src/types이고, `corepack pnpm types`로 다시 만든다.

/**
 * 부품의 겉. 화면의 색표가 이 이름으로 색을 고른다
 */
export type Look = ("servo" | "metal" | "wire" | "camera") | "white" | "black" | "letter" | "tie";
/**
 * 자리 [mm]나 방향 (단위 벡터): x, y, z
 *
 * @minItems 3
 * @maxItems 3
 */
export type Vec3 = [number, number, number];
/**
 * 쓰는 것의 갈래. 나사끼리는 그림의 크기 비율이 같고, 나사와 너트와 공구는 규격을 앞에 보인다
 */
export type UseKind = "part" | "screw" | "nut" | "tool";
/**
 * 공구의 갈래
 */
export type ToolKind = "hex_key" | "hex_driver";
/**
 * 그림 위의 표
 */
export type Mark =
  | {
      kind: "push";
      /**
       * 붙은 묶음 (`moves`의 차례). 없으면 서 있는 것을 미는 화살이다
       */
      moves?: number | null;
      at: Vec3;
      axis: Vec3;
      radius: number;
    }
  | {
      kind: "avoid";
      /**
       * 붙은 묶음 (`moves`의 차례)
       */
      moves: number;
      at: Vec3;
    }
  | {
      kind: "hold";
      at: Vec3;
      axis: Vec3;
      text: string;
    }
  | {
      kind: "word";
      text: string;
    }
  | {
      kind: "to";
      at: Vec3;
      dir: Vec3;
      text: string;
    }
  | {
      kind: "span";
      a: Vec3;
      b: Vec3;
      text: string;
    };

/**
 * 조립 가이드 하나
 */
export interface Guide {
  /**
   * 꼴 번호 (GUIDE_FORMAT)
   */
  format: number;
  /**
   * 로봇의 이름 (주소와 폴더, 예: `horibot`)
   */
  robot: string;
  /**
   * 가이드의 이름 (주소와 폴더, 예: `assembly`)
   */
  guide: string;
  /**
   * 화면에 보이는 이름
   */
  title: string;
  /**
   * 설계가 마지막으로 바뀐 때 (RFC 3339)
   */
  made_at: string;
  /**
   * `parts.glb`에 든 부품 전부
   */
  parts: Part[];
  /**
   * 장. 단계는 여기에 적힌 차례대로 이어진다
   */
  chapters: Chapter[];
  /**
   * 차례 화면에서 전체를 비추는 자리
   */
  overview: View;
  /**
   * 앞 판에 있었고 이번에 없앤 단계의 이름. 여기에 적지 않고 사라진 단계는 검사가 막는다
   */
  removed?: string[];
}
/**
 * 부품 하나. 모양은 `parts.glb`에 같은 이름으로 들어 있다
 */
export interface Part {
  /**
   * `parts.glb`의 이름
   */
  id: string;
  /**
   * 눌렀을 때 뜨는 이름. 없으면 이름을 띄우지 않는다
   */
  name?: string | null;
  /**
   * 무엇으로 된 것인가 (색)
   */
  look: Look;
  /**
   * 선처럼 자라며 그려지는 것: 모양의 점마다 시작에서 끝까지 어디쯤인지가 실려 있다
   */
  grows?: boolean;
  /**
   * 어느 단계에서만 잠깐 보이는 것. 차례 화면의 전체 그림에는 넣지 않는다
   */
  passing?: boolean;
}
/**
 * 장 하나 (예: 받침, 어깨)
 */
export interface Chapter {
  /**
   * 바뀌지 않는 이름 (영어 소문자, 숫자, 붙임표)
   */
  id: string;
  /**
   * 화면에 보이는 이름
   */
  title: string;
  /**
   * 무엇을 만드는 장인지 한 줄
   */
  about: string;
  /**
   * 앞의 장들과 이어지지 않는 장면이면 그것을 비추는 자리 (예: 다 조립된 로봇을 손보는 장). 다른 장의 전체 그림에는
   * 넣지 않는다
   */
  scene?: View | null;
  steps: Step[];
}
/**
 * 비추는 자리
 */
export interface View {
  /**
   * 화면에서 위로 둘 방향
   */
  up: Vec3;
  /**
   * 물체에서 보는 눈 쪽으로 가는 방향
   */
  toward: Vec3;
  /**
   * 가운데에 둘 자리 [mm]
   */
  center: Vec3;
  /**
   * 보여야 하는 폭 [mm]
   */
  width: number;
  /**
   * 보여야 하는 높이 [mm]
   */
  height: number;
}
/**
 * 단계 하나: 그림 한 장
 */
export interface Step {
  /**
   * 바뀌지 않는 이름 (영어 소문자, 숫자, 붙임표). 완료와 메모가 이 이름에 붙으므로 순서나 글을 고쳐도
   * 바꾸지 않는다. 몇 번째인지는 화면이 센다
   */
  id: string;
  /**
   * 단계의 지문: 끼우는 부품의 모양, 나사의 규격과 개수, 공구, 끼우는 방향. 글과 비추는 자리는 넣지 않는다.
   * 완료한 뒤에 하는 일이 달라졌는지 이것으로 안다
   */
  print: string;
  /**
   * 제목
   */
  title: string;
  /**
   * 할 일
   */
  todo: string;
  /**
   * 조심할 것
   */
  caution?: string | null;
  /**
   * 이미 서 있는 부품
   */
  placed: string[];
  /**
   * 이번에 끼우는 것. 한 묶음이 통째로 움직인다
   */
  moves: Move[];
  /**
   * 이번에 지나가는 선 (자라며 그려진다)
   */
  wires?: string[];
  /**
   * 끼우는 길의 화살표가 시작하는 자리. 없으면 화면이 모양에서 셈한다
   */
  path_from?: Vec3 | null;
  /**
   * 비추는 자리
   */
  view: View;
  /**
   * 이번에 쓰는 것
   */
  uses: Use[];
  /**
   * 앞에서 만든 묶음을 올리는 단계: 이번 것을 한 색으로 칠하지 않고 테두리만 두른다
   */
  joins?: boolean;
  /**
   * 앞 단계에서 손에 든 것을 뒤집어 이어 가는 단계
   */
  flips?: boolean;
  /**
   * 떼는 단계: 이번 것이 제자리에서 길을 따라 빠져나온다. `placed`는 떼고 남는 것이다
   */
  removes?: boolean;
  /**
   * 조이는 공구
   */
  tool?: Tool | null;
  /**
   * 그림 위의 표
   */
  marks?: Mark[];
  /**
   * 맞는 모습과 틀린 모습의 작은 그림
   */
  compare?: Compare | null;
}
/**
 * 같이 움직이는 부품 한 묶음과 그 길
 */
export interface Move {
  parts: string[];
  /**
   * 묶음에 딸려 오는 것 (이미 꽂혀 있는 선). 같이 움직이지만 길의 화살표는 이것을 보지 않는다
   */
  along?: string[];
  /**
   * 제자리에서 빼낼 때 지나는 길의 마디. 끼울 때는 거꾸로 온다
   */
  path: Leg[];
}
/**
 * 곧은 길 한 마디
 */
export interface Leg {
  /**
   * 가는 방향
   */
  dir: Vec3;
  /**
   * 가는 거리 [mm]
   */
  length: number;
}
/**
 * 이번에 쓰는 것 한 줄: 그림, 규격, 개수
 */
export interface Use {
  kind: UseKind;
  /**
   * 이름 (예: 볼트)
   */
  name: string;
  /**
   * 규격이나 딸린 말 (예: M3 × 10)
   */
  spec?: string | null;
  /**
   * 개수
   */
  count: number;
  /**
   * 그림에 그릴 부품. 공구는 비운다 (`tool`에서 그린다)
   */
  parts?: string[];
}
/**
 * 조이는 공구와 그것이 도는 자리
 */
export interface Tool {
  kind: ToolKind;
  /**
   * 육각의 맞변 사이 [mm]
   */
  size: number;
  /**
   * 나사에 꽂히는 쪽의 길이 [mm]
   */
  long: number;
  /**
   * 렌치는 짧은 팔의 길이, 드라이버는 손잡이의 반지름 [mm]
   */
  short: number;
  /**
   * 조이는 차례대로 나사마다 하나. 비어 있으면 큰 그림에는 서지 않고 쓰는 것에만 나온다
   */
  turns: Turn[];
}
/**
 * 나사 하나를 조이는 자리
 */
export interface Turn {
  /**
   * 공구 끝이 닿는 자리 [mm]
   */
  at: Vec3;
  /**
   * 나사에서 공구 쪽으로 가는 방향
   */
  axis: Vec3;
  /**
   * 각도 0에서 렌치의 짧은 팔이 가리키는 방향
   */
  zero: Vec3;
  /**
   * 돌 수 있는 자리의 시작 [도]
   */
  from: number;
  /**
   * 돌 수 있는 만큼 [도]. 360이면 한 바퀴를 다 돈다
   */
  arc: number;
  /**
   * 이 나사가 든 묶음 (`moves`의 차례)
   */
  moves: number;
}
/**
 * 맞는 모습과 틀린 모습. 같은 장면을 두 번 그리고, 틀린 쪽은 `wrong`대로 옮겨 놓는다
 */
export interface Compare {
  /**
   * 둘레 (옅은 색)
   */
  around: string[];
  /**
   * 맞닿는 것 (짙은 회색)
   */
  against?: string[];
  /**
   * 이번 것 (맞으면 파랑, 틀리면 빨강)
   */
  shown: string[];
  /**
   * 잘라 볼 면: 방향과 원점에서의 거리 (dir · p + d ≥ 0인 쪽이 남는다)
   */
  cut?: Cut | null;
  view: CompareView;
  wrong: Wrong;
}
/**
 * 잘라 볼 면
 */
export interface Cut {
  dir: Vec3;
  d: number;
}
/**
 * 작은 그림을 비추는 자리
 */
export interface CompareView {
  /**
   * 물체에서 눈 쪽으로 가는 방향
   */
  toward: Vec3;
  /**
   * 화면에서 오른쪽으로 둘 방향
   */
  right: Vec3;
  /**
   * 가운데 [mm]
   */
  center: Vec3;
  /**
   * 가운데에서 가장자리까지 [mm]
   */
  half: number;
}
/**
 * 틀린 모습: 무엇이 어떻게 어긋났나
 */
export interface Wrong {
  /**
   * 어긋난 부품. 비우면 `shown` 전부
   */
  parts?: string[];
  tilt?: Tilt | null;
  /**
   * 옮겨 간 양 [mm]
   */
  shift?: Vec3 | null;
}
/**
 * 기울어진 모습
 */
export interface Tilt {
  axis: Vec3;
  /**
   * 도는 가운데 [mm]
   */
  center: Vec3;
  /**
   * 도는 양 [도]
   */
  angle: number;
}
