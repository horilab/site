//! 시험의 바탕: 작은 선반에서 지금 판을 찾고, 옮겨서 한 곳만 고친다.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;
use site_server::bundle::Fault;
use tempfile::TempDir;

/// 작은 선반
pub fn shelf() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../fixtures/small")
}

/// 작은 선반에 하나뿐인 판. place는 `boxarm/boxes`, `boxarm/model`, `map`
pub fn edition(place: &str) -> PathBuf {
    let mut found: Vec<PathBuf> = fs::read_dir(shelf().join(place))
        .expect("작은 선반")
        .map(|entry| entry.expect("폴더").path())
        .collect();
    assert_eq!(found.len(), 1, "작은 선반의 {place}에는 판이 하나다");
    found.remove(0)
}

/// 폴더를 통째로 옮긴다
pub fn copy_into(from: &Path, to: &Path) {
    fs::create_dir_all(to).expect("폴더 만들기");
    for entry in fs::read_dir(from).expect("폴더 읽기") {
        let entry = entry.expect("폴더 읽기");
        let to = to.join(entry.file_name());
        if entry.file_type().expect("갈래").is_dir() {
            copy_into(&entry.path(), &to);
        } else {
            fs::copy(entry.path(), to).expect("옮기기");
        }
    }
}

/// 판 하나를 옮겨 온 임시 폴더
pub fn copy(place: &str) -> TempDir {
    let folder = tempfile::tempdir().expect("임시 폴더");
    copy_into(&edition(place), folder.path());
    folder
}

/// JSON 파일 하나를 고친다
pub fn edit(path: &Path, edit: impl FnOnce(&mut Value)) {
    let mut value: Value = serde_json::from_slice(&fs::read(path).expect("읽기")).expect("JSON");
    edit(&mut value);
    fs::write(path, value.to_string()).expect("쓰기");
}

/// 막힌 까닭에 이 말들이 모두 들어 있다
pub fn told(faults: &[Fault], words: &[&str]) {
    let lines: Vec<String> = faults.iter().map(ToString::to_string).collect();
    let text = lines.join("\n");
    for word in words {
        assert!(text.contains(word), "까닭에 '{word}'가 없다:\n{text}");
    }
}
