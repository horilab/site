//! 묶음과 API의 타입. 화면의 타입(`web/src/contract/`)과 묶음 검사가 모두 여기서 나온다.
//!
//! 한 줄기로만 흐른다: 이 타입 → JSON Schema(`schema/`) → 화면의 TypeScript. 뽑은 파일은 고치지 않고
//! `corepack pnpm types`로 다시 만든다. 뽑은 것이 어긋나면 `tests/schema.rs`와 화면 시험이 깨진다.
//!
//! - 길이는 mm, 각도는 도다. 이름에 단위가 없으면 길이는 mm다.
//! - 모르는 칸은 받지 않는다 (`deny_unknown_fields`). 없어도 되는 칸은 값이 없으면 쓰지 않는다.

mod api;
mod guide;
mod index;
mod map;
mod model;

pub use api::*;
pub use guide::*;
pub use index::*;
pub use map::*;
pub use model::*;

use schemars::JsonSchema;
use schemars::generate::SchemaSettings;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// 자리 [mm]나 방향 (단위 벡터): x, y, z
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Vec3(pub [f64; 3]);

/// 뽑는 정의 파일: (이름, 내용). `schema/<이름>.json`
pub fn schemas() -> [(&'static str, Value); 6] {
    [
        ("guide", schema::<Guide>()),
        ("model", schema::<Model>()),
        ("map", schema::<Map>()),
        ("code", schema::<CodeInside>()),
        ("index", schema::<Index>()),
        ("api", schema::<Api>()),
    ]
}

fn schema<T: JsonSchema>() -> Value {
    let generator = SchemaSettings::draft07().into_generator();
    generator.into_root_schema_for::<T>().to_value()
}
