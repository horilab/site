//! 메인에 세우는 로봇 하나 (`model.json`). 설계 쪽(Python)이 이 꼴로 쓰고, 화면이 읽는다.
//!
//! 로봇마다 다른 것(이름, 놓는 차례, 서는 모습, 들어오는 몸짓, 비추는 자리)이 모두 여기에 있다. 그래서 로봇을 더할
//! 때 화면의 코드를 고치지 않는다.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::Vec3;

/// `model.json`의 꼴 번호
pub const MODEL_FORMAT: u32 = 1;

/// 메인에 세우는 가벼운 3D 하나. 모양은 `model.glb`에 있고, 서 있는 모습에서 바닥이 z = 0이다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Model {
    /// 꼴 번호 (MODEL_FORMAT)
    pub format: u32,
    /// 로봇의 이름 (주소와 폴더, 예: `horibot`)
    pub robot: String,
    /// 메인에 보이는 이름 (예: 호리봇)
    pub title: String,
    /// 메인에 놓는 차례. 작은 것이 위다
    pub order: u32,
    /// 설계가 마지막으로 바뀐 때 (RFC 3339)
    pub made_at: String,
    /// 모양의 덩어리. `model.glb`에 같은 이름으로 들어 있다
    pub pieces: Vec<Piece>,
    /// 관절, 받침 쪽부터. 비어 있으면 통째로 선 로봇이다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub joints: Vec<Joint>,
    /// 서 있는 모습
    pub stand: Stance,
    /// 화면에 들어올 때 시작하는 모습
    pub enter: Stance,
    /// 가리키는 곳이 화면 가운데에서 오른쪽 끝까지 갈 때 더하는 모습. 왼쪽으로 가면 뺀다
    pub across: Stance,
    /// 가리키는 곳이 화면 가운데에서 아래 끝까지 갈 때 더하는 모습. 위로 가면 뺀다
    pub down: Stance,
    pub view: ModelView,
    /// 로봇 모두가 한 그림에 모일 때 서는 자리
    pub gather: Gather,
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
    /// 제 링크가 아니라 다음 관절과 같이 도는 것 (그 관절의 출력 쪽 부품)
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
    /// 0도일 때의 4 × 4 행렬, 줄마다 넷씩
    pub zero: Vec<f64>,
}

/// 로봇의 모습 하나. 움직이는 동안의 모습은 넷(`stand`, `enter`, `across`, `down`)을 섞어 셈한다
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Stance {
    /// 관절각 [도], 관절마다 하나
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pose: Vec<f64>,
    /// 통째로 옮긴 자리 [mm]
    #[serde(default, skip_serializing_if = "is_zero")]
    pub at: Vec3,
    /// 통째로 돌린 각 [도]: x, y, z축 둘레 (z부터 돌린다)
    #[serde(default, skip_serializing_if = "is_zero")]
    pub turn: Vec3,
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
    /// 움직이는 동안 바닥에 까는 옅은 그늘
    pub shade: Shade,
}

/// 바닥의 그늘. 로봇과 같이 옮겨 간다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Shade {
    /// 가운데 [mm]: x, y
    pub center: [f64; 2],
    /// 반지름 [mm]
    pub radius: f64,
}

/// 모일 때 서는 자리
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Gather {
    /// 자리 [mm]. z는 바닥에서 뜬 높이다
    pub at: Vec3,
    /// z축 둘레로 돌린 각 [도]
    pub turn: f64,
    /// 크기의 배율
    pub scale: f64,
}

fn is_zero(v: &Vec3) -> bool {
    v.0 == [0.0; 3]
}
