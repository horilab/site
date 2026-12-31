//! 지금 판을 가리키는 하나뿐인 파일 (`bundles/index.json`).

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// `index.json`의 꼴 번호
pub const INDEX_FORMAT: u32 = 1;

/// 지금 판을 가리키는 파일. 묶음 폴더를 훑어 다시 만들고(`site index`), 손으로 고치지 않는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Index {
    /// 꼴 번호 (INDEX_FORMAT)
    pub format: u32,
    /// 메인에 놓는 차례대로
    pub robots: Vec<Robot>,
    /// 전체 지도. 아직 그린 것이 없으면 없다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map: Option<MapEntry>,
}

/// 전체 지도의 지금 판
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MapEntry {
    pub now: Edition,
    /// 코드와 견준 상태
    pub state: DesignState,
}

/// 로봇 하나. 더하는 일은 묶음 폴더를 더하는 일이고 코드는 고치지 않는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Robot {
    /// 주소와 폴더의 이름 (예: `horibot`)
    pub id: String,
    /// 화면에 보이는 이름 (예: 호리봇)
    pub title: String,
    /// 메인에 세우는 3D
    pub model: Edition,
    /// 조립 가이드, 설계가 나중에 바뀐 것부터. 없으면 "조립 가이드가 아직 없습니다"만 보인다
    pub guides: Vec<GuideEntry>,
}

/// 가이드 하나의 지금 판
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideEntry {
    /// 주소와 폴더의 이름 (예: `season-2`)
    pub id: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 단계의 이름, 차례대로. 메인이 가이드를 받지 않고도 하던 단계를 적는다
    pub steps: Vec<StepName>,
    pub now: Edition,
    /// 설계와 견준 상태
    pub state: DesignState,
    /// 새 판을 만들며 저절로 정한 것과 눈에 띈 흠. 화면에는 보이지 않고, Claude가 읽고 설계나 글을 고친다
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub remarks: Vec<String>,
}

/// 단계 하나의 이름
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct StepName {
    /// 바뀌지 않는 이름 (주소와 기록에 쓴다)
    pub id: String,
    /// 화면에 보이는 이름
    pub title: String,
    /// 그 단계의 지문. 완료한 때와 다르면 다시 볼 단계다
    pub print: String,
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

/// 지금 판이 설계(지도면 코드)와 같은가
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DesignState {
    /// 설계와 같다
    Same,
    /// 설계가 바뀌어 새 판을 만드는 중이다
    Making,
    /// 설계와 다르다: 새 판을 만들지 못해 앞 판을 보이고 있거나, 새 판에 빠진 것이 있다
    Differs {
        /// 무엇이 막혔거나 빠졌나
        reason: String,
    },
}
