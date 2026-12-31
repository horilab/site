//! 묶음의 파일 읽기: 크기의 끝, 꼴 번호, GLB에 든 이름과 칸, 폴더의 지문.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use sha2::{Digest, Sha256};

use super::Fault;

/// 묶음 폴더의 지문: 파일마다 `<sha256>  <이름>` 한 줄씩을 이름 차례로 이은 글의 sha256, 앞 열여섯 자리.
/// NAS에서 `sha256sum * | sha256sum`으로 같은 값을 다시 셈할 수 있다.
pub fn print(folder: &Path) -> io::Result<String> {
    let mut lines = BTreeMap::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_type()?.is_file() {
            let name = entry.file_name().to_string_lossy().into_owned();
            lines.insert(name, sum(&fs::read(entry.path())?));
        }
    }
    let text: String = lines
        .iter()
        .map(|(name, sum)| format!("{sum}  {name}\n"))
        .collect();
    let mut print = sum(text.as_bytes());
    print.truncate(PRINT_LENGTH);
    Ok(print)
}

pub const PRINT_LENGTH: usize = 16;

/// 내용의 지문 (sha256, 16진수 예순네 자리)
pub fn sum(bytes: &[u8]) -> String {
    let sum = Sha256::digest(bytes);
    sum.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// 파일 하나를 읽는다. limit [바이트]보다 크면 읽지 않는다
pub fn read(folder: &Path, file: &'static str, limit: u64) -> Result<Vec<u8>, Fault> {
    let path = folder.join(file);
    let size = match fs::metadata(&path) {
        Ok(found) if found.is_file() => found.len(),
        _ => return Err(Fault::Missing { file }),
    };
    if size > limit {
        return Err(Fault::TooBig { file, size, limit });
    }
    fs::read(&path).map_err(|e| Fault::Broken {
        file,
        why: e.to_string(),
    })
}

/// 꼴 번호부터 보고 읽는다: 다른 꼴이면 모르는 칸이 있다는 말 대신 번호가 다르다고 알린다
pub fn numbered<T: DeserializeOwned>(
    file: &'static str,
    data: &[u8],
    known: u32,
) -> Result<T, Fault> {
    #[derive(Deserialize)]
    struct Numbered {
        format: u64,
    }
    let Numbered { format } = json(file, data)?;
    if format != u64::from(known) {
        return Err(Fault::OtherFormat {
            file,
            found: format,
            known,
        });
    }
    json(file, data)
}

fn json<T: DeserializeOwned>(file: &'static str, data: &[u8]) -> Result<T, Fault> {
    serde_json::from_slice(data).map_err(|e| Fault::Broken {
        file,
        why: e.to_string(),
    })
}

/// GLB에 든 모양의 이름. 끝까지 다 받은 파일인지, 화면이 쓰는 칸(fields)이 있는지도 본다
pub fn shapes(file: &'static str, data: &[u8], fields: &[&str]) -> Result<Vec<String>, Fault> {
    let broken = |why: &str| Fault::Broken {
        file,
        why: why.to_owned(),
    };
    let word = |at: usize| -> Option<usize> {
        let bytes = data.get(at..at + 4)?.try_into().ok()?;
        usize::try_from(u32::from_le_bytes(bytes)).ok()
    };
    if data.get(..4) != Some(b"glTF") || word(4) != Some(2) {
        return Err(broken("GLB 2가 아니다"));
    }
    if word(8) != Some(data.len()) {
        return Err(broken("적힌 길이와 파일의 길이가 다르다 (다 받지 못했다)"));
    }

    #[derive(Deserialize)]
    struct Document {
        #[serde(default)]
        nodes: Vec<Node>,
        #[serde(default)]
        meshes: Vec<Mesh>,
    }
    #[derive(Deserialize)]
    struct Node {
        name: Option<String>,
    }
    #[derive(Deserialize)]
    struct Mesh {
        primitives: Vec<Primitive>,
    }
    #[derive(Deserialize)]
    struct Primitive {
        attributes: BTreeMap<String, u32>,
    }
    let length = word(12).ok_or_else(|| broken("머리가 없다"))?;
    let text = data
        .get(20..20 + length)
        .ok_or_else(|| broken("머리가 잘렸다"))?;
    let document: Document = json(file, text)?;
    let drawn = document.meshes.iter().flat_map(|mesh| &mesh.primitives);
    for primitive in drawn {
        for field in fields {
            if !primitive.attributes.contains_key(*field) {
                return Err(broken(&format!("{field} 칸이 없는 모양이 있다")));
            }
        }
    }
    Ok(document.nodes.into_iter().filter_map(|n| n.name).collect())
}
