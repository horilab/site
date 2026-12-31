//! 지금 판을 가리키는 하나뿐인 파일 (`bundles/index.json`)과, 메인에 세우는 가벼운 3D (`model.json`).

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::Vec3;

/// `index.json`의 꼴 번호
pub const INDEX_FORMAT: u32 = 1;
/// `model.json`의 꼴 번호
pub const MODEL_FORMAT: u32 = 1;

/// 지금 판을 가리키는 파일. 올리기 도구가 폴더를 훑어 다시 만들고, 손으로 고치지 않는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Index {
    /// 꼴 번호 (INDEX_FORMAT)
    pub format: u32,
    /// 메인에 놓는 차례대로
    pub robots: Vec<Robot>,
    /// 전체 지도의 지금 판. 꼴은 6단계에서 정한다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map: Option<Edition>,
}

/// 로봇 하나. 더하는 일은 묶음 폴더를 더하는 일이고 코드는 고치지 않는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Robot {
    /// 주소와 폴더의 이름 (예: `horibot`)
    pub id: String,
    /// 화면에 보이는 이름 (예: 호리봇)
    pub title: String,
    /// 메인에 세우는 3D. 없으면 이름만 보인다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<Edition>,
    /// 조립 가이드. 없으면 "조립 가이드가 아직 없습니다"만 보인다
    pub guides: Vec<GuideEntry>,
}

/// 가이드 하나의 지금 판과 앞 판
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideEntry {
    /// 주소와 폴더의 이름 (예: `season-2`)
    pub id: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 단계 수
    pub steps: u32,
    /// 지금 판
    pub now: Edition,
    /// 앞 판, 새것부터. 되돌릴 때 쓴다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub before: Vec<Edition>,
    /// 설계와 견준 상태
    pub state: DesignState,
}

/// 묶음 한 판
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Edition {
    /// 내용의 지문이자 폴더 이름
    pub print: String,
    /// 이 판의 설계가 마지막으로 바뀐 때 (RFC 3339)
    pub made_at: String,
}

/// 지금 판이 설계와 같은가
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DesignState {
    /// 설계와 같다
    Same,
    /// 설계가 바뀌어 새 판을 만드는 중이다
    Making,
    /// 설계는 바뀌었는데 새 판이 검사를 지나지 못했다. 앞 판을 보이고 있다
    Differs {
        /// 막힌 까닭
        reason: String,
    },
}

/// 메인에 세우는 가벼운 3D 하나 (`model.json`). 모양은 `model.glb`에 있다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Model {
    /// 꼴 번호 (MODEL_FORMAT)
    pub format: u32,
    /// 로봇의 이름 (주소와 폴더)
    pub robot: String,
    pub pieces: Vec<Piece>,
    /// 관절. 비어 있으면 통째로 선 로봇이다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub joints: Vec<Joint>,
    /// 세워 두는 자세의 관절각 [도]
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pose: Vec<f64>,
    /// 화면에 들어올 때 시작하는 자세의 관절각 [도]
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub enter: Vec<f64>,
    pub view: ModelView,
}

/// 같은 겉으로 된 덩어리 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Piece {
    /// `model.glb`의 이름
    pub id: String,
    pub look: ModelLook,
    /// 붙은 링크. 0은 서 있는 받침이고 k는 k번째 관절이 돌리는 것이다
    pub link: usize,
    /// 다음 관절과 같이 도는 것 (그 관절의 출력 쪽 부품)
    #[serde(default, skip_serializing_if = "super::guide::is_false")]
    pub turns: bool,
}

/// 메인 3D의 겉
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ModelLook {
    White,
    Black,
    Letter,
    Servo,
    Metal,
    Wire,
    Camera,
    Glass,
    /// 날개
    Rotor,
}

/// 관절 하나: 앞 링크의 좌표에서 본 축과, 0도일 때 다음 링크가 놓이는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Joint {
    pub axis: Vec3,
    pub center: Vec3,
    /// 0도일 때의 4×4 행렬, 줄마다 넷씩
    pub zero: Vec<f64>,
}

/// 메인에서 비추는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModelView {
    /// 물체에서 눈 쪽으로 가는 방향
    pub toward: Vec3,
    /// 빈 곳을 채우는 몫 (0 ~ 1)
    pub fill: f64,
    /// 빛을 비출 반지름 [mm]
    pub radius: f64,
}
