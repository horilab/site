//! 조립 가이드 하나 (`guide.json`). 설계 쪽(Python)이 이 꼴로 쓰고, 화면과 Claude가 읽는다.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::Vec3;

/// `guide.json`의 꼴 번호. 칸을 지우거나 뜻을 바꾸면 올린다. 번호가 다르면 읽지 않는다
pub const GUIDE_FORMAT: u32 = 1;

/// 조립 가이드 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Guide {
    /// 꼴 번호 (GUIDE_FORMAT)
    pub format: u32,
    /// 로봇의 이름 (주소와 폴더, 예: `horibot`)
    pub robot: String,
    /// 가이드의 이름 (주소와 폴더, 예: `assembly`)
    pub guide: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 설계가 마지막으로 바뀐 때 (RFC 3339)
    pub made_at: String,
    /// `parts.glb`에 든 부품 전부
    pub parts: Vec<Part>,
    /// 장. 단계는 여기에 적힌 차례대로 이어진다
    pub chapters: Vec<Chapter>,
    /// 차례 화면에서 전체를 비추는 자리
    pub overview: View,
    /// 앞 판에 있었고 이번에 없앤 단계의 이름. 여기에 적지 않고 사라진 단계는 검사가 막는다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed: Vec<String>,
}

impl Guide {
    /// 모든 단계를 차례대로
    pub fn steps(&self) -> impl Iterator<Item = &Step> {
        self.chapters.iter().flat_map(|chapter| &chapter.steps)
    }
}

/// 부품 하나. 모양은 `parts.glb`에 같은 이름으로 들어 있다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Part {
    /// `parts.glb`의 이름
    pub id: String,
    /// 눌렀을 때 뜨는 이름. 없으면 이름을 띄우지 않는다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// 무엇으로 된 것인가 (색)
    pub look: Look,
    /// 선처럼 자라며 그려지는 것: 모양의 점마다 시작에서 끝까지 어디쯤인지가 실려 있다
    #[serde(default, skip_serializing_if = "is_false")]
    pub grows: bool,
    /// 어느 단계에서만 잠깐 보이는 것. 차례 화면의 전체 그림에는 넣지 않는다
    #[serde(default, skip_serializing_if = "is_false")]
    pub passing: bool,
}

/// 부품의 겉. 화면의 색표가 이 이름으로 색을 고른다
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Look {
    /// 흰 출력물
    White,
    /// 검은 출력물
    Black,
    /// 출력물에 새긴 글자
    Letter,
    Servo,
    Metal,
    Wire,
    /// 찍찍이
    Tie,
    Camera,
}

/// 장 하나 (예: 받침, 어깨)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Chapter {
    /// 바뀌지 않는 이름 (영어 소문자, 숫자, 붙임표)
    pub id: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 무엇을 만드는 장인지 한 줄
    pub about: String,
    /// 앞의 장들과 이어지지 않는 장면이면 그것을 비추는 자리 (예: 다 조립된 로봇을 손보는 장). 다른 장의 전체 그림에는
    /// 넣지 않는다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scene: Option<View>,
    pub steps: Vec<Step>,
}

/// 단계 하나: 그림 한 장
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Step {
    /// 바뀌지 않는 이름 (영어 소문자, 숫자, 붙임표). 완료와 메모가 이 이름에 붙으므로 순서나 글을 고쳐도
    /// 바꾸지 않는다. 몇 번째인지는 화면이 센다
    pub id: String,
    /// 단계의 지문: 끼우는 부품의 모양, 나사의 규격과 개수, 공구, 끼우는 방향. 글과 비추는 자리는 넣지 않는다.
    /// 완료한 뒤에 하는 일이 달라졌는지 이것으로 안다
    pub print: String,
    /// 제목
    pub title: String,
    /// 할 일
    pub todo: String,
    /// 조심할 것
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caution: Option<String>,
    /// 이미 서 있는 부품
    pub placed: Vec<String>,
    /// 이번에 끼우는 것. 한 묶음이 통째로 움직인다
    pub moves: Vec<Move>,
    /// 이번에 지나가는 선 (자라며 그려진다)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub wires: Vec<String>,
    /// 끼우는 길의 화살표가 시작하는 자리. 없으면 화면이 모양에서 셈한다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path_from: Option<Vec3>,
    /// 비추는 자리
    pub view: View,
    /// 이번에 쓰는 것
    pub uses: Vec<Use>,
    /// 앞에서 만든 묶음을 올리는 단계: 이번 것을 한 색으로 칠하지 않고 테두리만 두른다
    #[serde(default, skip_serializing_if = "is_false")]
    pub joins: bool,
    /// 앞 단계에서 손에 든 것을 뒤집어 이어 가는 단계
    #[serde(default, skip_serializing_if = "is_false")]
    pub flips: bool,
    /// 떼는 단계: 이번 것이 제자리에서 길을 따라 빠져나온다. `placed`는 떼고 남는 것이다
    #[serde(default, skip_serializing_if = "is_false")]
    pub removes: bool,
    /// 조이는 공구
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<Tool>,
    /// 그림 위의 표
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<Mark>,
    /// 맞는 모습과 틀린 모습의 작은 그림
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compare: Option<Compare>,
}

/// 같이 움직이는 부품 한 묶음과 그 길
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Move {
    pub parts: Vec<String>,
    /// 묶음에 딸려 오는 것 (이미 꽂혀 있는 선). 같이 움직이지만 길의 화살표는 이것을 보지 않는다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub along: Vec<String>,
    /// 제자리에서 빼낼 때 지나는 길의 마디. 끼울 때는 거꾸로 온다
    pub path: Vec<Leg>,
}

/// 곧은 길 한 마디
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Leg {
    /// 가는 방향
    pub dir: Vec3,
    /// 가는 거리 [mm]
    pub length: f64,
}

/// 비추는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct View {
    /// 화면에서 위로 둘 방향
    pub up: Vec3,
    /// 물체에서 보는 눈 쪽으로 가는 방향
    pub toward: Vec3,
    /// 가운데에 둘 자리 [mm]
    pub center: Vec3,
    /// 보여야 하는 폭 [mm]
    pub width: f64,
    /// 보여야 하는 높이 [mm]
    pub height: f64,
}

/// 이번에 쓰는 것 한 줄: 그림, 규격, 개수
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Use {
    pub kind: UseKind,
    /// 이름 (예: 볼트)
    pub name: String,
    /// 규격이나 딸린 말 (예: M3 × 10)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spec: Option<String>,
    /// 개수
    pub count: u32,
    /// 그림에 그릴 부품. 공구는 비운다 (`tool`에서 그린다)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<String>,
}

/// 쓰는 것의 갈래. 나사끼리는 그림의 크기 비율이 같고, 나사와 너트와 공구는 규격을 앞에 보인다
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum UseKind {
    Part,
    Screw,
    Nut,
    Tool,
}

/// 조이는 공구와 그것이 도는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Tool {
    pub kind: ToolKind,
    /// 육각의 맞변 사이 [mm]
    pub size: f64,
    /// 나사에 꽂히는 쪽의 길이 [mm]
    pub long: f64,
    /// 렌치는 짧은 팔의 길이, 드라이버는 손잡이의 반지름 [mm]
    pub short: f64,
    /// 조이는 차례대로 나사마다 하나. 비어 있으면 큰 그림에는 서지 않고 쓰는 것에만 나온다
    pub turns: Vec<Turn>,
}

/// 공구의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ToolKind {
    /// ㄱ자 육각렌치
    HexKey,
    /// 곧은 육각 드라이버
    HexDriver,
}

/// 나사 하나를 조이는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Turn {
    /// 공구 끝이 닿는 자리 [mm]
    pub at: Vec3,
    /// 나사에서 공구 쪽으로 가는 방향
    pub axis: Vec3,
    /// 각도 0에서 렌치의 짧은 팔이 가리키는 방향
    pub zero: Vec3,
    /// 돌 수 있는 자리의 시작 [도]
    pub from: f64,
    /// 돌 수 있는 만큼 [도]. 360이면 한 바퀴를 다 돈다
    pub arc: f64,
    /// 이 나사가 든 묶음 (`moves`의 차례)
    pub moves: usize,
}

/// 그림 위의 표
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Mark {
    /// 손으로 누르는 자리의 굵은 화살
    Push {
        /// 붙은 묶음 (`moves`의 차례). 없으면 서 있는 것을 미는 화살이다
        #[serde(default, skip_serializing_if = "Option::is_none")]
        moves: Option<usize>,
        at: Vec3,
        axis: Vec3,
        radius: f64,
    },
    /// 누르면 안 되는 자리
    Avoid {
        /// 붙은 묶음 (`moves`의 차례)
        moves: usize,
        at: Vec3,
    },
    /// 손으로 받치는 자리
    Hold { at: Vec3, axis: Vec3, text: String },
    /// 공구 끝의 말 (예: 살짝만). 공구가 있는 단계에만 쓴다
    Word { text: String },
    /// 선 끝이 가는 곳
    To { at: Vec3, dir: Vec3, text: String },
    /// 두 자리 사이의 길이
    Span { a: Vec3, b: Vec3, text: String },
}

/// 맞는 모습과 틀린 모습. 같은 장면을 두 번 그리고, 틀린 쪽은 `wrong`대로 옮겨 놓는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Compare {
    /// 둘레 (옅은 색)
    pub around: Vec<String>,
    /// 맞닿는 것 (짙은 회색)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub against: Vec<String>,
    /// 이번 것 (맞으면 파랑, 틀리면 빨강)
    pub shown: Vec<String>,
    /// 잘라 볼 면: 방향과 원점에서의 거리 (dir · p + d ≥ 0인 쪽이 남는다)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cut: Option<Cut>,
    pub view: CompareView,
    pub wrong: Wrong,
}

/// 잘라 볼 면
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Cut {
    pub dir: Vec3,
    pub d: f64,
}

/// 작은 그림을 비추는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CompareView {
    /// 물체에서 눈 쪽으로 가는 방향
    pub toward: Vec3,
    /// 화면에서 오른쪽으로 둘 방향
    pub right: Vec3,
    /// 가운데 [mm]
    pub center: Vec3,
    /// 가운데에서 가장자리까지 [mm]
    pub half: f64,
}

/// 틀린 모습: 무엇이 어떻게 어긋났나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Wrong {
    /// 어긋난 부품. 비우면 `shown` 전부
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tilt: Option<Tilt>,
    /// 옮겨 간 양 [mm]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shift: Option<Vec3>,
}

/// 기울어진 모습
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Tilt {
    pub axis: Vec3,
    /// 도는 가운데 [mm]
    pub center: Vec3,
    /// 도는 양 [도]
    pub angle: f64,
}

pub(super) fn is_false(value: &bool) -> bool {
    !value
}
