//! `site` 명령.
//!
//!     site check <묶음 폴더> [--before <앞 판 폴더>]    묶음을 검사한다. 틀린 곳이 있으면 모두 적고 1로 끝난다
//!     site print <묶음 폴더>                            내용의 지문 (폴더 이름으로 쓴다)
//!     site schema <폴더>                                타입에서 정의 파일(JSON Schema)을 뽑는다

use std::env;
use std::fs;
use std::path::Path;
use std::process::ExitCode;

use site_server::{bundle, types};

const USAGE: &str = "쓰는 법: site check <묶음 폴더> [--before <앞 판 폴더>] | site print <묶음 폴더> | site schema <폴더>";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let done = match args[..] {
        ["check", folder] => check(folder, None),
        ["check", folder, "--before", before] => check(folder, Some(before)),
        ["print", folder] => bundle::print(Path::new(folder))
            .map(|print| println!("{print}"))
            .map_err(|e| format!("{folder}: {e}")),
        ["schema", folder] => schema(Path::new(folder)),
        _ => Err(USAGE.to_owned()),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("{why}");
            ExitCode::FAILURE
        }
    }
}

fn check(folder: &str, before: Option<&str>) -> Result<(), String> {
    let read = |folder: &str, before: Option<&types::Guide>| {
        bundle::check(Path::new(folder), before).map_err(|faults| {
            let lines: Vec<String> = faults.iter().map(|fault| format!("- {fault}")).collect();
            format!("{folder}: 틀린 곳 {}\n{}", faults.len(), lines.join("\n"))
        })
    };
    let before = before.map(|folder| read(folder, None)).transpose()?;
    let guide = read(folder, before.as_ref())?;
    println!(
        "{folder}: 부품 {}, 장 {}, 단계 {}",
        guide.parts.len(),
        guide.chapters.len(),
        guide.steps().count()
    );
    Ok(())
}

fn schema(folder: &Path) -> Result<(), String> {
    fs::create_dir_all(folder).map_err(|e| format!("{}: {e}", folder.display()))?;
    for (name, schema) in types::schemas() {
        let path = folder.join(format!("{name}.json"));
        let text = serde_json::to_string_pretty(&schema).expect("JSON으로 쓴다") + "\n";
        fs::write(&path, text).map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(())
}
