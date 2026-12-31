//! 화면이 서버와 주고받는 것 (`/api`). Claude의 문(`/mcp`)도 같은 저장 코드를 부르므로 보는 것이 늘 같다.
//!
//! 적는 것은 모두 쌓기만 한다. 화면이 붙인 번호(`key`)가 같으면 두 번 와도 한 번만 적힌다: 서버가 멈춘 동안
//! 모아 둔 것을 나중에 다시 보내도 된다.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// 문마다 오가는 것. 정의 파일의 뿌리이고, 이 꼴 자체를 주고받지는 않는다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Api {
    /// `GET /api/state`의 답
    pub state: GuideState,
    /// `POST /api/done`
    pub done: DoneChange,
    /// `POST /api/here`
    pub here: HereChange,
    /// `POST /api/note`
    pub note: NoteChange,
    /// `POST /api/photo`의 답. 보내는 것은 사진 파일 그대로다
    pub photo: PhotoKept,
    /// `GET /api/events`가 보내는 것
    pub event: Event,
    /// `GET /api/health`의 답
    pub health: Health,
    /// 받지 않았을 때(4xx)와 지금 할 수 없을 때(5xx)의 답
    pub refusal: Refusal,
}

/// 가이드 하나에 적힌 것 전부
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct GuideState {
    /// 완료한 단계. 취소한 것은 없다
    pub done: Vec<Done>,
    /// 지금 보는 단계. 아직 연 적이 없으면 없다
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub here: Option<Here>,
    /// 단계마다 마지막 메모. 지운 것은 없다
    pub notes: Vec<Note>,
    /// 물음과 답, 오래된 것부터
    pub asks: Vec<Ask>,
}

/// 완료한 단계 하나
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Done {
    pub step: String,
    /// 완료할 때의 단계 지문
    pub print: String,
    /// RFC 3339
    pub at: String,
}

/// 지금 보는 단계. 2초 넘게 머문 단계만 적고, 화면이 둘이면 마지막에 넘긴 쪽이다
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Here {
    pub step: String,
    /// 이 단계를 보기 시작한 때 (RFC 3339)
    pub at: String,
}

/// 메모 하나
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Note {
    pub step: String,
    pub text: String,
    /// RFC 3339
    pub at: String,
}

/// 물음과 답 하나. Claude가 적고 화면의 그 단계에 뜬다
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Ask {
    pub id: i64,
    pub step: String,
    pub question: String,
    pub answer: String,
    pub verdict: Verdict,
    /// 같이 보낸 사진 (`GET /api/photo/<번호>`)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub photos: Vec<i64>,
    /// RFC 3339
    pub at: String,
}

/// 답의 갈래
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    /// 맞게 됐다
    Right,
    /// 고쳐야 한다
    Fix,
    /// 사진으로 알 수 없어 더 봐야 한다
    LookMore,
}

/// 완료를 바꾼다. 사용자만 누르고, Claude에게는 이것을 바꾸는 도구를 주지 않는다
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DoneChange {
    /// 화면이 붙인 번호 (UUID). 같은 번호는 한 번만 적힌다
    pub key: String,
    /// `<로봇>/<가이드>`
    pub guide: String,
    pub change: DoneKind,
    /// 화면에서 누른 때 (RFC 3339). 나중에 보내도 누른 때가 남는다
    pub at: String,
}

/// 완료를 어떻게 바꾸나
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DoneKind {
    /// 완료했다
    Done {
        step: String,
        /// 지금 판의 단계 지문
        print: String,
    },
    /// 완료를 취소했다
    Undone { step: String },
    /// 처음부터 다시: 모든 단계의 완료를 지운다. 앞의 기록은 남는다
    Restart,
}

/// 보는 단계를 바꾼다
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HereChange {
    /// `<로봇>/<가이드>`
    pub guide: String,
    pub step: String,
    /// 이 단계를 보기 시작한 때 (RFC 3339)
    pub at: String,
}

/// 메모를 적는다. 빈 글은 지운 것이고, 앞에 적은 글은 기록에 남는다
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct NoteChange {
    /// 화면이 붙인 번호 (UUID)
    pub key: String,
    /// `<로봇>/<가이드>`
    pub guide: String,
    pub step: String,
    pub text: String,
    /// RFC 3339
    pub at: String,
}

/// 받아 둔 사진 하나
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PhotoKept {
    /// 물음과 답에 붙일 번호. 같은 사진이면 같은 번호다
    pub id: i64,
}

/// 바뀐 것을 열려 있는 화면에 바로 알린다. 붙으면 적힌 것이 있는 가이드마다 `state`가 먼저 오고, 끊겼다 붙어도 그렇다
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Event {
    /// 가이드 하나의 전체 상태
    State { guide: String, state: GuideState },
    /// 묶음의 지금 판이 바뀌었다. 열려 있는 가이드는 저절로 갈아 끼우지 않고 알리기만 한다
    Index,
}

/// 왜 안 되나
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Refusal {
    pub why: String,
}

/// 서버가 괜찮은가
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Health {
    /// 서버의 판
    pub version: String,
    /// DB에 닿는가
    pub database: bool,
    /// 묶음을 읽을 수 있는가
    pub bundles: bool,
}
