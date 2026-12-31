//! 뽑아 둔 정의 파일(`schema/`)이 Rust 타입과 같은지 본다. 화면 타입이 정의 파일과 같은지는 `tools/test/types.test.ts`다.

use std::fs;
use std::path::Path;

use serde_json::Value;

#[test]
fn schema_files_match_the_types() {
    for (name, schema) in site_server::types::schemas() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../schema/{name}.json"));
        let text = fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let committed: Value = serde_json::from_str(&text).expect("정의 파일은 JSON이다");
        assert!(
            committed == schema,
            "schema/{name}.json이 타입과 다르다. `corepack pnpm types`로 다시 만든다"
        );
    }
}
